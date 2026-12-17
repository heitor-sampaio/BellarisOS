import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'
import { clienteComSessao, criarMembro, type MembroDeTeste } from './apoio/sessao'
import { abrirVendaNoPdv, oQueVender } from './apoio/vender'
import { expirarRede } from './apoio/copilot'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, Fidelidade (16/12).
 * - SA-06: "um aviso por lote novo de pontos que entra na janela, nunca um por dia
 *   nem dois de uma vez". Quem já tinha sido avisada não recebia o aviso do lote novo
 *   que nasce dentro da janela, e o aviso dizia o fim da janela, não o vencimento.
 * - ES-01 e EX-08: o estorno devolve os pontos usados e reabre a cobrança da venda. A
 *   cobrança voltava só com a parte em dinheiro: a venda de R$ 80,00, paga com R$ 75,00
 *   e 500 pontos, voltava a dever R$ 75,00, com os 500 pontos de volta.
 * - PG-02: "quando o plano da assinatura da rede não tem a fidelidade —, nenhum sinal de
 *   pontos aparece". O app da cliente, a Nova venda e o Financeiro da ficha só olhavam o
 *   programa ligado, e o aviso de vencimento saía.
 */

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const marca = `fc${Date.now().toString(36)}`
const db = () => banco()
const n = (v: unknown) => Number(v ?? 0)
let rede: OutraRede
let dona: MembroDeTeste
let slug = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  dona = await criarMembro(marca, { tenant: rede.tenantId, rotulo: 'Admin da rede', donoDaRede: true, permissoes: [] })
  expect((await db().from('procedures').update({ price: 80 }).eq('id', rede.procedureId)).error).toBeNull()
})
test.afterAll(async () => {
  await dona?.limpar()
  await rede?.limpar()
})

async function configurar(campos: Record<string, unknown>) {
  expect((await db().from('loyalty_configs').upsert({
    tenant_id: rede.tenantId, enabled: true, earn_mode: 'POR_REAL', points_per_real: 1,
    redeem_points_value: 0.01, redeem_min_points: 0, redeem_max_pct: 100, ...campos,
  }, { onConflict: 'tenant_id' })).error).toBeNull()
}
async function ajustar(cliente: string, pontos: number) {
  const { error } = await db().rpc('ajustar_pontos', {
    p_tenant: rede.tenantId, p_cliente: cliente, p_unidade: rede.branchId, p_pontos: pontos, p_motivo: 'saldo do teste', p_ator: 'e2e',
  })
  expect(error, error?.message).toBeNull()
}

test('SA-06: o lote novo que nasce dentro da janela também é avisado, uma vez', async () => {
  await configurar({ expiry_months: 6, expiry_notice_days: 200 })
  const c = await rede.criarCliente('Lotes')
  const avisos = async () => {
    const { data, error } = await db().rpc('avisos_de_vencimento', { p_agora: new Date().toISOString(), p_tenant: rede.tenantId })
    expect(error, error?.message).toBeNull()
    return ((data ?? []) as { client_id: string; pontos: number; ate: string }[]).filter(l => l.client_id === c)
  }
  const vencimento = async () => {
    const conta = (await db().rpc('fidelidade_conta', { p_cliente: c })).data as string
    const { data } = await db().from('loyalty_transactions').select('expires_at').eq('loyalty_account_id', conta)
      .order('created_at', { ascending: false }).limit(1).single<{ expires_at: string }>()
    return new Date(data!.expires_at).getTime()
  }

  await ajustar(c, 100)
  await ajustar(c, 100)
  const primeiro = await avisos()
  expect(primeiro.map(a => a.pontos), 'dois lotes de uma vez: um aviso').toEqual([200])
  expect.soft(new Date(primeiro[0]!.ate).getTime(), 'o dia é o do vencimento, não o fim da janela').toBe(await vencimento())
  expect(await avisos(), 'de novo: já avisado').toEqual([])

  await ajustar(c, 30)
  expect.soft((await avisos()).map(a => a.pontos), 'o lote novo').toEqual([230])
  expect(await avisos(), 'e só uma vez').toEqual([])

  // Gasto por inteiro antes da rotina: não há o que avisar.
  const d = await rede.criarCliente('Gastou')
  await ajustar(d, 50)
  await ajustar(d, -50)
  const { data } = await db().rpc('avisos_de_vencimento', { p_agora: new Date().toISOString(), p_tenant: rede.tenantId })
  expect(((data ?? []) as { client_id: string }[]).filter(l => l.client_id === d)).toEqual([])
})

/** O pré-pago de R$ 80,00 pago com pontos (0,01 cada) e o resto em Pix. */
async function venderComPontos(cliente: string, pontos: number) {
  const { data, error } = await db().rpc('venda_com_fidelidade', {
    p_tenant: rede.tenantId, p_tipo: 'PROCEDIMENTO',
    p_args: {
      p_cliente: cliente, p_procedimento: rede.procedureId, p_unidade: rede.branchId, p_ator: dona.userId, p_vendedor: dona.userId,
      p_quantidade: 1, p_desconto: 0, p_validade_dias: null, p_unidades: [{ preco: 80 }],
      p_lancamentos: [{ amount: 80, is_paid: true, payment_method: 'PIX', paid_at: new Date().toISOString(), due_date: null }],
    },
    p_fidelidade: { pontos, desconto: pontos / 100 },
  })
  expect(error, error?.message).toBeNull()
  const venda = data as string
  const tx = (await db().from('financial_transactions').select('id, amount, loyalty_discount').eq('procedure_sale_id', venda).single()).data!
  expect([n(tx.amount), n(tx.loyalty_discount)]).toEqual([80 - pontos / 100, pontos / 100])
  return { venda, pago: tx.id as string }
}
const saldo = async (c: string) => n((await db().rpc('saldo_de_pontos', { p_cliente: c })).data)

async function estornarPelaFicha(p: Page, cliente: string, pago: string) {
  await p.goto(`/${slug}/clients/${cliente}?aba=financeiro`)
  await p.locator(`[data-lancamento="${pago}"]`).getByRole('button', { name: /Estornar|Desfazer o pagamento/ }).click()
  const janela = p.locator('dialog[open]')
  await expect(janela.locator('[data-venda-reabre]')).toBeVisible()
  const texto = ((await janela.innerText()) ?? '').replace(/\u00a0/g, ' ')
  await janela.getByLabel(/Motivo/).fill('e2e')
  await janela.getByRole('button', { name: 'Confirmar estorno' }).click()
  await expect(janela).toBeHidden({ timeout: 20_000 })
  return texto
}
async function emAberto(venda: string) {
  const { data } = await db().from('financial_transactions').select('amount').eq('procedure_sale_id', venda).eq('type', 'INCOME').eq('is_paid', false)
  return (data ?? []).map(t => n(t.amount))
}

test('ES-01 e EX-08: pago em parte com pontos, o estorno devolve os pontos e reabre os R$ 80,00', async ({ browser }) => {
  await configurar({ expiry_months: null, expiry_notice_days: null })
  const c = await rede.criarCliente('Parte')
  await ajustar(c, 500)
  const { venda, pago } = await venderComPontos(c, 500)
  const ctx = await browser.newContext({ storageState: dona.estado })
  try {
    const texto = await estornarPelaFicha(await ctx.newPage(), c, pago)
    expect(texto).toContain('o pré-pago volta a ter R$ 80,00 a receber')
  } finally { await ctx.close() }
  expect(await saldo(c), 'os 500 usados voltam, os 75 ganhos saem').toBe(500)
  expect(await emAberto(venda), 'a venda inteira volta a receber').toEqual([80])
  const { data } = await db().rpc('pdv_comandas', { p_tenant: rede.tenantId, p_branch: rede.branchId, p_situacao: 'TODAS',
    p_de: new Date(Date.now() - 86_400_000).toISOString(), p_ate: new Date(Date.now() + 86_400_000).toISOString() })
  const comanda = (await db().from('comandas').select('id').eq('procedure_sale_id', venda).single<{ id: string }>()).data!.id
  const linha = ((data ?? []) as { id: string; valor: number; em_aberto: number }[]).find(l => l.id === comanda)
  expect([n(linha?.valor), n(linha?.em_aberto)], 'a comanda diz o vendido uma vez').toEqual([80, 80])
})

test('ES-01 e EX-08: pago todo com pontos, a janela não fala em dinheiro de volta e a venda volta a receber', async ({ browser }) => {
  await configurar({ expiry_months: null, expiry_notice_days: null })
  const c = await rede.criarCliente('Toda')
  await ajustar(c, 8000)
  const { venda, pago } = await venderComPontos(c, 8000)
  const ctx = await browser.newContext({ storageState: dona.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`/${slug}/clients/${c}?aba=financeiro`)
    await expect(p.locator(`[data-lancamento="${pago}"]`).getByRole('button', { name: 'Desfazer o pagamento' })).toBeVisible()
    const texto = await estornarPelaFicha(p, c, pago)
    expect(texto).toContain('Nenhum dinheiro volta')
    expect(texto).not.toContain('O dinheiro volta')
    expect(texto).toContain('O pré-pago volta a ter R$ 80,00 a receber')
  } finally { await ctx.close() }
  expect(await saldo(c)).toBe(8000)
  expect(await emAberto(venda)).toEqual([80])
})

test('PG-02: o plano da assinatura sem a fidelidade não mostra pontos no app, na venda, na ficha nem no aviso', async ({ browser }) => {
  const daRede = await criarOutraRede(`${marca}p`)
  let dela: MembroDeTeste | null = null
  let cliente: Awaited<ReturnType<typeof clienteComSessao>> | null = null
  let plano = ''
  try {
    expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', daRede.tenantId)).error).toBeNull()
    const un = (await db().from('branches').select('id, slug').eq('id', daRede.branchId).single<{ id: string; slug: string }>()).data!
    dela = await criarMembro(`${marca}p`, { tenant: daRede.tenantId, rotulo: 'Admin da rede', donoDaRede: true, permissoes: [] })
    cliente = await clienteComSessao(`${marca}p`, un, { tenant: daRede.tenantId })
    const c = cliente.clientId
    expect((await db().from('loyalty_configs').upsert({
      tenant_id: daRede.tenantId, enabled: true, earn_mode: 'POR_REAL', points_per_real: 1, redeem_points_value: 0.01,
      redeem_min_points: 0, redeem_max_pct: 100, expiry_months: 1, expiry_notice_days: 60,
    }, { onConflict: 'tenant_id' })).error).toBeNull()
    expect((await db().rpc('ajustar_pontos', {
      p_tenant: daRede.tenantId, p_cliente: c, p_unidade: daRede.branchId, p_pontos: 900, p_motivo: 'saldo do teste', p_ator: 'e2e',
    })).error).toBeNull()
    expect((await db().from('financial_transactions').insert({
      branch_id: daRede.branchId, client_id: c, type: 'INCOME', category: 'Serviços', description: 'Sessão', amount: 75, loyalty_discount: 5,
      payment_method: 'PIX', is_paid: true, paid_at: new Date().toISOString(), created_by: 'e2e',
    })).error).toBeNull()
    const p1 = await db().from('platform_plans').insert({ nome: `[e2e] Plano ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
    expect(p1.error).toBeNull()
    plano = p1.data!.id

    const sinais = async () => {
      const equipe = await browser.newContext({ storageState: dela!.estado })
      const app = await browser.newContext({ storageState: cliente!.estado })
      try {
        const a = await app.newPage()
        await a.goto(`/${un.slug}/cliente/home`)
        await expect(a.getByRole('main').first()).toBeVisible()
        const noApp = await a.getByTestId('cartao-de-pontos').count()
        const p = await equipe.newPage()
        const venda = await abrirVendaNoPdv(p, `/${un.slug}`, c)
        await oQueVender(venda, 'Procedimento pré-pago')
        const naVenda = await venda.locator('[data-pontos-da-venda]').count()
        await p.goto(`/${un.slug}/clients/${c}?aba=financeiro`)
        await expect(p.locator('[data-lancamento]').first()).toBeVisible()
        return { noApp, naVenda, naFicha: await p.locator('[data-pago-com-fidelidade]').count() }
      } finally { await equipe.close(); await app.close() }
    }
    const comOPlano = async (funcionalidades: string[]) => {
      expect((await db().from('tenant_subscriptions').upsert({
        tenant_id: daRede.tenantId, plan_id: plano, valor_centavos: 0, recursos: { funcionalidades, limites: { unidades: null, membros: null, whatsapp: null } },
      }, { onConflict: 'tenant_id' })).error).toBeNull()
      await expirarRede(daRede.tenantId)
    }
    const todas = FUNCIONALIDADES.map(f => f.chave)

    await comOPlano(todas)
    expect(await sinais(), 'o controle: com a fidelidade no plano, aparece').toEqual({ noApp: 1, naVenda: 1, naFicha: 1 })
    await comOPlano(todas.filter(f => f !== 'fidelidade'))
    expect.soft(await sinais(), 'sem ela no plano, nada').toEqual({ noApp: 0, naVenda: 0, naFicha: 0 })
    const { data } = await db().rpc('avisos_de_vencimento', { p_agora: new Date().toISOString(), p_tenant: daRede.tenantId })
    expect(data ?? [], 'nem o aviso de vencimento').toEqual([])
  } finally {
    await dela?.limpar()
    await cliente?.limpar()
    await db().from('tenant_subscriptions').delete().eq('tenant_id', daRede.tenantId)
    await daRede.limpar()
    if (plano) await db().from('platform_plans').delete().eq('id', plano)
  }
})

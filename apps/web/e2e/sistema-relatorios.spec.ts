import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * Os relatórios comerciais do sistema (o Heitor, 02/12/2026: "quero saber MMR,
 * LTV e todas as informações de controle comercial do sistema em relação a
 * assinantes e tudo mais").
 *
 * - ligar a cobrança grava o MRR da rede no histórico, e cancelar grava zero;
 * - "Por plano" mostra as redes pagantes do plano, o MRR e o ticket médio;
 * - "Mês a mês" mostra o MRR novo, a expansão e o perdido de meses passados,
 *   as redes que pagaram pela primeira vez e o recebido;
 * - o gasto com tokens do Copilot no mês e o custo médio por rede que usou (o
 *   Heitor, 02/12: "inclui nos relatorios, gasto e custo médio de tokens por rede");
 * - o GERENTE vê a tela.
 *
 * O relatório com `?teste=1` soma TODAS as redes [e2e] (as de outros specs
 * também): os meses passados se conferem pela diferença antes/depois, e o
 * plano é só deste spec.
 */

test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')

const marca = Date.now().toString(36)
const db = () => banco()
const PLANO = `[e2e] Plano relatório ${marca}`

const reais = (centavos: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100)

/** 'AAAA-MM' de k meses atrás, em Brasília. */
function mesAtras(k: number): string {
  const [a = 0, m = 1] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' })
    .format(new Date()).split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 - k, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
/** Um instante no meio do mês (dia 6, meio-dia em Brasília). */
const noMes = (mes: string) => `${mes}-06T15:00:00Z`

interface MesDoBanco { mes: string; mrr_fim: number; novo: number; expansao: number; perdido: number; perdidas: number; convertidas: number; recebido: number; pagantes_fim: number
  copilot_usd: number | null; copilot_redes: number }
async function meses(): Promise<Record<string, MesDoBanco>> {
  const { data, error } = await db().rpc('plataforma_relatorio_comercial', { p_somente_teste: true })
  expect(error).toBeNull()
  return Object.fromEntries((data as { meses: MesDoBanco[] }).meses.map(m => [m.mes, m]))
}

let admin: AtendenteDeTeste
let gerente: AtendenteDeTeste
let a: OutraRede
let b: OutraRede
let planoId = ''
const M3 = mesAtras(3)
const M2 = mesAtras(2)
let antes: Record<string, MesDoBanco> = {}

test.beforeAll(async () => {
  test.setTimeout(600_000)
  admin = await criarAtendente(`rcad${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`rcge${marca}`, { papel: 'GERENTE' })
  a = await criarOutraRede(`rca${marca}`)
  b = await criarOutraRede(`rcb${marca}`)
  const { data: p, error } = await db().from('platform_plans').insert({ nome: PLANO, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  planoId = p!.id
})

test.afterAll(async () => {
  for (const r of [a, b]) if (r) {
    await db().from('subscription_invoices').delete().eq('tenant_id', r.tenantId)
    await db().from('copilot_uso_mensal').delete().eq('tenant_id', r.tenantId)
    await db().from('tenant_subscriptions').delete().eq('tenant_id', r.tenantId)
    await r.limpar()
  }
  await db().from('platform_plans').delete().eq('nome', PLANO)
  for (const s of [admin, gerente]) if (s) await s.limpar()
})

async function comSessao(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function historico(tenantId: string): Promise<number[]> {
  const { data, error } = await db().from('platform_mrr_historico').select('mrr_centavos')
    .eq('tenant_id', tenantId).order('em').order('id')
  expect(error).toBeNull()
  return (data ?? []).map((h: { mrr_centavos: number }) => h.mrr_centavos)
}

test.describe.serial('os relatórios comerciais', () => {
  test('ligar a cobrança grava o MRR da rede; cancelar grava zero', async () => {
    const { error: e1 } = await db().from('tenant_subscriptions')
      .insert({ tenant_id: b.tenantId, plan_id: planoId, valor_centavos: 15_000, cobranca: 'ativa' })
    expect(e1).toBeNull()
    // Em teste, a cobrança ligada ainda não é MRR.
    expect(await historico(b.tenantId)).toEqual([])
    await db().from('tenants').update({ plan_status: 'active' }).eq('id', b.tenantId)
    expect(await historico(b.tenantId)).toEqual([15_000])
    await db().from('tenant_subscriptions').update({ cobranca: 'cancelada' }).eq('tenant_id', b.tenantId)
    expect(await historico(b.tenantId)).toEqual([15_000, 0])
    // Volta a pagar (para o "Por plano" abaixo).
    await db().from('tenant_subscriptions').update({ cobranca: 'ativa', valor_centavos: 10_000 }).eq('tenant_id', b.tenantId)
    expect(await historico(b.tenantId)).toEqual([15_000, 0, 10_000])
  })

  test('"Por plano" e "Mês a mês" na tela', async ({ browser }) => {
    antes = await meses()
    const a3 = antes[M3]!
    const a2 = antes[M2]!

    // A rede A: assinou há 3 meses por R$ 200, subiu para R$ 300 há 2 meses.
    // A rede B: assinou há 3 meses por R$ 100 e saiu há 2 meses (o histórico
    // de agora, acima, fica no mês corrente).
    await db().from('tenant_subscriptions').insert({ tenant_id: a.tenantId, plan_id: planoId, valor_centavos: 30_000, cobranca: 'ativa' })
    await db().from('tenants').update({ plan_status: 'active' }).eq('id', a.tenantId)
    const { error: eH } = await db().from('platform_mrr_historico').insert([
      { tenant_id: a.tenantId, em: noMes(M3), mrr_centavos: 20_000 },
      { tenant_id: a.tenantId, em: noMes(M2), mrr_centavos: 30_000 },
      { tenant_id: b.tenantId, em: noMes(M3), mrr_centavos: 10_000 },
      { tenant_id: b.tenantId, em: noMes(M2), mrr_centavos: 0 },
    ])
    expect(eH).toBeNull()
    // O primeiro pagamento da A, há 3 meses.
    const { error: eF } = await db().from('subscription_invoices').insert({
      tenant_id: a.tenantId, asaas_payment_id: `e2e-rel-${marca}`, valor_centavos: 20_000,
      vencimento: `${M3}-06`, situacao: 'RECEIVED', pago_em: noMes(M3),
    })
    expect(eF).toBeNull()
    // O Copilot das duas redes há 3 meses: US$ 0,30 e US$ 0,10.
    const { error: eC } = await db().from('copilot_uso_mensal').insert([
      { tenant_id: a.tenantId, mes: `${M3}-01`, tokens: 100_000, pedidos: 5, custo_usd: 0.3 },
      { tenant_id: b.tenantId, mes: `${M3}-01`, tokens: 50_000, pedidos: 2, custo_usd: 0.1 },
    ])
    expect(eC).toBeNull()

    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/relatorios?teste=1`)
      await expect(p.getByRole('heading', { name: 'Relatórios', exact: true })).toBeVisible()

      const plano = p.locator(`[data-plano="${PLANO}"]`)
      await expect(plano.locator('td[data-label="Pagantes"]')).toHaveText('2')
      await expect(plano.locator('td[data-label="MRR"]')).toHaveText(reais(40_000))
      await expect(plano.locator('td[data-label="Ticket médio"]')).toHaveText(reais(20_000))

      const m3 = p.locator(`[data-mes="${M3}"]`)
      await expect(m3.locator('td[data-label="Novo"]')).toHaveText(reais(a3.novo + 30_000))
      await expect(m3.locator('td[data-label="MRR no fim"]')).toHaveText(reais(a3.mrr_fim + 30_000))
      await expect(m3.locator('td[data-label="Converteram"]')).toHaveText(String(a3.convertidas + 1))
      await expect(m3.locator('td[data-label="Recebido"]')).toHaveText(reais(a3.recebido + 20_000))

      const gasto = (a3.copilot_usd ?? 0) + 0.4
      const usd = async (rotulo: string) => Number(await m3.locator(`td[data-label="${rotulo}"]`).getAttribute('data-usd'))
      expect(await usd('Gasto com tokens')).toBeCloseTo(gasto, 6)
      expect(await usd('Médio por rede')).toBeCloseTo(gasto / (a3.copilot_redes + 2), 6)
      await expect(m3.locator('td[data-label="Médio por rede"]')).toContainText(`(${a3.copilot_redes + 2})`)

      const m2 = p.locator(`[data-mes="${M2}"]`)
      await expect(m2.locator('td[data-label="Expansão"]')).toHaveText(reais(a2.expansao + 10_000))
      await expect(m2.locator('td[data-label="Perdido"]'))
        .toHaveText(`${reais(a2.perdido + 10_000)} (${a2.perdidas + 1})`)
      await expect(m2.locator('td[data-label="MRR no fim"]')).toHaveText(reais(a2.mrr_fim + 30_000))

      // Sem ?teste=1, o plano [e2e] não aparece.
      await p.goto(`${SIS()}/relatorios`)
      await expect(p.getByRole('heading', { name: 'Relatórios', exact: true })).toBeVisible()
      await expect(p.locator(`[data-plano="${PLANO}"]`)).toHaveCount(0)
    })
  })

  test('o GERENTE vê os relatórios', async ({ browser }) => {
    await comSessao(browser, gerente.estado, async p => {
      await p.goto(`${SIS()}/relatorios?teste=1`)
      await expect(p.getByRole('heading', { name: 'Relatórios', exact: true })).toBeVisible()
      await expect(p.locator(`[data-plano="${PLANO}"] td[data-label="Pagantes"]`)).toHaveText('2')
    })
  })
})

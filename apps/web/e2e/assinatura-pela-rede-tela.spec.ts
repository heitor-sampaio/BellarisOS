import { test, expect, request, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { plataformaNoAr, urlDaPlataforma } from './apoio/plataforma'
import { chamarAcao } from './apoio/acao-direta'
import { subirAsaasFalso, type AsaasFalso } from './apoio/asaas-falso'

/**
 * As TELAS da assinatura pela rede (desenho de 2026-12-09, Tarefa 7): a Admin
 * da rede escolhe o plano, sobe, desce, cancela e desfaz em Configurações →
 * Assinatura; a rede suspensa sem cobrança assina em `/conta-suspensa`. Antes
 * de confirmar, a tela mostra o que muda e quanto (princípio 3). Pelo app, nada
 * disso (o Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem
 * mudar plano, apenas pela versão desktop").
 *
 * Contra o BUILD, numa rede [e2e] própria, com o Asaas FALSO na porta fixa
 * (como `assinatura-pela-rede.spec.ts`). As datas são relativas a hoje.
 */
test.skip(!process.env.ASAAS_BASE_URL_TESTE || !plataformaNoAr(), 'só contra o build: o sistema precisa subir com ASAAS_BASE_URL_TESTE')

const PORTA = 3198
const ROTA = '/admin/settings?tab=assinatura'
const UA_DO_APP = 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 BellarisOSApp'
/** O app que já está na Play: sem a marca, com o que a casca injeta antes da página. */
const CAPACITOR_SEM_A_MARCA = 'window.androidBridge = { postMessage: () => {} }; '
  + 'window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" }'
const marca = Date.now().toString(36)
const db = () => banco()
const documento = (n: number) => `${n}${String(Date.now()).slice(-10)}`
const nome = (plano: string) => `[e2e] ${plano} ${marca}`

let asaas: AsaasFalso
let essencial = ''  // 10000
let pro = ''        // 20000
let escala = ''     // 30000
const redes: OutraRede[] = []
const membros: MembroDeTeste[] = []

/** O dia em São Paulo, `n` dias a partir de hoje (AAAA-MM-DD). */
const dia = (n = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + n * 86_400_000))
const diaEmSP = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
/** Um mês depois de `d` (AAAA-MM-DD), como o `interval '1 month'` do Postgres. */
function mesDepois(d: string) {
  const [a, m, x] = d.split('-').map(Number) as [number, number, number]
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(a, m, Math.min(x, ultimo))).toISOString().slice(0, 10)
}
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)
/** dd/mm, como a tela escreve. */
const ddmm = (d: string) => d.split('-').reverse().slice(0, 2).join('/')
const reais = (centavos: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100)

async function plano(rotulo: string, valor: number) {
  const { data, error } = await db().from('platform_plans')
    .insert({ nome: nome(rotulo), valor_centavos: valor, ativo: true })
    .select('id').single<{ id: string }>()
  expect(error, `criar o plano ${rotulo}`).toBeNull()
  return data!.id
}

/** Expira o cache da rede (`rede:<id>`), como o sistema faz depois de mudar a assinatura. */
async function expirarRede(tenantId: string) {
  const r = await fetch(`${process.env.E2E_BASE_URL}/api/interno/expirar`, {
    method: 'POST', headers: { authorization: `Bearer ${process.env.INTERNO_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ tags: [`rede:${tenantId}`] }),
  })
  expect(r.status).toBe(200)
}

async function novaRede(rotulo: string, dados: Record<string, unknown>) {
  const r = await criarOutraRede(`${rotulo}${marca}`)
  redes.push(r)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString(), ...dados }).eq('id', r.tenantId)).error).toBeNull()
  await expirarRede(r.tenantId)
  return r
}

async function donoDa(r: OutraRede, rotulo: string) {
  const m = await criarMembro(`${rotulo}dono${marca}`, { tenant: r.tenantId, donoDaRede: true, permissoes: [] })
  membros.push(m)
  return m
}

/**
 * A rede no MÊS PAGO: o Pro com a cobrança ligada e a mensalidade de 5 dias
 * atrás paga (o ciclo vai até um mês depois dela).
 */
async function redeNoMesPago(rotulo: string) {
  const r = await novaRede(rotulo, { plan_status: 'active', plan_name: nome('Pro'), document: documento(5), trial_ends_at: new Date(Date.now() - 40 * 86_400_000).toISOString() })
  const sub = `sub_${marca}_${rotulo}`
  expect((await db().from('tenant_subscriptions').insert({
    tenant_id: r.tenantId, plan_id: pro, valor_centavos: 20000,
    recursos: { funcionalidades: ['agenda'], limites: { unidades: null, membros: null, whatsapp: null } },
    cobranca: 'ativa', asaas_customer_id: `cus_${marca}_${rotulo}`, asaas_subscription_id: sub, valor_no_asaas_centavos: 20000,
  })).error, 'gravar a assinatura').toBeNull()
  expect((await db().from('subscription_invoices').insert({
    tenant_id: r.tenantId, asaas_payment_id: `pay_${marca}_${rotulo}_pago`, asaas_subscription_id: sub,
    valor_centavos: 20000, vencimento: dia(-5), situacao: 'RECEIVED', pago_em: new Date().toISOString(),
  })).error, 'gravar a fatura paga').toBeNull()
  await expirarRede(r.tenantId)
  return r
}

type Assinatura = {
  plan_id: string | null; cobranca: string; agendado: Record<string, unknown> | null
  proporcional_pendente: { valor_centavos: number; invoice_url?: string | null } | null
}
async function assinatura(tenantId: string) {
  const { data } = await db().from('tenant_subscriptions')
    .select('plan_id, cobranca, agendado, proporcional_pendente').eq('tenant_id', tenantId).maybeSingle<Assinatura>()
  return data
}

/** O app da rede pedindo ao sistema, sem a tela (o preparo de um caso). */
async function pedir(tenantId: string, pedido: Record<string, unknown>) {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const r = await ctx.post('/api/interno/assinatura', {
      headers: { authorization: `Bearer ${process.env.INTERNO_SECRET}` },
      data: { tenantId, pedido, ator: { id: randomUUID(), nome: '[e2e] Admin da rede' } },
      timeout: 60_000,
    })
    expect(await r.json()).toMatchObject({ ok: true })
  } finally { await ctx.dispose() }
}

async function comSessao(browser: Browser, m: MembroDeTeste, opcoes: BrowserContextOptions, fn: (p: Page) => Promise<void>, antes?: string) {
  const ctx = await browser.newContext({ storageState: m.estado, ...opcoes })
  if (antes) await ctx.addInitScript(antes)
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(300_000)
  asaas = await subirAsaasFalso(PORTA)
  // A assinatura nova já nasce com a primeira cobrança: é ela que o "Pagar" abre.
  asaas.faturaAoAssinar = true
  essencial = await plano('Essencial', 10000)
  pro = await plano('Pro', 20000)
  escala = await plano('Escala', 30000)
})

test.afterAll(async () => {
  const b = db()
  const falhas: string[] = []
  const anote = (o: string, e: { message: string } | null) => { if (e) falhas.push(`${o}: ${e.message}`) }
  for (const m of membros) {
    anote('notificações', (await b.from('user_notifications').delete().eq('user_id', m.userId)).error)
    await m.limpar()
  }
  for (const r of redes) {
    for (const t of ['subscription_invoices', 'tenant_subscriptions', 'platform_audit_log'] as const) {
      anote(t, (await b.from(t).delete().eq('tenant_id', r.tenantId)).error)
    }
    await r.limpar()
  }
  anote('planos', (await b.from('platform_plans').delete().like('nome', `[e2e]%${marca}`)).error)
  if (asaas) await asaas.fechar()
  expect(falhas).toEqual([])
})

test('no teste, assinar o Pro mostra "Plano Pro a partir de" e o Pagar', async ({ browser }) => {
  test.setTimeout(180_000)
  const fim = new Date(Date.now() + 6 * 86_400_000).toISOString()
  const r = await novaRede('ta', { plan_status: 'trial', trial_ends_at: fim, document: documento(3) })
  const dono = await donoDa(r, 'ta')
  const linha = `Plano ${nome('Pro')} a partir de ${ddmm(diaEmSP(fim))}`
  await comSessao(browser, dono, {}, async p => {
    await p.goto(ROTA)
    await p.getByRole('button', { name: `Assinar: ${nome('Pro')}` }).click({ timeout: 30_000 })
    const janela = p.getByRole('alertdialog', { name: `Assinar o plano ${nome('Pro')}` })
    await expect(janela.getByText(`${linha}: ${reais(20000)}/mês.`, { exact: true })).toBeVisible({ timeout: 20_000 })
    await janela.getByRole('button', { name: 'Confirmar' }).click()
    await expect(janela.getByRole('link', { name: 'Pagar' })).toHaveAttribute('href', /^https:\/\/asaas\.invalid\/i\/pay_falsa_/, { timeout: 60_000 })
    await janela.getByRole('button', { name: 'Fechar' }).click()
    await expect(p.locator('[data-agendado]')).toHaveText(linha, { timeout: 20_000 })
    // Com o plano escolhido, a tabela recolhe: abre de novo pelo "Trocar de plano".
    await expect(p.getByRole('button', { name: 'Trocar de plano' })).toHaveAttribute('aria-expanded', 'false')
    await expect(p.getByRole('button', { name: /^(Assinar|Mudar para este):/ })).toHaveCount(0)
  })
  expect(await assinatura(r.tenantId)).toMatchObject({ plan_id: pro, cobranca: 'ativa' })
})

test('subir mostra o proporcional antes de confirmar e depois a fatura', async ({ browser }) => {
  test.setTimeout(180_000)
  const r = await redeNoMesPago('tb')
  const dono = await donoDa(r, 'tb')
  const fim = mesDepois(dia(-5))
  const dias = diasEntre(dia(), fim)
  const bruto = Math.floor(10000 * dias / diasEntre(dia(-5), fim))
  const proporcional = bruto < 500 ? 0 : bruto
  await comSessao(browser, dono, {}, async p => {
    await p.goto(ROTA)
    await p.getByRole('button', { name: 'Trocar de plano' }).click({ timeout: 30_000 })
    await p.getByRole('button', { name: `Mudar para este: ${nome('Escala')}` }).click()
    const janela = p.getByRole('alertdialog', { name: `Mudar para o plano ${nome('Escala')}` })
    await expect(janela).toContainText(
      `Hoje: ${reais(proporcional)} (proporcional de ${dias} dias). A partir de ${ddmm(fim)}: ${reais(30000)}/mês.`, { timeout: 20_000 })
    await janela.getByRole('button', { name: 'Confirmar' }).click()
    const pagar = janela.getByRole('link', { name: 'Pagar' })
    await expect(pagar).toHaveAttribute('href', /^https:\/\/asaas\.invalid\/i\/pay_falsa_/, { timeout: 60_000 })
    const s = (await assinatura(r.tenantId))!
    expect(s.plan_id).toBe(escala)
    expect(s.proporcional_pendente?.valor_centavos).toBe(proporcional)
    await expect(pagar).toHaveAttribute('href', s.proporcional_pendente!.invoice_url!)
  })
})

test('descer mostra o agendado e Desfazer o tira', async ({ browser }) => {
  test.setTimeout(180_000)
  const r = await redeNoMesPago('tc')
  const dono = await donoDa(r, 'tc')
  const linha = `Plano ${nome('Essencial')} a partir de ${ddmm(mesDepois(dia(-5)))}. Até lá, segue o ${nome('Pro')}.`
  await comSessao(browser, dono, {}, async p => {
    await p.goto(ROTA)
    await p.getByRole('button', { name: 'Trocar de plano' }).click({ timeout: 30_000 })
    await p.getByRole('button', { name: `Mudar para este: ${nome('Essencial')}` }).click()
    const janela = p.getByRole('alertdialog', { name: `Mudar para o plano ${nome('Essencial')}` })
    await expect(janela.getByText(linha, { exact: true })).toBeVisible({ timeout: 20_000 })
    await janela.getByRole('button', { name: 'Confirmar' }).click()
    await expect(janela).toHaveCount(0, { timeout: 60_000 })
    const agendado = p.locator('[data-agendado]')
    await expect(agendado).toHaveText(linha, { timeout: 20_000 })
    expect((await assinatura(r.tenantId))!.agendado).toMatchObject({ plan_id: essencial })

    await p.getByRole('button', { name: 'Desfazer' }).click()
    await expect(agendado).toHaveCount(0, { timeout: 60_000 })
  })
  expect((await assinatura(r.tenantId))!.agendado).toBeNull()
})

test('cancelar pede o motivo', async ({ browser }) => {
  test.setTimeout(180_000)
  const r = await redeNoMesPago('td')
  const dono = await donoDa(r, 'td')
  const linha = `Sua assinatura termina em ${ddmm(mesDepois(dia(-5)))}.`
  await comSessao(browser, dono, {}, async p => {
    await p.goto(ROTA)
    await p.getByRole('button', { name: 'Cancelar assinatura' }).click({ timeout: 30_000 })
    const janela = p.getByRole('alertdialog', { name: 'Cancelar assinatura' })
    await expect(janela.getByText(linha, { exact: true })).toBeVisible({ timeout: 20_000 })
    const confirmar = janela.getByRole('button', { name: 'Confirmar' })
    await expect(confirmar).toBeDisabled()
    // Quatro motivos fixos: o segmentado (docs/regras/design.md). Com "Outro", o texto é obrigatório.
    await janela.getByRole('group', { name: 'Motivo' }).getByRole('button', { name: 'Outro' }).click()
    await expect(confirmar).toBeDisabled()
    await janela.getByLabel('Conte mais').fill('A agenda online')
    await expect(confirmar).toBeEnabled()
    await confirmar.click()
    await expect(janela).toHaveCount(0, { timeout: 60_000 })
    await expect(p.locator('[data-agendado]')).toHaveText(linha, { timeout: 20_000 })
    await expect(p.getByRole('button', { name: 'Desfazer' })).toBeVisible()
  })
  expect((await assinatura(r.tenantId))!.agendado).toMatchObject({ cancelar: true, motivo: 'Outro: A agenda online' })
})

test('rede suspensa sem cobrança assina em /conta-suspensa', async ({ browser }) => {
  test.setTimeout(180_000)
  const r = await novaRede('te', { plan_status: 'trial', trial_ends_at: new Date(Date.now() - 10 * 86_400_000).toISOString(), document: documento(6) })
  const dono = await donoDa(r, 'te')
  const outro = await criarMembro(`teoutro${marca}`, { tenant: r.tenantId, permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }] })
  membros.push(outro)
  expect((await db().from('tenants').update({ plan_status: 'suspended', em_atraso_desde: dia(-10) }).eq('id', r.tenantId)).error).toBeNull()
  await expirarRede(r.tenantId)

  // Quem não é a Admin da rede: a página de sempre, e a action recusa.
  await comSessao(browser, outro, {}, async p => {
    await p.goto('/conta-suspensa')
    await expect(p.getByRole('heading', { name: 'Acesso suspenso por falta de pagamento' })).toBeVisible({ timeout: 30_000 })
    await expect(p.getByRole('button', { name: /^Assinar/ })).toHaveCount(0)
    const resposta = await chamarAcao(p, 'actions/assinatura.ts', 'assinarNaContaSuspensa', '/conta-suspensa', [pro])
    expect(resposta.texto).not.toContain('"ok":true')
  })
  expect(await assinatura(r.tenantId)).toBeNull()

  await comSessao(browser, dono, {}, async p => {
    await p.goto('/conta-suspensa')
    await expect(p.getByRole('heading', { name: 'Acesso suspenso por falta de pagamento' })).toBeVisible({ timeout: 30_000 })
    await p.getByRole('button', { name: `Assinar: ${nome('Pro')}` }).click()
    const janela = p.getByRole('alertdialog', { name: `Assinar o plano ${nome('Pro')}` })
    await expect(janela.getByText(`Plano ${nome('Pro')} a partir de ${ddmm(dia())}: ${reais(20000)}/mês.`, { exact: true })).toBeVisible({ timeout: 20_000 })
    await janela.getByRole('button', { name: 'Confirmar' }).click()
    await expect(janela.getByRole('link', { name: 'Pagar' })).toHaveAttribute('href', /^https:\/\/asaas\.invalid\/i\/pay_falsa_/, { timeout: 60_000 })

    // Fechou antes de o Asaas avisar a fatura: a página não some com o "Pagar" para sempre.
    await janela.getByRole('button', { name: 'Fechar' }).click()
    await expect(p.getByText('A fatura está sendo gerada.')).toBeVisible({ timeout: 20_000 })
    const sub = (await db().from('tenant_subscriptions').select('asaas_subscription_id').eq('tenant_id', r.tenantId).single<{ asaas_subscription_id: string }>()).data!
    expect((await db().from('subscription_invoices').insert({
      tenant_id: r.tenantId, asaas_payment_id: `pay_${marca}_te`, asaas_subscription_id: sub.asaas_subscription_id,
      valor_centavos: 20000, vencimento: dia(3), situacao: 'PENDING', invoice_url: `https://asaas.invalid/i/pay_${marca}_te`,
    })).error, 'gravar a fatura como o webhook').toBeNull()
    await p.getByRole('link', { name: 'Atualizar' }).click()
    await expect(p.getByRole('link', { name: /^Pagar agora/ })).toHaveAttribute('href', `https://asaas.invalid/i/pay_${marca}_te`, { timeout: 20_000 })
  })
  expect(await assinatura(r.tenantId)).toMatchObject({ plan_id: pro, cobranca: 'ativa' })
})

test('no celular, os planos são cartões e a comparação fica recolhida', async ({ browser }) => {
  test.setTimeout(180_000)
  const r = await novaRede('th', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: documento(8) })
  const dono = await donoDa(r, 'th')
  await comSessao(browser, dono, { viewport: { width: 390, height: 844 } }, async p => {
    await p.goto(ROTA)
    const planos = p.getByRole('region', { name: 'Planos' })
    // O cartão do plano: o nome, o preço e o botão, à vista.
    const cartao = planos.getByRole('article', { name: nome('Pro') })
    await expect(cartao).toContainText(reais(20000), { timeout: 30_000 })
    await expect(cartao.getByRole('button', { name: `Assinar: ${nome('Pro')}` })).toBeVisible()
    // A matriz (uma linha por recurso) fica recolhida até pedir.
    const comparar = planos.getByRole('button', { name: 'Comparar os planos' })
    await expect(comparar).toHaveAttribute('aria-expanded', 'false')
    await expect(planos.getByRole('rowheader', { name: 'Agenda' })).toBeHidden()
    // Recolhida, a seção dos planos cabe em pouco mais de uma tela (a matriz aberta passava de 7 mil px).
    expect((await planos.boundingBox())!.height).toBeLessThan(1200)
    await comparar.click()
    await expect(planos.getByRole('rowheader', { name: 'Agenda' })).toBeVisible()
  })
})

test('no app (com a marca) a aba não oferece assinar nem trocar', async ({ browser }) => {
  test.setTimeout(240_000)
  const noTeste = await novaRede('tf', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: documento(7) })
  const donoNoTeste = await donoDa(noTeste, 'tf')
  const pago = await redeNoMesPago('tg')
  const donoPago = await donoDa(pago, 'tg')
  await pedir(pago.tenantId, { acao: 'plano', planoId: essencial })
  await expirarRede(pago.tenantId)

  for (const [opcoes, antes] of [[{ userAgent: UA_DO_APP }, undefined], [{}, CAPACITOR_SEM_A_MARCA]] as const) {
    await comSessao(browser, donoNoTeste, opcoes, async p => {
      await p.goto(ROTA)
      await expect(p.getByText('Situação', { exact: true })).toBeVisible({ timeout: 30_000 })
      await expect(p.getByRole('button', { name: /^Assinar/ })).toHaveCount(0)
    }, antes)
    await comSessao(browser, donoPago, opcoes, async p => {
      await p.goto(ROTA)
      // O agendado continua à vista, para ler.
      await expect(p.locator('[data-agendado]')).toHaveText(
        `Plano ${nome('Essencial')} a partir de ${ddmm(mesDepois(dia(-5)))}. Até lá, segue o ${nome('Pro')}.`, { timeout: 30_000 })
      for (const botao of ['Trocar de plano', 'Cancelar assinatura', 'Desfazer']) {
        await expect(p.getByRole('button', { name: botao })).toHaveCount(0)
      }
      await expect(p.getByRole('button', { name: /^Mudar para este/ })).toHaveCount(0)
    }, antes)
  }
})

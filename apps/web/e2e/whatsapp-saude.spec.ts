import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { createHmac, randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { chamarAcao } from './apoio/acao-direta'
import { subirGraphFalsa, type GraphFalsa } from './apoio/graph-falsa'

/**
 * A saúde e o gasto do WhatsApp oficial (o Heitor, 28/12: "sistema de monitoramento da saúde da conta
 * do whatsapp conectada na api oficial"; "conferencia se tem forma de pagamento cadastradada" e
 * "controle de custo baseado no que foi enviado"). Tudo contra a Graph falsa.
 */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36)
const SEGREDO = `segredo-${marca}`
const db = () => banco()
let rede: OutraRede, bloqueada: OutraRede, graph: GraphFalsa
let admin: MembroDeTeste, gestor: MembroDeTeste, semConfig: MembroDeTeste

test.beforeAll(async () => {
  test.setTimeout(180_000)
  ;[rede, bloqueada, graph] = await Promise.all([criarOutraRede(`wsa${marca}`), criarOutraRede(`wsx${marca}`), subirGraphFalsa()])
  expect((await db().from('tenants').update({ is_active: false }).eq('id', bloqueada.tenantId)).error).toBeNull()
  admin = await criarMembro(`wsa${marca}`, { tenant: rede.tenantId, rotulo: 'Admin WhatsApp', donoDaRede: true, permissoes: [] })
  gestor = await criarMembro(`wsg${marca}`, { tenant: rede.tenantId, rotulo: 'Configura', permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }] })
  semConfig = await criarMembro(`wsn${marca}`, { tenant: rede.tenantId, rotulo: 'Sem configurar', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }] })
})
test.afterAll(async () => {
  for (const m of [admin, gestor, semConfig]) await m?.limpar()
  await rede?.limpar(); await bloqueada?.limpar(); await graph?.fechar()
})
// Cada teste tem a rede só para o número dele.
test.beforeEach(async () => {
  await db().from('messages').delete().eq('tenant_id', rede.tenantId)
  await db().from('conversations').delete().eq('tenant_id', rede.tenantId)
  await db().from('whatsapp_gasto_limites').delete().eq('tenant_id', rede.tenantId)
  await db().from('whatsapp_numbers').delete().in('tenant_id', [rede.tenantId, bloqueada.tenantId])
  await db().from('user_notifications').delete().in('user_id', [admin.userId, gestor.userId])
})

interface Numero { id: string; fone: string; waba: string; label: string }
async function numero(extra: Record<string, unknown> = {}, tenant = rede.tenantId): Promise<Numero> {
  const fone = `7${Date.now()}${Math.floor(Math.random() * 1000)}`, waba = `5${Date.now()}${Math.floor(Math.random() * 1000)}`
  const label = `${PREFIXO} Recepção ${fone.slice(-5)}`
  const { data, error } = await db().from('whatsapp_numbers').insert({
    tenant_id: tenant, provider: 'official', label, is_active: true, is_default: false, phone_number_id: fone, waba_id: waba,
    config: { accessToken: 'tok', phoneNumberId: fone, wabaId: waba, appSecret: SEGREDO, graphBase: graph.url }, ...extra,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const n = { id: data!.id, fone, waba, label }
  meta(n)
  return n
}
/** O que a Meta responde do número: tudo certo, menos o que o teste mudar. */
function meta(n: Numero, m: { envio?: string; entidades?: object[]; qualidade?: string; pagamento?: boolean; limite?: string } = {}) {
  graph.responder(`/${n.fone}`, { id: n.fone, health_status: { can_send_message: m.envio ?? 'AVAILABLE', entities: m.entidades ?? [] },
    quality_rating: m.qualidade ?? 'GREEN', whatsapp_business_manager_messaging_limit: m.limite ?? 'TIER_2K' })
  graph.responder(`/${n.waba}`, { id: n.waba, ...(m.pagamento === false ? {} : { primary_funding_id: '99' }) })
}
const job = async (r: APIRequestContext, tenant = rede.tenantId) => {
  const res = await r.get(`/api/cron/whatsapp-saude?rede=${tenant}`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
  expect(res.status(), await res.text()).toBe(200)
}
const saude = async (n: Numero) => (await db().from('whatsapp_saude').select('*').eq('numero_id', n.id).maybeSingle()).data
const sino = async (quem: MembroDeTeste, tipo = 'whatsapp.saude') =>
  ((await db().from('user_notifications').select('title, body, data').eq('user_id', quem.userId).eq('type', tipo).order('created_at')).data ?? []) as { title: string; body: string; data: Record<string, unknown> | null }[]
const chamadas = (n: Numero) => graph.chamadas.filter(c => c.caminho.endsWith(`/${n.fone}`) || c.caminho.endsWith(`/${n.waba}`)).length
async function como<T>(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const ABA = '/admin/settings?tab=integrations'
const acao = async (p: Page, nome: string, args: unknown[]) => (await chamarAcao(p, 'actions/integrations.ts', nome, ABA, args)).texto

test('tudo certo: grava a leitura e o limite, e não avisa ninguém', async ({ request }) => {
  const n = await numero()
  await job(request)
  expect(await saude(n)).toMatchObject({ situacao: 'ok', motivos: [], leitura: { qualidade: 'alta', pagamento: true, tokenRecusado: false } })
  expect((await saude(n))!.lida_em).toBeTruthy()
  expect((await db().from('whatsapp_numbers').select('meta_limite').eq('id', n.id).single()).data!.meta_limite).toBe(2000)
  expect(await sino(admin)).toEqual([])
})

test('sem forma de pagamento: a Admin da rede é avisada uma vez, e de novo quando volta', async ({ request }) => {
  const n = await numero()
  meta(n, { pagamento: false })
  await job(request); await job(request)
  expect((await saude(n))!.situacao).toBe('parado')
  const avisos = await sino(admin)
  expect(avisos).toHaveLength(1)
  expect(avisos[0]!.title).toContain('parou de enviar')
  expect(avisos[0]!.body).toContain(n.label)
  expect(avisos[0]!.body).toMatch(/forma de pagamento/)
  expect(avisos[0]!.data).toMatchObject({ caminho: ABA })
  expect(await sino(gestor), 'quem só configura não recebe').toEqual([])
  meta(n)
  await job(request)
  expect((await sino(admin)).map(a => a.title)[1]).toContain('voltou ao normal')
})

test('atenção, bloqueio e token recusado', async ({ request }) => {
  const baixa = await numero(), bloqueado = await numero(), token = await numero()
  meta(baixa, { qualidade: 'RED' })
  meta(bloqueado, { envio: 'BLOCKED', entidades: [{ entity_type: 'WABA', id: '1', can_send_message: 'BLOCKED', errors: [{ error_code: 131031, error_description: 'Account has been locked.' }] }] })
  graph.falharGet(`/${token.fone}`, { status: 400, code: 190 })
  await job(request)
  expect(await saude(baixa)).toMatchObject({ situacao: 'atencao', motivos: [{ tipo: 'qualidade_baixa' }] })
  expect((await saude(bloqueado))!.motivos[0].texto).toContain('Account has been locked.')
  expect(await saude(token)).toMatchObject({ situacao: 'parado', motivos: [{ tipo: 'token' }] })
  expect(await sino(admin)).toHaveLength(3)
})

test('a Meta fora do ar mantém a última leitura; o campo recusado fica não conferido', async ({ request }) => {
  const n = await numero()
  await job(request)
  const antes = (await saude(n))!
  graph.falharGet(`/${n.fone}`, { status: 503 }); graph.falharGet(`/${n.waba}`, { status: 503 })
  await job(request)
  expect(await saude(n)).toMatchObject({ situacao: 'ok', leitura: antes.leitura, lida_em: antes.lida_em })
  graph.falharGet(`/${n.fone}`, null)
  graph.falharGet(`/${n.waba}`, { status: 403, code: 200 })
  await job(request)
  expect(await saude(n)).toMatchObject({ situacao: 'ok', leitura: { pagamento: null, qualidade: 'alta' } })
  // Uma resposta que não é a da conta não quer dizer "sem pagamento".
  graph.falharGet(`/${n.waba}`, null); graph.responder(`/${n.waba}`, {})
  await job(request)
  expect((await saude(n))!.leitura.pagamento).toBeNull()
  expect(await sino(admin)).toEqual([])
})

/** Mensagens entregues e cobradas pela Meta naquele número. */
async function cobradas(n: Numero, quantas: number, quando = new Date(), categoria = 'marketing') {
  const { data: c, error } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', whatsapp_number_id: n.id, status: 'open',
    contact_name: 'x', contact_phone: `55489${String(Math.random()).slice(2, 10)}` }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  expect((await db().from('messages').insert(Array.from({ length: quantas }, () => ({ tenant_id: rede.tenantId, conversation_id: c!.id, whatsapp_number_id: n.id,
    channel: 'whatsapp', provider: 'official', content: 'x', direction: 'outbound', status: 'delivered', external_id: randomUUID(),
    cobrada: true, cobranca_categoria: categoria, created_at: quando.toISOString() })))).error).toBeNull()
}

test('se a Meta já cobrou deste número, a falta do campo não vira "sem pagamento"', async ({ request }) => {
  const n = await numero()
  await cobradas(n, 1, new Date(Date.now() - 20 * 86_400_000))
  meta(n, { pagamento: false })
  await job(request)
  expect(await saude(n)).toMatchObject({ situacao: 'ok', leitura: { pagamento: null } })
  // Apareceu uma vez e sumiu: aí a forma de pagamento foi tirada.
  meta(n); await job(request)
  meta(n, { pagamento: false }); await job(request)
  expect(await saude(n)).toMatchObject({ situacao: 'parado', leitura: { pagamento: false } })
})

test('a resposta que não diz se envia não apaga o bloqueio', async ({ request }) => {
  const n = await numero()
  meta(n, { envio: 'BLOCKED' })
  await job(request)
  const antes = (await saude(n))!
  for (const corpo of [{}, { id: n.fone }]) {
    graph.responder(`/${n.fone}`, corpo)
    await job(request)
    expect(await saude(n)).toMatchObject({ situacao: 'parado', lida_em: antes.lida_em })
  }
})

test('desligado, removido e rede bloqueada não são lidos', async ({ request }) => {
  const off = await numero({ is_active: false }), saiu = await numero({ is_active: false, removido_em: new Date().toISOString() })
  const daBloqueada = await numero({}, bloqueada.tenantId)
  await job(request); await job(request, bloqueada.tenantId)
  expect([off, saiu, daBloqueada].map(chamadas)).toEqual([0, 0, 0])
})

async function avisoDaMeta(r: APIRequestContext, n: { waba: string }, field: string, segredo = SEGREDO) {
  const corpo = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: n.waba, time: 1, changes: [{ field, value: { event: 'ACCOUNT_RESTRICTION' } }] }] })
  return (await r.post('/api/webhooks/whatsapp', { data: corpo, headers: { 'content-type': 'application/json',
    'x-hub-signature-256': `sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}` } })).status()
}

test('o aviso de conta da Meta manda ler de novo, e quem decide é a leitura', async ({ request }) => {
  const n = await numero()
  for (const campo of ['account_update', 'account_review_update', 'phone_number_quality_update', 'business_capability_update']) {
    const antes = chamadas(n)
    expect(await avisoDaMeta(request, n, campo)).toBe(200)
    await expect.poll(() => chamadas(n), { message: campo }).toBeGreaterThan(antes)
  }
  // O aviso diz "restrita"; a Meta, perguntada, diz que está tudo certo.
  await expect.poll(async () => (await saude(n))?.situacao).toBe('ok')
  meta(n, { envio: 'BLOCKED' })
  await avisoDaMeta(request, n, 'account_update')
  await expect.poll(async () => (await saude(n))?.situacao).toBe('parado')
})

test('o aviso de conta de uma rede bloqueada não lê nem avisa', async ({ request }) => {
  const n = await numero({}, bloqueada.tenantId)
  expect(await avisoDaMeta(request, n, 'account_update')).toBe(200)
  await new Promise(r => setTimeout(r, 1500))
  expect(chamadas(n)).toBe(0)
})

test('aviso com assinatura errada é recusado, e conta desconhecida responde 200, sem ler nada', async ({ request }) => {
  const n = await numero()
  expect(await avisoDaMeta(request, n, 'account_update', 'outro')).toBe(401)
  expect(await avisoDaMeta(request, { waba: '404404404' }, 'account_update')).toBe(200)
  await new Promise(r => setTimeout(r, 1500))
  expect(chamadas(n)).toBe(0)
})

test('"Conferir agora": um por minuto, só de número da rede e com Configurações', async ({ browser }) => {
  const n = await numero(), deOutra = await numero({}, bloqueada.tenantId)
  await como(browser, gestor, async p => {
    expect(await acao(p, 'conferirSaudeAgora', [n.id])).toContain('"ok":true')
    expect((await saude(n))!.situacao).toBe('ok')
    const antes = chamadas(n)
    expect(await acao(p, 'conferirSaudeAgora', [n.id])).toMatch(/Espere um minuto/)
    expect(chamadas(n)).toBe(antes)
    expect(await acao(p, 'conferirSaudeAgora', [deOutra.id])).toContain('"ok":false')
    expect(await acao(p, 'conferirSaudeAgora', ['x'])).toContain('"ok":false')
  })
  await como(browser, semConfig, async p => {
    const outro = await numero()
    await acao(p, 'conferirSaudeAgora', [outro.id])
    expect(chamadas(outro)).toBe(0)
  })
})

const limiteDe = async () => (await db().from('whatsapp_gasto_limites').select('limite_centavos, faixa').eq('tenant_id', rede.tenantId).maybeSingle()).data

test('o gasto avisa em 80% e em 100%, uma vez cada, e recomeça quando o limite muda', async ({ request, browser }) => {
  const n = await numero()
  await como(browser, admin, async p => {
    expect(await acao(p, 'definirLimiteDeGasto', ['1,00'])).toContain('"ok":true')
    await cobradas(n, 2)                                   // R$ 0,64
    await job(request)
    expect(await sino(admin, 'whatsapp.gasto')).toEqual([])
    await cobradas(n, 1)                                   // R$ 0,97
    await job(request); await job(request)
    expect((await sino(admin, 'whatsapp.gasto')).map(a => a.title)).toEqual([expect.stringContaining('80%')])
    // O mesmo valor, salvo de novo, não repete o aviso.
    expect(await acao(p, 'definirLimiteDeGasto', ['1,00'])).toContain('"ok":true')
    await job(request)
    expect(await sino(admin, 'whatsapp.gasto')).toHaveLength(1)
    await cobradas(n, 1)                                   // R$ 1,29
    await job(request); await job(request)
    expect((await sino(admin, 'whatsapp.gasto'))[1]!.title).toContain('passou do limite')
    // Outro valor recomeça, e pular as duas faixas dá um aviso só.
    expect(await acao(p, 'definirLimiteDeGasto', ['0,50'])).toContain('"ok":true')
    await job(request); await job(request)
    expect(await sino(admin, 'whatsapp.gasto')).toHaveLength(3)
    // Virou o mês: a marca do mês passado não vale para este.
    await db().from('whatsapp_gasto_limites').update({ mes: '2026-01-01', faixa: 100 }).eq('tenant_id', rede.tenantId)
    await job(request)
    expect(await sino(admin, 'whatsapp.gasto')).toHaveLength(4)
    for (const ruim of ['0', '-5', 'abc']) expect(await acao(p, 'definirLimiteDeGasto', [ruim]), ruim).toContain('"ok":false')
    expect(await limiteDe()).toMatchObject({ limite_centavos: 50 })
    expect(await acao(p, 'definirLimiteDeGasto', [''])).toContain('"ok":true')
    expect(await limiteDe()).toBeNull()
  })
  await como(browser, gestor, async p => {
    expect(await acao(p, 'definirLimiteDeGasto', ['10,00'])).toContain('Esta configuração é só da Admin da rede.')
  })
  expect(await limiteDe()).toBeNull()
})

test('a tela: a situação do número, o motivo com o link, o gasto e o limite', async ({ browser, request }) => {
  const n = await numero()
  const mesPassado = new Date(); mesPassado.setDate(0); mesPassado.setHours(12)
  await cobradas(n, 10); await cobradas(n, 2, new Date(), 'utility'); await cobradas(n, 100, mesPassado)
  await job(request)
  await como(browser, admin, async p => {
    await p.goto(ABA)
    const linha = p.locator(`[data-numero="${n.id}"]`), quadro = p.locator('[data-gasto-do-whatsapp]')
    await expect(linha.locator('[data-situacao]')).toHaveText('Tudo certo')
    await expect(linha.locator('[data-saude="qualidade"]')).toContainText('Alta')
    await expect(linha.locator('[data-saude="limite"]')).toContainText('de 2.000 pessoas')
    await expect(linha.locator('[data-saude="pagamento"]')).toContainText('Cadastrado')
    await expect(linha).toContainText('Conferido')
    await expect(quadro).toContainText('R$ 3,29')            // 10 × 0,3217 + 2 × 0,035
    await expect(quadro).toContainText('R$ 32,17')           // o mês passado inteiro
    await expect(quadro).toContainText(/10.*marketing/)
    await quadro.getByLabel('Avisar quando passar de').fill('200,00')
    await quadro.getByRole('button', { name: 'Salvar' }).click()
    await expect.poll(limiteDe).toMatchObject({ limite_centavos: 20_000 })
    // Sem pagamento: o motivo, com o caminho para resolver.
    await db().from('messages').delete().eq('tenant_id', rede.tenantId)
    meta(n, { pagamento: false })
    await linha.getByRole('button', { name: 'Conferir agora' }).click()
    await expect(linha.locator('[data-situacao]')).toHaveText('Não está enviando')
    const motivo = linha.locator('[data-motivo="sem_pagamento"]')
    await expect(motivo).toContainText('24 horas')
    await expect(motivo.getByRole('link')).toHaveAttribute('href', new RegExp(`waba_id=${n.waba}`))
    await expect(linha.locator('[data-saude="pagamento"]')).toContainText('Não cadastrado')
    await p.setViewportSize({ width: 375, height: 800 })
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
  await como(browser, gestor, async p => {
    await p.goto(ABA)
    // A aba é só da Admin da rede (o Heitor, 18/11): nem o gasto aparece.
    await expect(p.getByText('Esta configuração é só da Admin da rede.')).toBeVisible()
    await expect(p.locator('[data-gasto-do-whatsapp]')).toHaveCount(0)
  })
})

test('número que nunca foi lido aparece como não conferido', async ({ browser }) => {
  const n = await numero()
  await como(browser, admin, async p => {
    await p.goto(ABA)
    await expect(p.locator(`[data-numero="${n.id}"] [data-situacao]`)).toHaveText('Não conferido')
    await expect(p.locator(`[data-numero="${n.id}"] [data-saude="limite"]`)).toContainText('Não conferido')
  })
})

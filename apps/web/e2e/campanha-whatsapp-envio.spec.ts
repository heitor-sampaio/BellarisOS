import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { subirUazapiFalsa, type UazapiFalsa } from './apoio/uazapi-falsa'
import { subirGraphFalsa, type GraphFalsa } from './apoio/graph-falsa'

/**
 * O envio da campanha por WhatsApp (o Heitor, 23/12: "vamos desenvolver campanha
 * de disparos no whatsapp, api oficial e nossa"), do clique ao fim, contra o
 * WhatsApp Web e a Meta falsos.
 */
test.describe.configure({ timeout: 120_000 })
const marca = Date.now().toString(36)
const db = () => banco()
const CAMPANHAS = 'actions/notification-campaigns.ts', ENVIO = 'actions/campanha-whatsapp.ts'
const NOVA = '/admin/notificacoes/nova'
let rede: OutraRede, vizinha: OutraRede, admin: MembroDeTeste, uazapi: UazapiFalsa, graph: GraphFalsa
let seq = Date.now() % 100_000

test.beforeAll(async () => {
  test.setTimeout(240_000)
  ;[rede, vizinha, uazapi, graph] = await Promise.all([criarOutraRede(`cwe${marca}`), criarOutraRede(`cwx${marca}`), subirUazapiFalsa(), subirGraphFalsa()])
  admin = await criarMembro(`cwe${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
})
test.afterAll(async () => { await admin?.limpar(); await rede?.limpar(); await vizinha?.limpar(); await uazapi?.fechar(); await graph?.fechar() })
test.beforeEach(() => { uazapi.recusa = null; graph.falharMensagens(null) })

async function numero(provider: 'uazapi' | 'official' = 'uazapi', tenant = rede.tenantId) {
  const token = `tok-${randomUUID().slice(0, 8)}`, fone = `9${Date.now()}${Math.floor(Math.random() * 1000)}`
  const { data, error } = await db().from('whatsapp_numbers').insert({
    tenant_id: tenant, provider, label: `${PREFIXO} ${token}`, is_active: true, is_default: false,
    ...(provider === 'official' ? { phone_number_id: fone, waba_id: `W${fone}` } : {}),
    config: provider === 'uazapi' ? { token, baseUrl: uazapi.url } : { accessToken: token, phoneNumberId: fone, wabaId: `W${fone}`, graphBase: graph.url },
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, token, fone, waba: `W${fone}` }
}
type Numero = Awaited<ReturnType<typeof numero>>
async function template(waba: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('message_templates').insert({ tenant_id: rede.tenantId, waba_id: waba, name: `t_${randomUUID().slice(0, 8)}`,
    language: 'pt_BR', body_text: 'Oi, {{nome}}! Volte.', status: 'APPROVED', ...extra }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const config = (n: Numero, extra: Record<string, unknown> = {}) => ({ numeroId: n.id,
  mensagem: { tipo: 'texto', texto: 'Oi, {{first_name}}!', imagem: null, foraDaJanela: null },
  intervaloMin: 1, intervaloMax: 1, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu', ...extra })

/** Um público com `quantas` clientes só dele, e a campanha em rascunho. */
async function campanha(quantas: number, whatsapp: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const tag = `T${randomUUID().slice(0, 8)}`
  const clientes: { id: string; fone: string }[] = []
  if (quantas) {
    const linhas = Array.from({ length: quantas }, (_, i) => { seq += 1; return { tenant_id: rede.tenantId, branch_id: rede.branchId, name: `Ana${i} ${PREFIXO}`,
      phone: `48993${String(seq).padStart(6, '0')}`, tags: [tag], created_at: new Date(Date.now() + i * 1000).toISOString() } })
    const { data, error } = await db().from('clients').insert(linhas).select('id, phone')
    expect(error).toBeNull()
    clientes.push(...(data as { id: string; phone: string }[]).map(c => ({ id: c.id, fone: c.phone })))
  }
  const { data: pub } = await db().from('publicos').insert({ tenant_id: rede.tenantId, nome: `${PREFIXO} ${tag}`, juncao: 'e',
    regras: [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [tag] }] }).select('id').single<{ id: string }>()
  const { data, error } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} ${tag}`, status: 'DRAFT', type: 'IMMEDIATE',
    title: 'Oi', body: 'Corpo', notification_type: 'promotion', publico_id: pub!.id, channels: ['whatsapp'], whatsapp, ...extra }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, clientes }
}
async function como<T>(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
/** Só o que a action devolveu: a página refeita vem na mesma resposta. */
const acao = (browser: Browser, arquivo: string, nome: string, args: unknown[], m = admin) =>
  como(browser, m, async p => (await chamarAcao(p, arquivo, nome, arquivo === ENVIO ? `/admin/notificacoes/${ultima}` : NOVA, args)).texto.match(/^1:.*$/m)?.[0] ?? 'sem resposta')
let ultima = ''
const ativar = async (browser: Browser, id: string) => { ultima = id; const t = await acao(browser, CAMPANHAS, 'activateCampaign', [id]); expect(t).not.toContain('"error"') }
const cron = (r: APIRequestContext, rota = 'automacoes') => r.get(`/api/cron/${rota}`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
const rodada = async (c: string) => (await db().from('campanha_rodadas').select('*').eq('campanha_id', c).maybeSingle()).data as
  { id: string; situacao: string; motivo: string | null; espera_ate: string | null; espera_motivo: string | null; pausada_por_sistema: boolean } | null
const situacoes = async (c: string) => ((await db().from('campanha_destinatarios').select('situacao, motivo, campanha_rodadas!inner(campanha_id)').eq('campanha_rodadas.campanha_id', c).order('ordem')).data ?? [])
  .map(l => l.motivo && l.situacao === 'PULADA' ? `PULADA:${l.motivo}` : l.situacao as string)
const espera = (c: string, situacao: string) => expect.poll(async () => (await rodada(c))?.situacao, { timeout: 30_000 }).toBe(situacao)
const doToken = (n: Numero) => uazapi.chamadas.filter(x => x.token === n.token && x.caminho.startsWith('/send/'))
const naMeta = (n: Numero) => graph.chamadas.filter(x => x.token === n.token && x.caminho.endsWith('/messages'))
const status = async (c: string) => (await db().from('notification_campaigns').select('status').eq('id', c).single()).data!.status

test('WhatsApp Web: uma por cliente, no ritmo, com o nome, e a campanha termina', async ({ browser }) => {
  const n = await numero(), c = await campanha(3, config(n, { intervaloMin: 2, intervaloMax: 2 }))
  await ativar(browser, c.id)
  await espera(c.id, 'CONCLUIDA')
  const saiu = doToken(n)
  expect(saiu.map(x => x.corpo.number).sort()).toEqual(c.clientes.map(x => `55${x.fone}`).sort())
  expect(saiu.map(x => x.corpo.text).sort()).toEqual(['Oi, Ana0!', 'Oi, Ana1!', 'Oi, Ana2!'])
  expect(saiu[1]!.em - saiu[0]!.em).toBeGreaterThanOrEqual(1900)
  expect(saiu[2]!.em - saiu[1]!.em).toBeGreaterThanOrEqual(1900)
  expect(await status(c.id)).toBe('COMPLETED')
  const { data: conv } = await db().from('conversations').select('last_message, last_message_direction, awaiting_since').eq('client_id', c.clientes[0]!.id).single()
  expect(conv).toEqual({ last_message: 'Oi, Ana0!', last_message_direction: 'outbound', awaiting_since: null })
  const { data: msg } = await db().from('messages').select('sent_by_name, de_campanha, conversations!inner(client_id)').eq('conversations.client_id', c.clientes[0]!.id).single()
  expect(msg!.sent_by_name).toContain('Campanha · ')
  expect((await db().from('leads').select('id').eq('tenant_id', rede.tenantId)).data).toEqual([])
})

test('dois cliques e três passagens do cron juntas não repetem ninguém', async ({ browser, request }) => {
  const n = await numero(), c = await campanha(5, config(n))
  await Promise.all([acao(browser, CAMPANHAS, 'activateCampaign', [c.id]), acao(browser, CAMPANHAS, 'activateCampaign', [c.id]), cron(request), cron(request), cron(request)])
  await cron(request)
  await espera(c.id, 'CONCLUIDA')
  expect(doToken(n)).toHaveLength(5)
  expect(new Set(doToken(n).map(x => x.corpo.number)).size).toBe(5)
})

test('pausar, trocar de número e continuar manda só a quem falta', async ({ browser }) => {
  const n = await numero(), m = await numero(), c = await campanha(4, config(n, { intervaloMin: 5, intervaloMax: 5 }))
  await ativar(browser, c.id)
  await expect.poll(() => doToken(n).length).toBe(1)
  const r = await rodada(c.id)
  expect(await acao(browser, ENVIO, 'pausarEnvio', [r!.id])).not.toContain('"error"')
  await espera(c.id, 'PAUSADA')
  // Com o envio aberto, a campanha não se edita, não se arquiva e não dispara de novo.
  expect(await acao(browser, CAMPANHAS, 'updateCampaign', [c.id, { name: 'Outro' }])).toContain('"error"')
  expect(await acao(browser, CAMPANHAS, 'archiveCampaign', [c.id])).toContain('Cancele o envio')
  expect(await acao(browser, CAMPANHAS, 'activateCampaign', [c.id])).toContain('"error"')
  await new Promise(res => setTimeout(res, 5500))
  expect(doToken(n)).toHaveLength(1)
  // Quem saiu no meio não recebe.
  const { data: d } = await db().from('campanha_destinatarios').select('telefone').eq('rodada_id', r!.id).order('ordem', { ascending: false }).limit(1).single<{ telefone: string }>()
  const ultimaDaFila = d!.telefone.slice(2)
  await db().from('campanha_preferencias').insert({ tenant_id: rede.tenantId, telefone_chave: `55${ultimaDaFila.slice(0, 2)}${ultimaDaFila.slice(3)}`, situacao: 'SAIU', origem: 'resposta' })
  expect(await acao(browser, ENVIO, 'continuarEnvio', [r!.id, config(m)])).not.toContain('"error"')
  await espera(c.id, 'CONCLUIDA')
  expect(doToken(n)).toHaveLength(1)
  expect(doToken(m)).toHaveLength(2)
  expect(await situacoes(c.id)).toEqual(['ENVIADA', 'ENVIADA', 'ENVIADA', 'PULADA:saiu'])
})

test('cancelar é definitivo', async ({ browser, request }) => {
  const n = await numero(), c = await campanha(3, config(n, { intervaloMin: 5, intervaloMax: 5 }))
  await ativar(browser, c.id)
  await expect.poll(() => doToken(n).length).toBe(1)
  const r = await rodada(c.id)
  expect(await acao(browser, ENVIO, 'cancelarEnvio', [r!.id])).not.toContain('"error"')
  expect(await acao(browser, ENVIO, 'continuarEnvio', [r!.id])).toContain('"error"')
  expect(await acao(browser, CAMPANHAS, 'activateCampaign', [c.id])).toContain('"error"')
  await cron(request); await cron(request, 'notification-campaigns')
  await new Promise(res => setTimeout(res, 5500))
  expect(doToken(n)).toHaveLength(1)
  expect(await situacoes(c.id)).toEqual(['ENVIADA', 'CANCELADA', 'CANCELADA'])
  expect(await status(c.id)).toBe('COMPLETED')
})

test('os dois canais: o aviso no celular na hora, e o WhatsApp na fila', async ({ browser }) => {
  const n = await numero(), c = await campanha(2, config(n), { channels: ['in_app', 'whatsapp'] })
  await ativar(browser, c.id)
  await espera(c.id, 'CONCLUIDA')
  expect((await db().from('campaign_dispatches').select('client_id').eq('campaign_id', c.id)).data).toHaveLength(2)
  expect(doToken(n)).toHaveLength(2)
  // Só WhatsApp não gera aviso no celular, e o público vazio termina sem envio.
  const so = await campanha(1, config(n)), vazia = await campanha(0, config(n))
  await ativar(browser, so.id); await ativar(browser, vazia.id)
  await espera(so.id, 'CONCLUIDA')
  expect((await db().from('campaign_dispatches').select('client_id').eq('campaign_id', so.id)).data).toEqual([])
  await expect.poll(() => status(vazia.id)).toBe('COMPLETED')
})

test('cinco falhas seguidas pausam, avisam a Admin da rede e devolvem as cinco', async ({ browser }) => {
  const n = await numero(), c = await campanha(7, config(n))
  uazapi.recusa = { status: 500, error: 'algo quebrou' }
  await ativar(browser, c.id)
  await espera(c.id, 'PAUSADA')
  expect((await rodada(c.id))!.pausada_por_sistema).toBe(true)
  expect(doToken(n)).toHaveLength(5)
  expect((await situacoes(c.id)).every(s => s === 'FILA')).toBe(true)
  await expect.poll(async () => (await db().from('user_notifications').select('body').eq('user_id', admin.userId).eq('type', 'campanha.pausada')).data?.length).toBeGreaterThan(0)
  uazapi.recusa = null
  expect(await acao(browser, ENVIO, 'continuarEnvio', [(await rodada(c.id))!.id])).not.toContain('"error"')
  await espera(c.id, 'CONCLUIDA')
  expect(new Set(doToken(n).slice(5).map(x => x.corpo.number)).size).toBe(7)
})

test('sem WhatsApp é falha da cliente: não pausa, e só volta se o telefone mudou', async ({ browser }) => {
  const n = await numero(), c = await campanha(6, config(n))
  uazapi.recusa = { status: 500, error: 'the number is not on WhatsApp' }
  await ativar(browser, c.id)
  await espera(c.id, 'CONCLUIDA')
  expect(await situacoes(c.id)).toEqual(Array(6).fill('FALHOU'))
  uazapi.recusa = null
  const r = (await rodada(c.id))!
  expect(await acao(browser, ENVIO, 'reenviarFalhas', [r.id])).toContain('"error"')
  await db().from('clients').update({ phone: '48992123456' }).eq('id', c.clientes[2]!.id)
  expect(await acao(browser, ENVIO, 'reenviarFalhas', [r.id])).not.toContain('"error"')
  await espera(c.id, 'CONCLUIDA')
  expect(doToken(n).slice(6).map(x => x.corpo.number)).toEqual(['5548992123456'])
})

test('o WhatsApp Web que não pode abrir conversas novas pausa antes de enviar', async ({ browser }) => {
  const n = await numero(), c = await campanha(2, config(n))
  uazapi.limites.set(n.token, { can_send_new_messages: false })
  await ativar(browser, c.id)
  await espera(c.id, 'PAUSADA')
  expect(doToken(n)).toHaveLength(0)
})

test('na oficial: sem pagamento pausa e devolve; excesso espera; quem parou o marketing sai', async ({ browser, request }) => {
  const n = await numero('official'), t = await template(n.waba)
  const msg = { mensagem: { tipo: 'modelo', modelo: { templateId: t, valores: { nome: '{{first_name}}' }, imagem: null } } }
  const c = await campanha(3, config(n, msg))
  graph.falharMensagens({ code: 131042, message: 'x' })
  await ativar(browser, c.id)
  await espera(c.id, 'PAUSADA')
  expect((await rodada(c.id))!.motivo).toContain('pagamento')
  expect(await situacoes(c.id)).toEqual(['FILA', 'FILA', 'FILA'])

  graph.falharMensagens({ code: 130429, message: 'x' })
  await acao(browser, ENVIO, 'continuarEnvio', [(await rodada(c.id))!.id])
  await expect.poll(async () => (await rodada(c.id))!.espera_ate, { timeout: 15_000 }).toBeTruthy()
  const r = (await rodada(c.id))!
  expect(r.situacao).toBe('ENVIANDO')
  expect(new Date(r.espera_ate!).getTime() - Date.now()).toBeGreaterThan(4 * 60_000)
  const antes = naMeta(n).length
  await cron(request)
  await new Promise(res => setTimeout(res, 1500))
  expect(naMeta(n)).toHaveLength(antes)

  graph.falharMensagens({ code: 131050, message: 'x' })
  await db().from('campanha_rodadas').update({ espera_ate: new Date(Date.now() - 1000).toISOString() }).eq('id', r.id)
  await cron(request)
  await expect.poll(async () => (await situacoes(c.id))[0], { timeout: 15_000 }).toBe('PULADA:saiu')
  graph.falharMensagens(null)
  await espera(c.id, 'CONCLUIDA')
  expect(naMeta(n).at(-1)!.corpo.type).toBe('template')
})

test('na oficial, texto livre só com a janela aberta; fora dela, nada ou o template', async ({ browser }) => {
  const n = await numero('official'), t = await template(n.waba)
  const c = await campanha(2, config(n))
  const comTemplate = await campanha(1, config(n, { mensagem: { tipo: 'texto', texto: 'Livre', imagem: null, foraDaJanela: { templateId: t, valores: { nome: '{{first_name}}' }, imagem: null } } }))
  const f = `55${c.clientes[0]!.fone}`
  expect((await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', status: 'open', client_id: c.clientes[0]!.id, contact_phone: f,
    contact_external_id: f, contact_aliases: [f], whatsapp_number_id: n.id, last_inbound_at: new Date().toISOString() })).error).toBeNull()
  await ativar(browser, c.id); await espera(c.id, 'CONCLUIDA')
  // Por cliente: a ordem da lista é a do id, sorteado.
  const daCliente = async (i: number) => (await db().from('campanha_destinatarios').select('situacao, motivo').eq('client_id', c.clientes[i]!.id).single()).data
  expect(await daCliente(0)).toEqual({ situacao: 'ENVIADA', motivo: null })
  expect(await daCliente(1)).toEqual({ situacao: 'PULADA', motivo: 'fora_da_janela' })
  expect(naMeta(n).map(x => x.corpo.type)).toEqual(['text'])
  expect((await db().from('conversations').select('id').eq('client_id', c.clientes[1]!.id)).data).toEqual([])
  await ativar(browser, comTemplate.id); await espera(comTemplate.id, 'CONCLUIDA')
  expect(naMeta(n).at(-1)!.corpo.type).toBe('template')
})

test('fora do horário e no máximo do dia, a campanha espera e diz até quando', async ({ browser }) => {
  const n = await numero()
  const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(new Date()))
  const longe = hora < 12 ? { horaInicio: '20:00', horaFim: '21:00' } : { horaInicio: '03:00', horaFim: '04:00' }
  const c = await campanha(1, config(n, longe))
  await ativar(browser, c.id)
  await expect.poll(async () => (await rodada(c.id))?.espera_motivo).toBe('horario')
  expect(doToken(n)).toHaveLength(0)
  const m = await numero(), d = await campanha(3, config(m, { maxPorDia: 2 }))
  await ativar(browser, d.id)
  await expect.poll(async () => (await rodada(d.id))?.espera_motivo, { timeout: 20_000 }).toBe('maximo_do_dia')
  expect(new Date((await rodada(d.id))!.espera_ate!).getTime()).toBeGreaterThan(Date.now())
  expect(doToken(m)).toHaveLength(2)
})

test('a de todo ano: cancelar o envio deste ano deixa a campanha ativa', async ({ browser, request }) => {
  const n = await numero()
  const [ano, mes, dia] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).split('-').map(Number)
  expect(ano).toBeGreaterThan(2000)
  const c = await campanha(3, config(n, { intervaloMin: 5, intervaloMax: 5 }), { status: 'ACTIVE', type: 'SCHEDULED', trigger_type: 'ANNUAL_DATE', trigger_config: { month: mes, day: dia } })
  await cron(request, 'notification-campaigns?hora=10')
  await expect.poll(() => doToken(n).length, { timeout: 15_000 }).toBe(1)
  ultima = c.id
  expect(await acao(browser, ENVIO, 'cancelarEnvio', [(await rodada(c.id))!.id])).not.toContain('"error"')
  expect(await status(c.id)).toBe('ACTIVE')
  await cron(request, 'notification-campaigns?hora=10')
  expect((await rodada(c.id))!.situacao).toBe('CANCELADA')
})

test('a agendada sai pelo cron e termina', async ({ request }) => {
  const n = await numero(), c = await campanha(2, config(n), { status: 'ACTIVE', type: 'SCHEDULED', scheduled_at: new Date(Date.now() - 60_000).toISOString() })
  await cron(request, 'notification-campaigns')
  await espera(c.id, 'CONCLUIDA')
  expect(await status(c.id)).toBe('COMPLETED')
  expect(doToken(n)).toHaveLength(2)
})

test('com imagem sai como arquivo; a imagem, o número e o template são da própria rede', async ({ browser }) => {
  const n = await numero(), alheio = await numero('uazapi', vizinha.tenantId)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const path = `${rede.tenantId}/campanhas/${randomUUID()}.png`
  expect((await db().storage.from('inbox-media').upload(path, png, { contentType: 'image/png' })).error).toBeNull()
  const comImagem = (p: string) => ({ mensagem: { tipo: 'texto', texto: 'Oi, {{first_name}}!', imagem: p, foraDaJanela: null } })
  const c = await campanha(1, config(n, comImagem(path)))
  await ativar(browser, c.id); await espera(c.id, 'CONCLUIDA')
  expect(doToken(n)[0]).toMatchObject({ caminho: '/send/media', corpo: { type: 'image', text: 'Oi, Ana0!' } })
  const criar = (w: unknown) => acao(browser, CAMPANHAS, 'createCampaign', [{ name: `${PREFIXO} R`, type: 'IMMEDIATE', title: '', body: '', notification_type: 'promotion', channels: ['whatsapp'], whatsapp: w }])
  expect(await criar(config(n, comImagem(`${vizinha.tenantId}/campanhas/x.png`)))).toContain('"error"')
  expect(await criar(config(n, comImagem(`${rede.tenantId}/campanhas/../../${vizinha.tenantId}/x.png`)))).toContain('"error"')
  expect(await criar(config(alheio))).toContain('"error"')
  expect(await criar(config(n, { mensagem: { tipo: 'modelo', modelo: { templateId: randomUUID(), valores: {}, imagem: null } } }))).toContain('"error"')
  expect(await criar(config(n))).not.toContain('"error"')
})

test('só a Admin da rede controla o envio, e só o da própria rede', async ({ browser }) => {
  const n = await numero(), c = await campanha(3, config(n, { intervaloMin: 5, intervaloMax: 5 }))
  const [ver, gerenciar, deFora] = await Promise.all([
    criarMembro(`cwv1${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'VIEW' }] }),
    criarMembro(`cwg1${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'MANAGE' }] }),
    criarMembro(`cwf1${marca}`, { tenant: vizinha.tenantId, donoDaRede: true, permissoes: [] }),
  ])
  try {
    await ativar(browser, c.id)
    await expect.poll(() => doToken(n).length).toBe(1)
    const r = (await rodada(c.id))!
    for (const m of [ver, gerenciar]) for (const f of ['pausarEnvio', 'cancelarEnvio', 'continuarEnvio', 'reenviarFalhas']) await acao(browser, ENVIO, f, [r.id], m)
    // A de outra rede não abre a página: chama pela tela de nova campanha dela.
    await como(browser, deFora, async p => { await chamarAcao(p, ENVIO, 'cancelarEnvio', `/admin/notificacoes/${c.id}`, [r.id]).catch(() => null) })
    expect((await rodada(c.id))!.situacao).toBe('ENVIANDO')
    await acao(browser, ENVIO, 'cancelarEnvio', [r.id])
    expect((await rodada(c.id))!.situacao).toBe('CANCELADA')
  } finally { await Promise.all([ver.limpar(), gerenciar.limpar(), deFora.limpar()]) }
})

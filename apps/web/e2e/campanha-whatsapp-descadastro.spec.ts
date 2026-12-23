import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { createHmac, randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { clienteComSessao, criarMembro, type ClienteDeTeste, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { subirUazapiFalsa, type UazapiFalsa } from './apoio/uazapi-falsa'

/**
 * Quem aceitou, quem saiu e a falha que chega depois (o Heitor, 23/12:
 * "Descadastro e resultado ok"; o consentimento é proposta aprovada por ele).
 */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36), SEGREDO = `s-${marca}`
const db = () => banco()
const PREFERENCIA = 'actions/preferencia-de-campanha.ts'
let rede: OutraRede, admin: MembroDeTeste, soVe: MembroDeTeste, gerencia: MembroDeTeste, portal: ClienteDeTeste, uazapi: UazapiFalsa
let seq = Date.now() % 1_000_000

test.beforeAll(async () => {
  test.setTimeout(240_000)
  ;[rede, uazapi] = await Promise.all([criarOutraRede(`cwd${marca}`), subirUazapiFalsa()])
  const { data: unidade } = await db().from('branches').select('id, slug').eq('id', rede.branchId).single<{ id: string; slug: string }>()
  admin = await criarMembro(`cwd${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  soVe = await criarMembro(`cwv${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'clients', nivel: 'VIEW' }] })
  gerencia = await criarMembro(`cwg${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'clients', nivel: 'MANAGE' }] })
  portal = await clienteComSessao(`cwp${marca}`, unidade!, { tenant: rede.tenantId })
})
test.afterAll(async () => { for (const x of [portal, gerencia, soVe, admin, rede]) await x?.limpar(); await uazapi?.fechar() })

async function numero(provider: 'uazapi' | 'official' = 'uazapi') {
  const token = `tok-${randomUUID().slice(0, 8)}`, fone = `8${Date.now()}${Math.floor(Math.random() * 1000)}`
  const { data, error } = await db().from('whatsapp_numbers').insert({ tenant_id: rede.tenantId, provider, label: `${PREFIXO} ${token}`, is_active: true, is_default: false,
    ...(provider === 'official' ? { phone_number_id: fone, waba_id: `W${fone}` } : {}),
    config: provider === 'uazapi' ? { token, baseUrl: uazapi.url } : { accessToken: token, phoneNumberId: fone, wabaId: `W${fone}`, appSecret: SEGREDO, graphBase: 'http://127.0.0.1:9' } })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, token, fone, provider }
}
type Numero = Awaited<ReturnType<typeof numero>>
const novoFone = () => { seq += 1; return `48995${String(seq % 1_000_000).padStart(6, '0')}` }
async function cliente(fone = novoFone(), extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `Ana ${PREFIXO}`, phone: fone, ...extra }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, fone }
}
/** A cliente com a conversa naquele número e a campanha já entregue nela (`quantas` na fila junto). */
async function recebeu(n: Numero, clientes: { id: string; fone: string }[], situacao = 'ENVIADA', rodada = 'PAUSADA') {
  const { data: camp } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} ${randomUUID().slice(0, 6)}`, status: 'ACTIVE', type: 'IMMEDIATE',
    title: 'Oi', body: 'Corpo', notification_type: 'promotion', channels: ['whatsapp'] }).select('id').single<{ id: string }>()
  const { data: r, error } = await db().from('campanha_rodadas').insert({ tenant_id: rede.tenantId, campanha_id: camp!.id, numero_id: n.id, dia: '2026-12-23', situacao: rodada,
    config: { numeroId: n.id, mensagem: { tipo: 'texto', texto: 'Oi', imagem: null, foraDaJanela: null }, intervaloMin: 1, intervaloMax: 1, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu' } }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const saida: { destinatario: string; conversa: string; externo: string }[] = []
  for (const [i, c] of clientes.entries()) {
    const { data: conv, error: e1 } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', whatsapp_number_id: n.id, client_id: c.id,
      contact_phone: `55${c.fone}`, contact_name: 'Ana', contact_aliases: [`55${c.fone}`], status: 'open' }).select('id').single<{ id: string }>()
    expect(e1).toBeNull()
    const { data: d, error: e2 } = await db().from('campanha_destinatarios').insert({ tenant_id: rede.tenantId, rodada_id: r!.id, client_id: c.id, ordem: i + 1, telefone: `55${c.fone}`,
      telefone_chave: `55${c.fone.slice(0, 2)}${c.fone.slice(-8)}`, situacao, conversa_id: conv!.id, enviada_em: situacao === 'ENVIADA' ? new Date().toISOString() : null }).select('id').single<{ id: string }>()
    expect(e2).toBeNull()
    const externo = `CAMP${randomUUID().slice(0, 12)}`
    expect((await db().from('messages').insert({ tenant_id: rede.tenantId, conversation_id: conv!.id, direction: 'outbound', content: 'Oi', channel: 'whatsapp', status: 'sent', provider: n.provider,
      external_id: externo, whatsapp_number_id: n.id, de_campanha: true, campanha_destinatario_id: d!.id })).error).toBeNull()
    saida.push({ destinatario: d!.id, conversa: conv!.id, externo })
  }
  return { campanha: camp!.id, rodada: r!.id, envios: saida }
}
async function escreve(request: APIRequestContext, n: Numero, fone: string, texto: string, id = `IN${randomUUID().slice(0, 12)}`) {
  const r = await request.post('/api/webhooks/uazapi', { data: { token: n.token, data: { chat: { name: 'Ana', phone: `55${fone}` },
    message: { sender_pn: `55${fone}`, chatid: `55${fone}@s.whatsapp.net`, text: texto, messageTimestamp: Math.floor(Date.now() / 1000), id, fromMe: false } } } })
  expect(r.status()).toBe(200)
}
async function daMeta(request: APIRequestContext, n: Numero, field: string, value: Record<string, unknown>) {
  const corpo = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'W', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { phone_number_id: n.fone }, ...value } }] }] })
  const r = await request.post('/api/webhooks/whatsapp', { data: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', SEGREDO).update(corpo).digest('hex')}` } })
  expect(r.status(), await r.text()).toBe(200)
}
const falha = (request: APIRequestContext, n: Numero, externo: string, code: number) =>
  daMeta(request, n, 'messages', { statuses: [{ id: externo, status: 'failed', timestamp: '1', recipient_id: 'x', errors: [{ code, title: 'erro' }] }] })
const pref = async (fone: string) => (await db().from('campanha_preferencias').select('situacao, origem, por_nome').eq('tenant_id', rede.tenantId)
  .eq('telefone_chave', `55${fone.slice(0, 2)}${fone.slice(-8)}`).maybeSingle()).data as { situacao: string; origem: string; por_nome: string | null } | null
const conversa = async (id: string) => (await db().from('conversations').select('awaiting_since, last_message, status').eq('id', id).single()).data!
const linha = async (id: string) => (await db().from('campanha_destinatarios').select('situacao, motivo, erro_codigo, respondida_em').eq('id', id).single()).data!
const respostas = (n: Numero) => uazapi.chamadas.filter(c => c.token === n.token && c.caminho === '/send/text').map(c => c.corpo.text)
const motivo = async (n: Numero, id: string, quem = 'nao_saiu') =>
  ((await db().rpc('campanha_classificar', { p_tenant: rede.tenantId, p_numero: n.id, p_clientes: [id], p_quem: quem })).data as { motivo: string | null }[])[0]!.motivo
async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test('PARAR tira o celular das campanhas, uma confirmação só, sem pôr em aguardando nem disparar evento', async ({ request }) => {
  const n = await numero(), c = await cliente()
  const { envios: [e] } = await recebeu(n, [c])
  const id = `IN${randomUUID().slice(0, 12)}`
  await escreve(request, n, c.fone, 'PARAR!', id)
  await escreve(request, n, c.fone, 'PARAR!', id) // a entrega repetida
  await escreve(request, n, c.fone, 'parar')      // e quem insiste
  expect(await pref(c.fone)).toMatchObject({ situacao: 'SAIU', origem: 'resposta' })
  expect(respostas(n)).toEqual(['Pronto, você não recebe mais as nossas campanhas por aqui.'])
  expect((await conversa(e!.conversa)).awaiting_since).toBeNull()
  const { data: eventos } = await db().from('domain_events').select('nome').eq('tenant_id', rede.tenantId).eq('nome', 'conversa.mensagem_recebida')
  expect(eventos).toEqual([])
  expect((await linha(e!.destinatario)).respondida_em).not.toBeNull()

  // Vale para a outra ficha do mesmo celular, a que vier depois inclusive; trocar o telefone troca a situação.
  const depois = await cliente(c.fone)
  expect(await motivo(n, depois.id)).toBe('saiu')
  await db().from('clients').update({ phone: novoFone() }).eq('id', depois.id)
  expect(await motivo(n, depois.id)).toBeNull()

  await escreve(request, n, c.fone, 'Quero receber')
  expect(await pref(c.fone)).toMatchObject({ situacao: 'ACEITOU', origem: 'resposta' })
  expect(respostas(n)).toHaveLength(2)
  expect(respostas(n)[1]).toBe('Pronto, você volta a receber as nossas campanhas por aqui.')
})

test('quem nunca recebeu campanha escreve "parar" e é mensagem comum; a resposta comum marca a respondida', async ({ request }) => {
  const n = await numero(), c = await cliente(), d = await cliente()
  await escreve(request, n, c.fone, 'parar')
  expect(await pref(c.fone)).toBeNull()
  expect(respostas(n)).toEqual([])
  const { envios: [e] } = await recebeu(n, [d])
  await escreve(request, n, d.fone, 'quero parar o tratamento')
  expect(await pref(d.fone)).toBeNull()
  expect((await linha(e!.destinatario)).respondida_em).not.toBeNull()
  expect((await conversa(e!.conversa)).awaiting_since).not.toBeNull()
})

test('quem já aguardava resposta segue aguardando depois do PARAR', async ({ request }) => {
  const n = await numero(), c = await cliente()
  const { envios: [e] } = await recebeu(n, [c])
  await escreve(request, n, c.fone, 'Tem horário amanhã?')
  const antes = (await conversa(e!.conversa)).awaiting_since
  expect(antes).not.toBeNull()
  await escreve(request, n, c.fone, 'sair')
  expect((await conversa(e!.conversa)).awaiting_since).toBe(antes)
})

test('parar e retomar pelo próprio WhatsApp: a retomada desfaz só o que veio de lá', async ({ request }) => {
  const n = await numero('official'), c = await cliente(), d = await cliente()
  const avisa = (fone: string, value: string) => daMeta(request, n, 'user_preferences', { user_preferences: [{ wa_id: `55${fone}`, category: 'marketing_messages', value, timestamp: 1 }] })
  await avisa(c.fone, 'stop')
  expect(await pref(c.fone)).toMatchObject({ situacao: 'SAIU', origem: 'meta' })
  await avisa(c.fone, 'resume')
  expect(await pref(c.fone)).toBeNull()
  await db().from('campanha_preferencias').insert({ tenant_id: rede.tenantId, telefone_chave: `55${d.fone.slice(0, 2)}${d.fone.slice(-8)}`, situacao: 'SAIU', origem: 'ficha' })
  await avisa(d.fone, 'resume')
  expect(await pref(d.fone)).toMatchObject({ situacao: 'SAIU', origem: 'ficha' })
})

test('a falha que chega depois: a da cliente sai das enviadas; a da conta pausa e devolve; na cancelada, só a linha', async ({ request }) => {
  const n = await numero('official'), cs = [await cliente(), await cliente(), await cliente()]
  const viva = await recebeu(n, cs, 'ENVIADA', 'ENVIANDO')
  await falha(request, n, viva.envios[0]!.externo, 131026)
  expect(await linha(viva.envios[0]!.destinatario)).toMatchObject({ situacao: 'FALHOU', erro_codigo: 131026 })
  await falha(request, n, viva.envios[1]!.externo, 131050)
  expect(await linha(viva.envios[1]!.destinatario)).toMatchObject({ situacao: 'PULADA', motivo: 'saiu' })
  expect(await pref(cs[1]!.fone)).toMatchObject({ situacao: 'SAIU', origem: 'meta' })
  await falha(request, n, viva.envios[2]!.externo, 131042)
  expect((await linha(viva.envios[2]!.destinatario)).situacao).toBe('FILA')
  const situacao = async (id: string) => (await db().from('campanha_rodadas').select('situacao, pausada_por_sistema').eq('id', id).single()).data
  expect(await situacao(viva.rodada)).toEqual({ situacao: 'PAUSADA', pausada_por_sistema: true })

  const m = await numero('official'), cancelada = await recebeu(m, [await cliente()], 'ENVIADA', 'CANCELADA')
  await falha(request, m, cancelada.envios[0]!.externo, 131042)
  expect((await linha(cancelada.envios[0]!.destinatario)).situacao).toBe('FALHOU')
  expect((await situacao(cancelada.rodada))!.situacao).toBe('CANCELADA')
})

test('na ficha: quem tem Clientes em Gerenciar muda, quem só vê não, e a Auditoria diz', async ({ browser }) => {
  const c = await cliente(), rota = `/admin/clients/${c.id}?aba=dados`
  const negada = await como(browser, soVe.estado, async p => (await chamarAcao(p, PREFERENCIA, 'definirPreferencia', rota, [c.id, 'SAIU'])).texto.match(/^1:.*$/m)?.[0] ?? '')
  expect(negada).toContain('"error"')
  expect(await pref(c.fone)).toBeNull()
  await como(browser, gerencia.estado, async p => {
    await p.goto(rota)
    const bloco = p.locator('[data-campanhas-por-whatsapp]')
    await expect(bloco).toContainText('Campanhas por WhatsApp')
    await bloco.getByRole('button', { name: 'Não recebe' }).click()
    await expect(bloco.getByRole('button', { name: 'Não recebe' })).toHaveAttribute('aria-pressed', 'true')
    await expect(bloco).toContainText('pela ficha')
  })
  expect(await pref(c.fone)).toMatchObject({ situacao: 'SAIU', origem: 'ficha' })
  expect((await pref(c.fone))!.por_nome).toBeTruthy()
  await como(browser, admin.estado, async p => {
    await p.goto('/admin/auditoria')
    await expect(p.getByText(/Tirou .*das campanhas por WhatsApp/).first()).toBeVisible()
  })
})

test('no portal, a cliente muda só o da própria ficha', async ({ browser }) => {
  const { data: b } = await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()
  await como(browser, portal.estado, async p => {
    await p.goto(`/${b!.slug}/cliente/perfil`)
    const bloco = p.locator('[data-campanhas-por-whatsapp]')
    await bloco.getByRole('button', { name: 'Quero receber', exact: true }).click()
    await expect(bloco.getByRole('button', { name: 'Quero receber', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })
  const { data } = await db().from('campanha_preferencias').select('situacao, origem').eq('tenant_id', rede.tenantId).eq('client_id', portal.clientId)
  expect(data).toEqual([{ situacao: 'ACEITOU', origem: 'portal' }])
})

test('a planilha com "Aceita campanhas por WhatsApp" registra, e não desfaz quem saiu', async ({ browser }) => {
  const [sim, nao, saiu] = [novoFone(), novoFone(), novoFone()]
  await db().from('campanha_preferencias').insert({ tenant_id: rede.tenantId, telefone_chave: `55${saiu.slice(0, 2)}${saiu.slice(-8)}`, situacao: 'SAIU', origem: 'resposta' })
  const nome = (x: string) => `${PREFIXO} ${x} ${marca}`
  const csv = ['Nome;Celular;Aceita campanhas por WhatsApp', `${nome('Sim')};${sim};Sim`, `${nome('Nao')};${nao};Não`, `${nome('Saiu')};${saiu};Sim`].join('\r\n')
  await como(browser, admin.estado, async p => {
    await p.goto('/admin/settings?tab=importacoes')
    await p.getByLabel('Arquivo CSV').setInputFiles({ name: `campanhas-${marca}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf-8') })
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await expect(p.getByLabel('Campo da coluna Aceita campanhas por WhatsApp')).toHaveValue('campanhas')
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: /Importar 3 linhas/ }).click()
    await expect.poll(async () => (await pref(sim))?.situacao, { timeout: 40_000 }).toBe('ACEITOU')
  })
  await expect.poll(async () => (await pref(nao))?.situacao).toBe('SAIU')
  expect(await pref(saiu)).toMatchObject({ situacao: 'SAIU', origem: 'resposta' })
})

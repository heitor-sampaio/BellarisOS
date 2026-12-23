import { test, expect, type APIRequestContext, type Browser } from '@playwright/test'
import { createHmac, randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { subirUazapiFalsa, type UazapiFalsa } from './apoio/uazapi-falsa'

/**
 * Os casos de exceção que a revisão independente da campanha por WhatsApp
 * apontou (23/12): o pedido de saída que se perdia, a mensagem em dobro, as
 * cinco falhas que não pausavam na oficial e a Auditoria cheia de andamento.
 */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36), SEGREDO = `s-${marca}`
const db = () => banco()
const CAMPANHAS = 'actions/notification-campaigns.ts', ENVIO = 'actions/campanha-whatsapp.ts'
let rede: OutraRede, admin: MembroDeTeste, uazapi: UazapiFalsa
let seq = Date.now() % 1_000_000

test.beforeAll(async () => {
  test.setTimeout(240_000)
  ;[rede, uazapi] = await Promise.all([criarOutraRede(`cwr${marca}`), subirUazapiFalsa()])
  admin = await criarMembro(`cwr${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
})
test.afterAll(async () => { for (const x of [admin, rede]) await x?.limpar(); await uazapi?.fechar() })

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
const novoFone = () => { seq += 1; return `48994${String(seq % 1_000_000).padStart(6, '0')}` }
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
      telefone_chave: `55${c.fone.slice(0, 2)}${c.fone.slice(-8)}`, situacao, conversa_id: conv!.id, enviada_em: situacao === 'ENVIADA' ? new Date().toISOString() : null,
      concluida_em: new Date(Date.now() - 60_000 + i * 1000).toISOString() }).select('id').single<{ id: string }>()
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
const linha = async (id: string) => (await db().from('campanha_destinatarios').select('situacao, motivo, erro_codigo, respondida_em').eq('id', id).single()).data!
const acao = async (browser: Browser, arquivo: string, nome: string, rota: string, args: unknown[]) => {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try { return (await chamarAcao(await ctx.newPage(), arquivo, nome, rota, args)).texto.match(/^1:.*$/m)?.[0] ?? 'sem resposta' } finally { await ctx.close() }
}
const semONono = (fone: string) => `${fone.slice(0, 2)}${fone.slice(3)}`
const situacaoDa = async (rodada: string) => (await db().from('campanha_rodadas').select('situacao').eq('id', rodada).single()).data!.situacao as string
/** Uma campanha de verdade, em rascunho, para `quantas` clientes só dela. */
async function campanha(n: Numero, quantas: number, config: Record<string, unknown> = {}) {
  const tag = `T${randomUUID().slice(0, 8)}`, cs: { id: string; fone: string }[] = []
  for (let i = 0; i < quantas; i++) cs.push(await cliente(novoFone(), { tags: [tag] }))
  const { data: pub } = await db().from('publicos').insert({ tenant_id: rede.tenantId, nome: `${PREFIXO} ${tag}`, juncao: 'e',
    regras: [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [tag] }] }).select('id').single<{ id: string }>()
  const { data, error } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} ${tag}`, status: 'DRAFT', type: 'IMMEDIATE', title: 'Oi', body: 'Corpo',
    notification_type: 'promotion', publico_id: pub!.id, channels: ['whatsapp'], whatsapp: { numeroId: n.id, mensagem: { tipo: 'texto', texto: 'Oi', imagem: null, foraDaJanela: null },
      intervaloMin: 1, intervaloMax: 1, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu', ...config } }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, clientes: cs }
}
const situacoes = async (campanhaId: string) => ((await db().from('campanha_destinatarios').select('situacao, campanha_rodadas!inner(campanha_id)').eq('campanha_rodadas.campanha_id', campanhaId).order('ordem')).data ?? []).map(l => l.situacao as string)

test('a resposta que vem sem o nono dígito cai na mesma conversa, e o PARAR vale', async ({ request }) => {
  const n = await numero(), c = await cliente()
  const { envios: [e] } = await recebeu(n, [c])
  await escreve(request, n, semONono(c.fone), 'PARAR')
  expect(await pref(c.fone)).toMatchObject({ situacao: 'SAIU', origem: 'resposta' })
  expect((await linha(e!.destinatario)).respondida_em).not.toBeNull()
  const { data } = await db().from('conversations').select('id').eq('whatsapp_number_id', n.id)
  expect(data).toEqual([{ id: e!.conversa }])
})

test('com duas conversas do mesmo celular, com e sem o nono dígito, o PARAR na outra também vale', async ({ request }) => {
  const n = await numero(), c = await cliente()
  await recebeu(n, [c])
  const sem = `55${semONono(c.fone)}`
  expect((await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', whatsapp_number_id: n.id, contact_phone: sem, contact_external_id: sem,
    contact_name: 'Ana', contact_aliases: [sem], status: 'open' })).error).toBeNull()
  await escreve(request, n, semONono(c.fone), 'PARAR')
  expect(await pref(c.fone)).toMatchObject({ situacao: 'SAIU' })
})

test('vale o PARAR de quem ficou sem confirmação, e o de uma campanha já excluída', async ({ request }) => {
  const n = await numero(), c = await cliente(), d = await cliente()
  await recebeu(n, [c], 'INCERTA')
  await escreve(request, n, c.fone, 'PARAR')
  expect(await pref(c.fone)).toMatchObject({ situacao: 'SAIU' })
  const { campanha: id } = await recebeu(n, [d], 'ENVIADA', 'CONCLUIDA')
  expect((await db().from('notification_campaigns').delete().eq('id', id)).error).toBeNull()
  await escreve(request, n, d.fone, 'PARAR')
  expect(await pref(d.fone)).toMatchObject({ situacao: 'SAIU' })
})

test('o aviso repetido da falha antiga não devolve à fila quem já recebeu o reenvio', async ({ request }) => {
  const n = await numero('official'), c = await cliente()
  const { rodada, envios: [e] } = await recebeu(n, [c], 'ENVIADA', 'ENVIANDO')
  expect((await db().from('messages').insert({ tenant_id: rede.tenantId, conversation_id: e!.conversa, direction: 'outbound', content: 'Oi', channel: 'whatsapp', status: 'sent', provider: 'official',
    external_id: `CAMP${randomUUID().slice(0, 12)}`, whatsapp_number_id: n.id, de_campanha: true, campanha_destinatario_id: e!.destinatario, created_at: new Date(Date.now() + 1000).toISOString() })).error).toBeNull()
  await falha(request, n, e!.externo, 131048)
  expect((await linha(e!.destinatario)).situacao).toBe('ENVIADA')
  expect(await situacaoDa(rodada)).toBe('ENVIANDO')
})

test('na oficial, cinco falhas seguidas que chegam depois pausam e devolvem as cinco; a do meio que deu certo separa', async ({ request }) => {
  const n = await numero('official'), cs = await Promise.all(Array.from({ length: 11 }, () => cliente()))
  const { rodada, envios } = await recebeu(n, cs, 'ENVIADA', 'ENVIANDO')
  // As de 0 a 3 falham, a 4 deu certo, e as de 5 a 9 falham: só a última completa cinco seguidas.
  for (const i of [0, 1, 2, 3, 5, 6, 7, 8]) await falha(request, n, envios[i]!.externo, 131000)
  expect(await situacaoDa(rodada)).toBe('ENVIANDO')
  await falha(request, n, envios[9]!.externo, 131000)
  expect(await situacaoDa(rodada)).toBe('PAUSADA')
  const estado = await Promise.all(envios.map(async e => (await linha(e.destinatario)).situacao))
  expect(estado).toEqual(['FALHOU', 'FALHOU', 'FALHOU', 'FALHOU', 'ENVIADA', 'FILA', 'FILA', 'FILA', 'FILA', 'FILA', 'ENVIADA'])
})

test('o provedor que cai no meio da resposta deixa sem confirmação, e continuar não repete ninguém', async ({ browser }) => {
  const n = await numero(), c = await campanha(n, 6), rota = `/admin/notificacoes/${c.id}`
  uazapi.recusa = { status: 502, error: '', html: '<html><h1>502 Bad Gateway</h1></html>' }
  try {
    expect(await acao(browser, CAMPANHAS, 'activateCampaign', '/admin/notificacoes/nova', [c.id])).not.toContain('"error"')
    await expect.poll(async () => (await situacoes(c.id)).filter(s => s === 'INCERTA').length, { timeout: 30_000 }).toBe(5)
  } finally { uazapi.recusa = null }
  const { data: r } = await db().from('campanha_rodadas').select('id').eq('campanha_id', c.id).single<{ id: string }>()
  await expect.poll(() => situacaoDa(r!.id)).toBe('PAUSADA')
  expect(await acao(browser, ENVIO, 'continuarEnvio', rota, [r!.id])).not.toContain('"error"')
  await expect.poll(() => situacaoDa(r!.id), { timeout: 20_000 }).toBe('CONCLUIDA')
  const para = uazapi.chamadas.filter(x => x.token === n.token && x.caminho === '/send/text').map(x => x.corpo.number)
  expect(para).toHaveLength(6)
  expect(new Set(para).size).toBe(6)
})

test('a mensagem que o provedor aceitou não vira falha quando o registro dela não se grava', async ({ browser }) => {
  const n = await numero(), c = await campanha(n, 1), alvo = c.clientes[0]!
  const { data: conv } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', whatsapp_number_id: n.id, client_id: alvo.id, contact_phone: `55${alvo.fone}`,
    contact_external_id: `55${alvo.fone}`, contact_name: 'Ana', contact_aliases: [`55${alvo.fone}`], status: 'open' }).select('id').single<{ id: string }>()
  // O id que o provedor vai devolver já existe na conversa: o único recusa a gravação.
  uazapi.proximoId = `repetido-${marca}`
  expect((await db().from('messages').insert({ tenant_id: rede.tenantId, conversation_id: conv!.id, direction: 'inbound', content: 'x', channel: 'whatsapp', status: 'delivered', external_id: uazapi.proximoId })).error).toBeNull()
  expect(await acao(browser, CAMPANHAS, 'activateCampaign', '/admin/notificacoes/nova', [c.id])).not.toContain('"error"')
  await expect.poll(async () => (await situacoes(c.id))[0], { timeout: 20_000 }).toBe('ENVIADA')
  const { data: m } = await db().from('messages').select('status').eq('conversation_id', conv!.id).eq('direction', 'outbound')
  expect(m!.map(x => x.status)).not.toContain('failed')
})

test('o andamento do envio no número não enche a Auditoria', async () => {
  const n = await numero()
  const quantas = async () => (await db().from('auditoria').select('id', { count: 'exact', head: true }).eq('tabela', 'whatsapp_numbers').eq('registro_id', n.id)).count
  const antes = await quantas()
  for (const m of [{ campanha_dono: randomUUID(), campanha_dono_ate: new Date().toISOString() }, { campanha_proximo_em: new Date().toISOString() }, { meta_limite: 250, meta_limite_em: new Date().toISOString() }]) {
    expect((await db().from('whatsapp_numbers').update(m).eq('id', n.id)).error).toBeNull()
  }
  expect(await quantas()).toBe(antes)
  await db().from('whatsapp_numbers').update({ label: `${PREFIXO} outro nome` }).eq('id', n.id)
  expect(await quantas()).toBe(antes! + 1)
})

// Os menores da revisão (o Heitor, 23/12: "tambem ja resolve os pequenos problemas que ficaram").
const rpc = async (funcao: string, args: Record<string, unknown>) => { const { data, error } = await db().rpc(funcao, args); expect(error).toBeNull(); return data }
const doBanco = async (rodada: string) => (await db().from('campanha_rodadas').select('situacao, espera_ate, espera_motivo').eq('id', rodada).single()).data!

test('o excesso de velocidade que chega depois devolve à fila e faz o envio esperar cinco minutos', async ({ request }) => {
  const n = await numero('official'), c = await cliente()
  const { rodada, envios: [e] } = await recebeu(n, [c], 'ENVIADA', 'ENVIANDO')
  await falha(request, n, e!.externo, 130429)
  expect((await linha(e!.destinatario)).situacao).toBe('FILA')
  const r = await doBanco(rodada)
  expect(r).toMatchObject({ situacao: 'ENVIANDO', espera_motivo: 'velocidade' })
  const falta = new Date(r.espera_ate as string).getTime() - Date.now()
  expect(falta).toBeGreaterThan(4 * 60_000)
  expect(falta).toBeLessThanOrEqual(5 * 60_000)
})

test('a falha do número que chegou antes da conclusão devolve a cliente à fila; o aviso repetido, não', async () => {
  const n = await numero('official'), cs = [await cliente(), await cliente()]
  const { envios } = await recebeu(n, cs, 'FALHOU', 'ENVIANDO')
  const chamar = async (i: number, naConclusao: boolean) => rpc('campanha_falhou_depois', { p_destinatario: envios[i]!.destinatario, p_situacao: 'FILA', p_motivo: 'x', p_erro: 131048, p_conta: true,
    p_mensagem: (await db().from('messages').select('id').eq('campanha_destinatario_id', envios[i]!.destinatario).single()).data!.id, p_na_conclusao: naConclusao })
  expect(await chamar(0, true)).toMatchObject({ viva: true })
  expect((await linha(envios[0]!.destinatario)).situacao).toBe('FILA')
  expect(await chamar(1, false)).toBeNull()
  expect((await linha(envios[1]!.destinatario)).situacao).toBe('FALHOU')
})

test('cancelada com o servidor caído no meio de um envio: ninguém fica em "Faltam"', async ({ request }) => {
  const n = await numero(), cs = await Promise.all([cliente(), cliente(), cliente()])
  const { rodada, envios } = await recebeu(n, cs, 'ENVIANDO', 'ENVIANDO')
  // A 0 saiu; a 1 não chegou a gravar a mensagem; a 2 está saindo agora.
  expect((await db().from('messages').delete().eq('campanha_destinatario_id', envios[1]!.destinatario)).error).toBeNull()
  for (const [i, ha] of [600, 600, 0].entries()) {
    await db().from('campanha_destinatarios').update({ reservada_em: new Date(Date.now() - ha * 1000).toISOString() }).eq('id', envios[i]!.destinatario)
    await db().from('messages').update({ created_at: new Date(Date.now() - ha * 1000 + 500).toISOString() }).eq('campanha_destinatario_id', envios[i]!.destinatario)
  }
  expect(await rpc('campanha_cancelar', { p_tenant: rede.tenantId, p_rodada: rodada })).toBe(true)
  expect((await request.get('/api/cron/automacoes', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).status()).toBe(200)
  expect(await Promise.all(envios.map(async e => (await linha(e.destinatario)).situacao))).toEqual(['ENVIADA', 'CANCELADA', 'ENVIANDO'])
})

test('quem nunca saiu e escreve "quero receber" não lê que "volta" a receber', async ({ request }) => {
  const n = await numero(), c = await cliente()
  await recebeu(n, [c])
  await escreve(request, n, c.fone, 'Quero receber')
  expect(await pref(c.fone)).toMatchObject({ situacao: 'ACEITOU' })
  const textos = uazapi.chamadas.filter(x => x.token === n.token && x.caminho === '/send/text').map(x => x.corpo.text)
  expect(textos).toEqual(['Pronto, você vai receber as nossas campanhas por aqui.'])
})

test('excluir a campanha não tira as de hoje do máximo por dia', async ({ browser }) => {
  const n = await numero(), velha = await recebeu(n, [await cliente()], 'ENVIADA', 'CONCLUIDA')
  expect((await db().from('notification_campaigns').delete().eq('id', velha.campanha)).error).toBeNull()
  const c = await campanha(n, 1, { maxPorDia: 1 })
  expect(await acao(browser, CAMPANHAS, 'activateCampaign', '/admin/notificacoes/nova', [c.id])).not.toContain('"error"')
  await expect.poll(async () => (await db().from('campanha_rodadas').select('espera_motivo').eq('campanha_id', c.id).single()).data?.espera_motivo, { timeout: 15_000 }).toBe('maximo_do_dia')
  expect(await situacoes(c.id)).toEqual(['FILA'])
})

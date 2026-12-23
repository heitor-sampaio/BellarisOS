import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * A mensagem de campanha no inbox (o Heitor, 23/12: "faz mais sentido aparecer
 * na lista, independente de resposta"): sobe na lista com a prévia, e não conta
 * como resposta da equipe (proposta do Claude, aprovada no desenho).
 */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede, numero: string
let seq = Date.now() % 1_000_000

test.beforeAll(async () => {
  rede = await criarOutraRede(`cwi${marca}`)
  const { data } = await db().from('whatsapp_numbers').insert({ tenant_id: rede.tenantId, provider: 'uazapi', label: `${PREFIXO} N`, config: {}, is_active: true }).select('id').single<{ id: string }>()
  numero = data!.id
})
test.afterAll(async () => { await rede?.limpar() })

async function conversa(status = 'open') {
  seq += 1
  const fone = `5548994${String(seq).padStart(6, '0')}`
  const { data, error } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', status, contact_phone: fone,
    contact_external_id: fone, contact_aliases: [fone], whatsapp_number_id: numero }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
async function mensagem(conv: string, direction: 'inbound' | 'outbound', content: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('messages').insert({ conversation_id: conv, tenant_id: rede.tenantId, direction, content, channel: 'whatsapp',
    status: direction === 'inbound' ? 'delivered' : 'sending', ...extra }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const sai = async (conv: string, content: string, de_campanha: boolean) => {
  const id = await mensagem(conv, 'outbound', content, { de_campanha })
  expect((await db().from('messages').update({ status: 'sent' }).eq('id', id)).error).toBeNull()
}
const lida = async (id: string) => (await db().from('conversations').select('*').eq('id', id).single()).data as Record<string, unknown>

test('quem aguardava resposta segue aguardando, e a prévia é a da campanha', async () => {
  const c = await conversa()
  await mensagem(c, 'inbound', 'Tem horário?')
  const antes = await lida(c)
  expect(antes.awaiting_since).toBeTruthy()
  await sai(c, 'Promoção de dezembro', true)
  const depois = await lida(c)
  expect(depois).toMatchObject({ awaiting_since: antes.awaiting_since, first_response_seconds: null, last_message: 'Promoção de dezembro', last_message_direction: 'outbound' })
  expect(depois.last_outbound_at).toBeTruthy()
  // O controle: a resposta da equipe tira da espera.
  await sai(c, 'Tem sim', false)
  expect((await lida(c)).awaiting_since).toBeNull()
  expect((await lida(c)).first_response_seconds).not.toBeNull()
})

test('a encerrada reabre pela campanha sem voltar a aguardar; reaberta à mão, sim', async () => {
  const c = await conversa()
  await mensagem(c, 'inbound', 'Obrigada!')
  await db().from('conversations').update({ status: 'closed' }).eq('id', c)
  expect((await db().rpc('conversa_reabrir_por_campanha', { p_tenant: rede.tenantId, p_conversa: c })).error).toBeNull()
  expect(await lida(c)).toMatchObject({ status: 'open', awaiting_since: null })
  await sai(c, 'Promoção', true)
  // Fechada e reaberta por alguém: a campanha não conta como a resposta que faltava.
  await db().from('conversations').update({ status: 'closed' }).eq('id', c)
  await db().from('conversations').update({ status: 'open' }).eq('id', c)
  expect((await lida(c)).awaiting_since).toBeTruthy()
})

test('a palavra de saída aparece na conversa e não põe em aguardando', async () => {
  const c = await conversa()
  await mensagem(c, 'inbound', 'PARAR', { de_campanha: true })
  expect(await lida(c)).toMatchObject({ awaiting_since: null, last_message: 'PARAR', unread_count: 1 })
  expect((await lida(c)).last_inbound_at).toBeTruthy()
  await db().from('conversations').update({ status: 'closed' }).eq('id', c)
  await db().from('conversations').update({ status: 'open' }).eq('id', c)
  expect((await lida(c)).awaiting_since).toBeNull()
})

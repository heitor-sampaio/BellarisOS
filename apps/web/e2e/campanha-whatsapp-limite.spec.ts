import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { subirGraphFalsa, type GraphFalsa } from './apoio/graph-falsa'

/** O limite da Meta (o Heitor, 23/12: "tem como ver essa informacao e mostrar ao usuario e ai sim limitar o envio?"). */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede, vizinha: OutraRede, graph: GraphFalsa
let seq = Date.now() % 1_000_000
test.beforeAll(async () => { test.setTimeout(120_000); [rede, vizinha, graph] = await Promise.all([criarOutraRede(`cwl${marca}`), criarOutraRede(`cwk${marca}`), subirGraphFalsa()]) })
test.afterAll(async () => { await rede?.limpar(); await vizinha?.limpar(); await graph?.fechar() })

async function numero(waba: string, tenant = rede.tenantId) {
  const token = `tok-${randomUUID().slice(0, 8)}`, fone = `7${Date.now()}${Math.floor(Math.random() * 1000)}`
  const { data, error } = await db().from('whatsapp_numbers').insert({ tenant_id: tenant, provider: 'official', label: `${PREFIXO} ${token}`, is_active: true, is_default: false,
    phone_number_id: fone, waba_id: waba, config: { accessToken: token, phoneNumberId: fone, wabaId: waba, graphBase: graph.url } }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, token, fone, waba }
}
type Numero = Awaited<ReturnType<typeof numero>>
/** Uma conversa daquele número, com as mensagens a horas atrás. `modelo` = saiu como template. */
async function conversa(n: Numero, fone: string, mensagens: { ha: number; entrou?: boolean; modelo?: boolean; status?: string }[], tenant = rede.tenantId, clientId: string | null = null) {
  const { data: c, error } = await db().from('conversations').insert({ tenant_id: tenant, channel: 'whatsapp', whatsapp_number_id: n.id, client_id: clientId, contact_phone: `55${fone}`,
    contact_name: 'x', contact_aliases: [`55${fone}`], status: 'open' }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const { data: t } = await db().from('message_templates').select('id').eq('tenant_id', tenant).limit(1).maybeSingle<{ id: string }>()
  const modelo = t?.id ?? (await db().from('message_templates').insert({ tenant_id: tenant, waba_id: n.waba, name: `t_${randomUUID().slice(0, 8)}`, language: 'pt_BR', body_text: 'Oi', status: 'APPROVED' }).select('id').single<{ id: string }>()).data!.id
  for (const m of [...mensagens].sort((a, b) => b.ha - a.ha)) {
    expect((await db().from('messages').insert({ tenant_id: tenant, conversation_id: c!.id, whatsapp_number_id: n.id, channel: 'whatsapp', content: 'x', direction: m.entrou ? 'inbound' : 'outbound',
      status: m.status ?? 'delivered', provider: 'official', template_id: m.modelo ? modelo : null, external_id: randomUUID(), created_at: new Date(Date.now() - m.ha * 3_600_000).toISOString() })).error).toBeNull()
  }
}
const novoFone = () => { seq += 1; return `48996${String(seq % 1_000_000).padStart(6, '0')}` }
const uso = async (waba: string, tenant = rede.tenantId) => {
  const { data, error } = await db().rpc('whatsapp_uso_do_limite', { p_tenant: tenant, p_waba: waba, p_agora: new Date().toISOString() })
  expect(error).toBeNull()
  return data as { usadas: number; abre_em: string | null }
}

test('conta pessoas, não mensagens; só modelo fora da janela; a conta inteira, e só a da rede', async () => {
  const waba = `W${randomUUID().slice(0, 8)}`, a = await numero(waba), b = await numero(waba)
  const outra = await numero(waba, vizinha.tenantId), fora = await numero(`W${randomUUID().slice(0, 8)}`)
  const repetida = novoFone()
  await conversa(a, repetida, [{ ha: 20, modelo: true }, { ha: 2, modelo: true }])
  await conversa(b, repetida, [{ ha: 1, modelo: true }])                               // a mesma pessoa, por outro número
  await conversa(b, novoFone(), [{ ha: 3, modelo: true }])                             // conta
  await conversa(a, novoFone(), [{ ha: 5, entrou: true }, { ha: 4, modelo: true }])    // janela aberta
  await conversa(a, novoFone(), [{ ha: 2, modelo: true, status: 'failed' }])           // não saiu
  await conversa(a, novoFone(), [{ ha: 30, modelo: true }])                            // já venceu
  await conversa(a, novoFone(), [{ ha: 1 }])                                           // resposta digitada
  await conversa(outra, novoFone(), [{ ha: 1, modelo: true }], vizinha.tenantId)
  await conversa(fora, novoFone(), [{ ha: 1, modelo: true }])
  const r = await uso(waba)
  expect(r.usadas).toBe(2)
  // A primeira vaga abre 24 horas depois da mais antiga ÚLTIMA mensagem que conta: a de 3 horas atrás.
  expect(Math.abs(new Date(r.abre_em!).getTime() - (Date.now() + 21 * 3_600_000))).toBeLessThan(60_000)
})

const cron = (r: APIRequestContext) => r.get('/api/cron/automacoes', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })

test('com limite 3 e cinco clientes, três saem; a de janela aberta sai mesmo assim; o resto espera com hora e sai depois', async ({ request }) => {
  const waba = `W${randomUUID().slice(0, 8)}`, n = await numero(waba)
  graph.responder(`/${n.fone}`, { whatsapp_business_manager_messaging_limit: '3', id: n.fone })
  const { data: t } = await db().from('message_templates').insert({ tenant_id: rede.tenantId, waba_id: waba, name: `t_${randomUUID().slice(0, 8)}`, language: 'pt_BR', body_text: 'Volte', status: 'APPROVED' }).select('id').single<{ id: string }>()
  const { data: clientes } = await db().from('clients').insert(Array.from({ length: 6 }, (_, i) => ({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `L${i} ${PREFIXO}`, phone: novoFone() }))).select('id, phone')
  const cs = clientes as { id: string; phone: string }[]
  await conversa(n, cs[5]!.phone, [{ ha: 1, entrou: true }], rede.tenantId, cs[5]!.id)
  const { data: camp } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} limite`, status: 'ACTIVE', type: 'IMMEDIATE', title: 'Oi', body: 'C', notification_type: 'promotion', channels: ['whatsapp'] }).select('id').single<{ id: string }>()
  const config = { numeroId: n.id, mensagem: { tipo: 'modelo', modelo: { templateId: t!.id, valores: {}, imagem: null } }, intervaloMin: 1, intervaloMax: 1, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu' }
  const { data: rodada, error } = await db().rpc('campanha_criar_rodada', { p_tenant: rede.tenantId, p_campanha: camp!.id, p_dia: '2026-12-23', p_clientes: cs.map(c => c.id), p_config: config })
  expect(error).toBeNull()
  const ler = async () => (await db().from('campanha_rodadas').select('situacao, espera_ate, espera_motivo').eq('id', rodada as string).single()).data!
  const enviadas = async () => ((await db().from('campanha_destinatarios').select('client_id').eq('rodada_id', rodada as string).eq('situacao', 'ENVIADA')).data ?? []).map(d => d.client_id as string)
  await cron(request)
  await expect.poll(async () => (await ler()).espera_motivo, { timeout: 40_000 }).toBe('limite_da_meta')
  expect(await enviadas()).toHaveLength(4)
  expect(await enviadas()).toContain(cs[5]!.id)
  expect(new Date((await ler()).espera_ate!).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000)
  expect((await db().from('whatsapp_numbers').select('meta_limite').eq('id', n.id).single()).data!.meta_limite).toBe(3)
  // Vinte e cinco horas depois: as duas que faltavam saem.
  await db().from('messages').update({ created_at: new Date(Date.now() - 25 * 3_600_000).toISOString() }).eq('whatsapp_number_id', n.id).eq('direction', 'outbound')
  await db().from('campanha_rodadas').update({ espera_ate: new Date(Date.now() - 1000).toISOString() }).eq('id', rodada as string)
  await cron(request)
  await expect.poll(async () => (await ler()).situacao, { timeout: 40_000 }).toBe('CONCLUIDA')
  expect(await enviadas()).toHaveLength(6)
})

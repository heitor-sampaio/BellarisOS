import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/** Campanha por WhatsApp (o Heitor, 23/12): a vez de cada cliente, sem repetir. */
test.describe.configure({ timeout: 120_000 })
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let seq = Date.now() % 1_000_000
const T0 = new Date('2026-12-23T15:00:00Z')
const em = (s: number) => new Date(T0.getTime() + s * 1000).toISOString()

test.beforeAll(async () => { rede = await criarOutraRede(`cwf${marca}`) })
test.afterAll(async () => { await rede?.limpar() })

async function numero() {
  const { data, error } = await db().from('whatsapp_numbers')
    .insert({ tenant_id: rede.tenantId, provider: 'uazapi', label: `${PREFIXO} ${randomUUID().slice(0, 6)}`, config: {}, is_active: true }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
async function rodada(n: string, quantas: number, extra: Record<string, unknown> = {}) {
  const { data: cs, error } = await db().from('clients').insert(Array.from({ length: quantas }, () => {
    seq += 1
    return { tenant_id: rede.tenantId, branch_id: rede.branchId, name: `${PREFIXO} F ${marca}`, phone: `48995${String(seq).padStart(6, '0')}` }
  })).select('id')
  expect(error).toBeNull()
  const { data: camp, error: e2 } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} F ${marca}`,
    status: 'ACTIVE', type: 'IMMEDIATE', title: 'x', body: 'x', notification_type: 'promotion', ...extra }).select('id').single<{ id: string }>()
  expect(e2).toBeNull()
  const r = await db().rpc('campanha_criar_rodada', { p_tenant: rede.tenantId, p_campanha: camp!.id, p_dia: '2026-12-23',
    p_clientes: (cs as { id: string }[]).map(c => c.id), p_config: { numeroId: n, quemRecebe: 'nao_saiu' } })
  expect(r.error).toBeNull()
  return { id: r.data as string, campanha: camp!.id }
}
const rpc = async <T,>(f: string, a: Record<string, unknown>) => { const r = await db().rpc(f, a); expect(r.error, f).toBeNull(); return r.data as T }
const pegar = (n: string, dono: string, s = 0) => rpc<boolean>('campanha_pegar_numero', { p_numero: n, p_dono: dono, p_agora: em(s) })
const daVez = (n: string) => rpc<string | null>('campanha_rodada_da_vez', { p_numero: n })
type Vez = { id?: string; client_id?: string; fim?: boolean; aguarde?: boolean; esperar_ate?: string } | null
const proxima = (r: string, dono: string, s: number, intervalo = 1) => rpc<Vez>('campanha_proxima', { p_rodada: r, p_dono: dono, p_agora: em(s), p_intervalo: intervalo })
const concluir = (d: string, situacao: string, extra: Record<string, unknown> = {}) =>
  rpc<number>('campanha_concluir_envio', { p_destinatario: d, p_situacao: situacao, p_motivo: null, p_erro: null, p_conversa: null, ...extra })
const linhas = async (r: string) => (await db().from('campanha_destinatarios').select('id, situacao, motivo, erro_codigo').eq('rodada_id', r).order('ordem')).data!
const lida = async (t: string, id: string) => (await db().from(t).select('*').eq('id', id).single()).data as Record<string, unknown>

test('um número tem um remetente por vez, e a reserva vencida passa adiante', async () => {
  const n = await numero(), a = randomUUID(), b = randomUUID()
  const juntos = await Promise.all([pegar(n, a), pegar(n, b)])
  expect(juntos.filter(Boolean)).toHaveLength(1)
  const dono = juntos[0] ? a : b, outro = juntos[0] ? b : a
  expect(await pegar(n, dono, 60)).toBe(true)      // renova
  expect(await pegar(n, outro, 100)).toBe(false)
  expect(await pegar(n, outro, 151)).toBe(true)
  await rpc('campanha_soltar_numero', { p_numero: n, p_dono: dono })  // já não é dele: não solta
  expect(await pegar(n, dono, 152)).toBe(false)
  await rpc('campanha_soltar_numero', { p_numero: n, p_dono: outro })
  expect(await pegar(n, dono, 153)).toBe(true)
})

test('vinte pedidos juntos nunca entregam a mesma cliente', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 20)
  await pegar(n, a); expect(await daVez(n)).toBe(r.id)
  const vezes = await Promise.all(Array.from({ length: 20 }, () => proxima(r.id, a, 0, 0)))
  const ids = vezes.map(v => v?.client_id).filter(Boolean)
  expect(ids).toHaveLength(20)
  expect(new Set(ids).size).toBe(20)
})

test('o intervalo vale para quem pedir antes da hora, e quem não tem a reserva não leva', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 3)
  await pegar(n, a); await daVez(n)
  expect((await proxima(r.id, a, 0, 45))?.client_id).toBeTruthy()
  expect(new Date((await proxima(r.id, a, 30, 45))!.esperar_ate!).toISOString()).toBe(em(45))
  expect((await proxima(r.id, a, 45, 45))?.client_id).toBeTruthy()
  expect(await proxima(r.id, randomUUID(), 90, 45)).toBeNull()
})

test('quem ficou no meio: volta à fila, vira enviada, falha ou incerta', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 5)
  await pegar(n, a); await daVez(n)
  const v: string[] = []
  for (let i = 0; i < 4; i++) v.push((await proxima(r.id, a, i, 0))!.id!)
  const { data: cv, error } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', status: 'open',
    contact_phone: `5548${seq}`, contact_external_id: `5548${seq}`, contact_aliases: [], whatsapp_number_id: n }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  expect((await db().from('messages').insert([['sent', v[1]], ['failed', v[2]], ['sending', v[3]]].map(([status, d]) => ({
    conversation_id: cv!.id, tenant_id: rede.tenantId, direction: 'outbound', content: 'x', channel: 'whatsapp', status, de_campanha: true, campanha_destinatario_id: d,
  })))).error).toBeNull()
  // Ainda dentro do prazo: a nova só leva a que estava na fila; depois, aguarda.
  await pegar(n, a, 60)
  expect((await proxima(r.id, a, 60, 0))?.client_id).toBeTruthy()
  expect(await proxima(r.id, a, 61, 0)).toEqual({ aguarde: true })
  await pegar(n, a, 130)
  expect((await proxima(r.id, a, 130, 0))?.id).toBe(v[0])   // sem mensagem: certamente não saiu
  expect((await linhas(r.id)).slice(0, 4).map(l => l.situacao)).toEqual(['ENVIANDO', 'ENVIADA', 'FALHOU', 'INCERTA'])
})

test('a segunda campanha do número espera a primeira; em outro número, anda', async () => {
  const n = await numero(), m = await numero(), a = randomUUID()
  const r1 = await rodada(n, 1), r2 = await rodada(n, 1), r3 = await rodada(m, 1)
  await pegar(n, a)
  expect(await daVez(n)).toBe(r1.id)
  expect(await daVez(n)).toBe(r1.id)
  expect(await daVez(m)).toBe(r3.id)
  const v = await proxima(r1.id, a, 0, 0)
  await concluir(v!.id!, 'ENVIADA')
  expect(await proxima(r1.id, a, 1, 0)).toEqual({ fim: true })
  expect(await daVez(n)).toBe(r2.id)
})

test('pausada no meio não entrega; terminada conclui a campanha, e a de todo ano segue ativa', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 2)
  await pegar(n, a); await daVez(n)
  const v1 = await proxima(r.id, a, 0, 0)
  await db().from('campanha_rodadas').update({ situacao: 'PAUSADA' }).eq('id', r.id)
  expect(await proxima(r.id, a, 1, 0)).toBeNull()
  await concluir(v1!.id!, 'ENVIADA')                       // a que já saía se conclui
  await db().from('campanha_rodadas').update({ situacao: 'ENVIANDO' }).eq('id', r.id)
  const v2 = await proxima(r.id, a, 2, 0)
  expect(await concluir(v2!.id!, 'FALHOU', { p_motivo: 'x', p_erro: 131026 })).toBe(1)
  expect(await proxima(r.id, a, 3, 0)).toEqual({ fim: true })
  expect(await lida('campanha_rodadas', r.id)).toMatchObject({ situacao: 'CONCLUIDA' })
  expect((await lida('notification_campaigns', r.campanha)).status).toBe('COMPLETED')

  const m = await numero(), anual = await rodada(m, 0, { type: 'SCHEDULED', trigger_type: 'ANNUAL_DATE', trigger_config: { month: 12, day: 23 } })
  await pegar(m, a); await daVez(m)
  expect(await proxima(anual.id, a, 0, 0)).toEqual({ fim: true })
  expect((await lida('notification_campaigns', anual.campanha)).status).toBe('ACTIVE')
})

test('a falha que chegou antes da confirmação vence; devolver reabre a concluída, nunca a cancelada', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 1)
  await pegar(n, a); await daVez(n)
  const v = await proxima(r.id, a, 0, 0)
  const { data: cv } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', status: 'open',
    contact_phone: `5547${seq}`, contact_external_id: `5547${seq}`, contact_aliases: [], whatsapp_number_id: n }).select('id').single<{ id: string }>()
  await db().from('messages').insert({ conversation_id: cv!.id, tenant_id: rede.tenantId, direction: 'outbound', content: 'x', channel: 'whatsapp',
    status: 'failed', erro_codigo: 131026, erro_texto: 'sem WhatsApp', de_campanha: true, campanha_destinatario_id: v!.id })
  await concluir(v!.id!, 'ENVIADA', { p_conversa: cv!.id })
  expect((await linhas(r.id))[0]).toMatchObject({ situacao: 'FALHOU', erro_codigo: 131026, motivo: 'sem WhatsApp' })
  await proxima(r.id, a, 1, 0)
  expect(await rpc<number>('campanha_devolver', { p_ids: [v!.id] })).toBe(1)
  expect((await lida('campanha_rodadas', r.id)).situacao).toBe('NA_FILA')
  expect((await lida('notification_campaigns', r.campanha)).status).toBe('ACTIVE')
  expect(await rpc<boolean>('campanha_cancelar', { p_tenant: rede.tenantId, p_rodada: r.id })).toBe(true)
  expect((await linhas(r.id))[0]!.situacao).toBe('CANCELADA')
  expect((await lida('notification_campaigns', r.campanha)).status).toBe('COMPLETED')
  await db().from('campanha_destinatarios').update({ situacao: 'FALHOU' }).eq('id', v!.id!)
  expect(await rpc<number>('campanha_devolver', { p_ids: [v!.id] })).toBe(0)
  expect((await lida('campanha_rodadas', r.id)).situacao).toBe('CANCELADA')
})

test('a que o inbox já reenviou com sucesso não volta à fila', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 1)
  await pegar(n, a); await daVez(n)
  const v = await proxima(r.id, a, 0, 0)
  const { data: cv } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', status: 'open',
    contact_phone: `5546${seq}`, contact_external_id: `5546${seq}`, contact_aliases: [], whatsapp_number_id: n }).select('id').single<{ id: string }>()
  const { data: m } = await db().from('messages').insert({ conversation_id: cv!.id, tenant_id: rede.tenantId, direction: 'outbound', content: 'x',
    channel: 'whatsapp', status: 'failed', de_campanha: true, campanha_destinatario_id: v!.id }).select('id').single<{ id: string }>()
  await concluir(v!.id!, 'FALHOU')
  await db().from('messages').update({ status: 'sent' }).eq('id', m!.id)
  expect(await rpc<number>('campanha_devolver', { p_ids: [v!.id] })).toBe(0)
  expect((await linhas(r.id))[0]!.situacao).toBe('ENVIADA')
})

test('cancelada enquanto a cliente saía: ela não volta para a fila', async () => {
  const n = await numero(), a = randomUUID(), r = await rodada(n, 2)
  await pegar(n, a); await daVez(n)
  const v = await proxima(r.id, a, 0, 0)
  await rpc('campanha_cancelar', { p_tenant: rede.tenantId, p_rodada: r.id })
  await concluir(v!.id!, 'FILA')
  expect((await linhas(r.id)).map(l => l.situacao)).toEqual(['CANCELADA', 'CANCELADA'])
})

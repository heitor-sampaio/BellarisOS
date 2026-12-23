import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/** Campanha por WhatsApp (o Heitor, 23/12): quem recebe, decidido no banco. */
test.describe.configure({ timeout: 120_000 })
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede, vizinha: OutraRede, numero: string, outroNumero: string
let seq = Date.now() % 1_000_000

test.beforeAll(async () => {
  ;[rede, vizinha] = await Promise.all([criarOutraRede(`cwl${marca}`), criarOutraRede(`cwv${marca}`)])
  numero = await criarNumero('A'); outroNumero = await criarNumero('B')
})
test.afterAll(async () => { await rede?.limpar(); await vizinha?.limpar() })

async function criarNumero(rotulo: string) {
  const { data, error } = await db().from('whatsapp_numbers')
    .insert({ tenant_id: rede.tenantId, provider: 'uazapi', label: `${PREFIXO} ${rotulo}`, config: {}, is_active: true }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
/** Um celular novo: DDD 48, 9 + oito dígitos. */
const celular = () => { seq += 1; return `48996${String(seq).padStart(6, '0')}` }
async function cliente(phone: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('clients')
    .insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `${PREFIXO} C ${marca}`, phone, ...extra }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
type Linha = { client_id: string; telefone: string | null; chave: string | null; motivo: string | null; janela_aberta: boolean }
async function classificar(ids: string[], quem = 'nao_saiu', n = numero) {
  const { data, error } = await db().rpc('campanha_classificar', { p_tenant: rede.tenantId, p_numero: n, p_clientes: ids, p_quem: quem })
  expect(error).toBeNull()
  return data as Linha[]
}
const motivos = async (ids: string[], quem?: string, n?: string) => (await classificar(ids, quem, n)).map(l => l.motivo)
async function conversa(phone: string, client_id: string | null, last_inbound_at: string | null = null) {
  const { error } = await db().from('conversations').insert({
    tenant_id: rede.tenantId, channel: 'whatsapp', status: 'open', provider: 'uazapi', client_id, contact_phone: phone,
    contact_external_id: phone, contact_aliases: [phone], whatsapp_number_id: numero, last_inbound_at })
  expect(error).toBeNull()
}

test('o mesmo celular escrito de quatro jeitos é um só', async () => {
  const d = celular()                       // 48996xxxxxx
  const sem9 = d.slice(0, 2) + d.slice(3)
  const formas = [`(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`, sem9, `55${d}`, `+55 (${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`]
  const ids: string[] = []
  for (const f of formas) ids.push(await cliente(f))
  const linhas = await classificar(ids)
  expect(new Set(linhas.map(l => l.chave))).toEqual(new Set([`55${sem9}`]))
  expect(linhas.map(l => l.motivo)).toEqual([null, 'celular_repetido', 'celular_repetido', 'celular_repetido'])
})

test('sem telefone, inativa, quem saiu e quem não aceitou não recebem', async () => {
  const d = celular(), e = celular(), f = celular()
  const curta = await cliente('123'), parada = await cliente(celular(), { is_active: false })
  const saiu = await cliente(d), aceitou = await cliente(e), semRegistro = await cliente(f)
  const chave = (x: string) => `55${x.slice(0, 2)}${x.slice(3)}`
  expect((await db().from('campanha_preferencias').insert([
    { tenant_id: rede.tenantId, telefone_chave: chave(d), situacao: 'SAIU', origem: 'resposta' },
    { tenant_id: rede.tenantId, telefone_chave: chave(e), situacao: 'ACEITOU', origem: 'ficha' },
  ])).error).toBeNull()
  const ids = [curta, parada, saiu, aceitou, semRegistro]
  expect(await motivos(ids)).toEqual(['sem_telefone', 'inativa', 'saiu', null, null])
  expect(await motivos(ids, 'aceitou')).toEqual(['sem_telefone', 'inativa', 'saiu', null, 'sem_consentimento'])
})

test('duas fichas no mesmo celular: a dona da conversa, senão a mais antiga', async () => {
  const d = celular()
  const mae = await cliente(d, { created_at: '2026-01-01T00:00:00Z' }), filha = await cliente(d, { created_at: '2026-06-01T00:00:00Z' })
  expect(await motivos([filha, mae])).toEqual(['celular_repetido', null])
  await conversa(`55${d}`, filha, new Date().toISOString())
  expect(await motivos([filha, mae])).toEqual([null, 'celular_repetido'])
  expect((await classificar([filha]))[0]!.janela_aberta).toBe(true)
  // A dona fora do público: não se mistura as duas fichas.
  expect(await motivos([mae])).toEqual(['outra_ficha'])
  // Por outro número não há conversa: vale a mais antiga.
  expect(await motivos([filha, mae], 'nao_saiu', outroNumero)).toEqual(['celular_repetido', null])
})

test('1.200 clientes voltam 1.200, e a de outra rede fica fora', async () => {
  const { data, error } = await db().from('clients').insert(Array.from({ length: 1200 }, (_, i) =>
    ({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `${PREFIXO} L${i}`, phone: `47991${String(i).padStart(6, '0')}` }))).select('id')
  expect(error).toBeNull()
  const alheia = await vizinha.criarCliente('Alheia')
  const ids: string[] = (data as { id: string }[]).map(x => x.id)
  for (let de = ids.length; de < 1200; de += 1000) {
    const { data: resto } = await db().from('clients').select('id').eq('tenant_id', rede.tenantId).like('phone', '47991%').range(de, de + 999)
    ids.push(...(resto as { id: string }[]).map(x => x.id).filter(x => !ids.includes(x)))
  }
  const linhas = await classificar([...new Set(ids), alheia])
  expect(linhas.length).toBe(new Set(ids).size)
  expect(linhas.some(l => l.client_id === alheia)).toBe(false)
})

test('a rodada nasce uma vez por dia, com todas as linhas', async () => {
  const boa = await cliente(celular()), curta = await cliente('123')
  const { data: camp, error } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} R ${marca}`,
    status: 'ACTIVE', type: 'IMMEDIATE', title: 'x', body: 'x', notification_type: 'promotion' }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const pedido = { p_tenant: rede.tenantId, p_campanha: camp!.id, p_dia: '2026-12-23', p_clientes: [boa, curta], p_config: { numeroId: numero, quemRecebe: 'nao_saiu' } }
  const [a, b] = await Promise.all([db().rpc('campanha_criar_rodada', pedido), db().rpc('campanha_criar_rodada', pedido)])
  expect([a.error, b.error]).toEqual([null, null])
  expect([a.data, b.data].filter(Boolean)).toHaveLength(1)
  const { data: linhas } = await db().from('campanha_destinatarios').select('client_id, situacao, motivo').eq('rodada_id', (a.data ?? b.data) as string).order('ordem')
  expect(linhas).toEqual([{ client_id: boa, situacao: 'FILA', motivo: null }, { client_id: curta, situacao: 'PULADA', motivo: 'sem_telefone' }])
  // Peças de outra rede são recusadas.
  expect((await db().rpc('campanha_criar_rodada', { ...pedido, p_tenant: vizinha.tenantId })).error).not.toBeNull()
})

test('a chave pública não lê as tabelas nem chama as funções', async () => {
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  for (const t of ['campanha_rodadas', 'campanha_destinatarios', 'campanha_preferencias']) {
    expect((await anon.from(t).select('id')).error?.code, t).toBe('42501')
  }
  expect((await anon.rpc('campanha_classificar', { p_tenant: rede.tenantId, p_numero: numero, p_clientes: [], p_quem: 'nao_saiu' })).error?.code).toBe('42501')
})

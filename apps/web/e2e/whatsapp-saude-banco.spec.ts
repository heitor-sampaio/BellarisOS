import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * A saúde do WhatsApp oficial, no banco (o Heitor, 28/12: "sistema de monitoramento da saúde da
 * conta do whatsapp"). Quem troca a situação é quem avisa: duas leituras juntas não avisam duas vezes.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede, admin: MembroDeTeste
let seq = 0

test.beforeAll(async () => {
  test.setTimeout(120_000)
  rede = await criarOutraRede(`wsb${marca}`)
  admin = await criarMembro(`wsb${marca}`, { tenant: rede.tenantId, rotulo: 'Admin saúde', donoDaRede: true, permissoes: [] })
})
test.afterAll(async () => { await admin?.limpar(); await rede?.limpar() })

async function numero() {
  const { data, error } = await db().from('whatsapp_numbers').insert({
    tenant_id: rede.tenantId, provider: 'official', label: `${PREFIXO} saúde ${++seq}`, is_active: true, is_default: false,
    phone_number_id: `9${Date.now()}${seq}`, waba_id: `W${marca}`, config: {},
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const t0 = Date.now()
const gravar = async (id: string, situacao: string, segundos: number, lida = true) => {
  const { data, error } = await db().rpc('whatsapp_saude_gravar', {
    p_numero: id, p_inicio: new Date(t0 + segundos * 1000).toISOString(), p_situacao: situacao,
    p_motivos: situacao === 'parado' ? [{ tipo: 'token' }] : [], p_leitura: { de: segundos }, p_lida: lida,
  })
  expect(error).toBeNull()
  return data as string | null
}
const linha = async (id: string) => (await db().from('whatsapp_saude').select('*').eq('numero_id', id).single()).data!

test('avisa só na troca: a primeira boa não, a que parou uma vez, e a volta ao normal', async () => {
  const id = await numero()
  expect(await gravar(id, 'ok', 1)).toBeNull()
  const desde = (await linha(id)).desde
  expect(await gravar(id, 'ok', 2)).toBeNull()
  expect((await linha(id)).desde).toBe(desde)
  expect(await gravar(id, 'parado', 3)).toBe('parado')
  expect((await linha(id)).desde).not.toBe(desde)
  expect(await gravar(id, 'parado', 4)).toBeNull()
  // Ficar sem leitura no meio não avisa nem esconde a volta.
  expect(await gravar(id, 'nao_conferido', 5)).toBeNull()
  expect(await gravar(id, 'ok', 6)).toBe('ok')
})

test('a primeira leitura com problema avisa', async () => {
  expect(await gravar(await numero(), 'atencao', 1)).toBe('atencao')
})

test('cinco leituras ao mesmo tempo: uma só avisa', async () => {
  const id = await numero()
  const r = await Promise.all([1, 1, 1, 1, 1].map(s => gravar(id, 'parado', s)))
  expect(r.filter(Boolean)).toEqual(['parado'])
})

test('a leitura mais velha não passa por cima da mais nova, e a sem resposta não anda a hora', async () => {
  const id = await numero()
  await gravar(id, 'ok', 10)
  const antes = await linha(id)
  expect(await gravar(id, 'parado', 5)).toBeNull()
  expect(await linha(id)).toMatchObject({ situacao: 'ok', leitura: { de: 10 } })
  await gravar(id, 'ok', 20, false)
  const depois = await linha(id)
  expect(depois.lida_em).toBe(antes.lida_em)
  expect(new Date(depois.tentada_em).getTime()).toBe(t0 + 20_000)
})

test('pela sessão, nem a Admin da rede lê ou grava, nem chama a função', async () => {
  const id = await numero()
  await gravar(id, 'ok', 1)
  await db().from('whatsapp_gasto_limites').insert({ tenant_id: rede.tenantId, limite_centavos: 10_000 })
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${admin.accessToken}` } }, auth: { persistSession: false } })
  for (const t of ['whatsapp_saude', 'whatsapp_gasto_limites']) {
    expect((await s.from(t).select('*')).data ?? []).toEqual([])
    expect((await s.from(t).delete().eq('tenant_id', rede.tenantId).select()).data ?? []).toEqual([])
  }
  const { error } = await s.rpc('whatsapp_saude_gravar', { p_numero: id, p_inicio: new Date().toISOString(), p_situacao: 'parado', p_motivos: [], p_leitura: {}, p_lida: true })
  expect(error).not.toBeNull()
  expect((await linha(id)).situacao).toBe('ok')
})

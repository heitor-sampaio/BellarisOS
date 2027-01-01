import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'

/**
 * As regras das Conversas do Sistema que moram no banco (revisão do branch,
 * 01/01/2027): corridas, fusão de contatos e telefones de fora. Só no banco local.
 */
test.skip(!/127\.0\.0\.1|localhost/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''), 'mexe nas conversas da plataforma: só no banco local')
test.describe.configure({ mode: 'default' })
const db = () => banco()
const marca = Date.now().toString(36)
const s7 = String(Date.now()).slice(-7)
const criadas = new Set<string>()
let n = 0
const agora = () => new Date().toISOString()
async function gravar(contato: { telefone: string | null; aliases: string[] }, m: Record<string, unknown> = {}) {
  const { data, error } = await db().rpc('chat_gravar', { p_contato: { nome: null, ...contato }, p_mensagens: [{ externo_id: `B${marca}${++n}`, saiu: false, texto: 'oi', em: agora(), ...m }] })
  expect(error).toBeNull()
  if (data![0].conversa) criadas.add(data![0].conversa)
  return data![0].conversa as string
}
const fone = (f: string) => ({ telefone: f, aliases: [f] })
const escrever = async (c: string, texto: string) => {
  const { data, error } = await db().rpc('chat_escrever', { p_conversa: c, p_staff: null, p_nome: 'Equipe', p_texto: texto, p_tipo: 'texto', p_path: null, p_arquivo: null, p_mime: null })
  expect(error).toBeNull()
  return data as string
}
const mensagens = async (c: string) => (await db().from('platform_chat_mensagens').select('id, texto, situacao, externo_id').eq('conversa_id', c).order('em')).data!
const conversa = async (id: string) => (await db().from('platform_chat_conversas').select('*').eq('id', id).maybeSingle()).data

test.afterAll(async () => { if (criadas.size) await db().from('platform_chat_conversas').delete().in('id', [...criadas]) })

test('receber e marcar como lida ao mesmo tempo não derruba nenhuma das duas', async () => {
  const f = fone(`55197${s7}`)
  const c = await gravar(f)
  const erros: string[] = []
  for (let i = 0; i < 25; i++) {
    const r = await Promise.all([
      db().rpc('chat_gravar', { p_contato: { nome: null, ...f }, p_mensagens: [{ externo_id: `P${marca}${i}a`, saiu: false, texto: 'x', em: agora() }] }),
      db().from('platform_chat_conversas').update({ nao_lidas: 0 }).eq('id', c),
      db().rpc('chat_gravar', { p_contato: { nome: null, ...f }, p_mensagens: [{ externo_id: `P${marca}${i}b`, saiu: false, texto: 'x', em: agora() }] }),
      db().from('platform_chat_mensagens').update({ erro: null }).eq('conversa_id', c),
    ])
    erros.push(...r.flatMap(x => x.error ? [x.error.message] : []))
  }
  expect(erros).toEqual([])
  expect(await mensagens(c)).toHaveLength(51)
})

test('o envio que o WhatsApp aceitou e a resposta se perdeu não vira duas mensagens', async () => {
  const f = fone(`55198${s7}`)
  const c = await gravar(f)
  const id = await escrever(c, 'perdida')
  await db().from('platform_chat_mensagens').update({ situacao: 'falhou', erro: 'x' }).eq('id', id)
  await gravar(f, { externo_id: `E${marca}`, saiu: true, texto: 'perdida' })
  expect((await mensagens(c)).filter(m => m.texto === 'perdida')).toEqual([{ id, texto: 'perdida', situacao: 'enviada', externo_id: `E${marca}` }])

  // Duas iguais seguidas, com os ecos trocados: seguem sendo duas.
  const a = await escrever(c, 'ok'), b = await escrever(c, 'ok')
  await gravar(f, { externo_id: `O2${marca}`, saiu: true, texto: 'ok' })
  await gravar(f, { externo_id: `O1${marca}`, saiu: true, texto: 'ok' })
  await db().rpc('chat_enviada', { p_id: a, p_externo: `O1${marca}` })
  await db().rpc('chat_enviada', { p_id: b, p_externo: `O2${marca}` })
  const oks = (await mensagens(c)).filter(m => m.texto === 'ok')
  expect(Object.fromEntries(oks.map(m => [m.id, [m.externo_id, m.situacao]]))).toEqual({ [a]: [`O1${marca}`, 'enviada'], [b]: [`O2${marca}`, 'enviada'] })
})

test('a fusão guarda a rede escolhida à mão', async () => {
  const { data: t } = await db().from('tenants').select('id').order('created_at').limit(2)
  const f = `55196${s7}`, lid = `8${s7}00@lid`
  const pelaLinha = await gravar(fone(f))
  await db().from('platform_chat_conversas').update({ tenant_id: t![0]!.id }).eq('id', pelaLinha)
  const pelaPessoa = await gravar({ telefone: null, aliases: [lid] })
  await db().from('platform_chat_conversas').update({ tenant_id: t![1]!.id, ligada_a_mao: true }).eq('id', pelaPessoa)
  const c = await gravar({ telefone: f, aliases: [f, lid] })
  expect(await conversa(c)).toMatchObject({ tenant_id: t![1]!.id, ligada_a_mao: true, telefone: f, nao_lidas: 3 })
  // E a deixada sem rede à mão não ganha rede pelo "Conversar".
  await db().from('platform_chat_conversas').update({ tenant_id: null }).eq('id', c)
  const { data: aberta } = await db().rpc('chat_abrir', { p_tenant: t![0]!.id, p_contato: { nome: null, ...fone(f) } })
  expect(aberta).toBe(c)
  expect((await conversa(c))!.tenant_id).toBeNull()
})

test('o telefone de outro país não se confunde com o brasileiro', async () => {
  const peru = `519${s7}1`.slice(0, 11)
  expect(await gravar(fone(peru))).not.toBe(await gravar(fone(`55${peru}`)))
})

test('o eco que veio só com o identificador privado não deixa conversa fantasma', async () => {
  const f = fone(`55199${s7}`), lid = `7${s7}00@lid`
  const c = await gravar(f)
  const id = await escrever(c, 'para o lid')
  const fantasma = await gravar({ telefone: null, aliases: [lid] }, { externo_id: `L${marca}`, saiu: true, texto: 'para o lid' })
  expect(fantasma).not.toBe(c)
  await db().rpc('chat_enviada', { p_id: id, p_externo: `L${marca}` })
  expect(await conversa(fantasma)).toBeNull()
  expect((await conversa(c))!.aliases).toContain(lid)
  expect((await mensagens(c)).filter(m => m.texto === 'para o lid')).toHaveLength(1)
})

test('o recibo que chega antes de o envio terminar vale quando ele termina', async () => {
  const f = fone(`55193${s7}`)
  const c = await gravar(f)
  const id = await escrever(c, 'rápida')
  for (const s of ['lida', 'entregue']) expect((await db().rpc('chat_situacao', { p_externo: `R${marca}`, p_situacao: s })).error).toBeNull()
  await db().rpc('chat_enviada', { p_id: id, p_externo: `R${marca}` })
  expect((await mensagens(c)).find(m => m.id === id)!.situacao).toBe('lida')
  // E a que saiu pelo celular, com o recibo na frente da mensagem.
  await db().rpc('chat_situacao', { p_externo: `RC${marca}`, p_situacao: 'entregue' })
  await gravar(f, { externo_id: `RC${marca}`, saiu: true, texto: 'do celular' })
  expect((await mensagens(c)).find(m => m.externo_id === `RC${marca}`)!.situacao).toBe('entregue')
  expect((await db().from('platform_chat_recibos').select('externo_id').in('externo_id', [`R${marca}`, `RC${marca}`])).data).toEqual([])
})

test('escrever pelo endereço da conversa que foi unida cai na que ficou', async () => {
  const f = `55192${s7}`, lid = `6${s7}00@lid`
  const some = await gravar({ telefone: null, aliases: [lid] })
  const fica = await gravar(fone(f))
  expect(await gravar({ telefone: f, aliases: [f, lid] })).toBe(fica)
  expect(await conversa(some)).toBeNull()
  const id = await escrever(some, 'pelo endereço antigo')
  expect((await mensagens(fica)).map(m => m.id)).toContain(id)
})

test('a edição da última mensagem chega à lista', async () => {
  const c = await gravar(fone(`55194${s7}`), { externo_id: `ED${marca}`, texto: 'errado' })
  expect((await db().rpc('chat_editar', { p_externo: `ED${marca}`, p_texto: 'certo' })).error).toBeNull()
  expect((await conversa(c))!.ultima_texto).toBe('certo')
})

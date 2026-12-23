import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * As regras que as campanhas já tinham (`audience_rules`) viram públicos com
 * nome (o Heitor, 18/12), sem mudar quem recebe: as fichas e as regras são as
 * de `campanha-cada-filtro-chega.spec.ts`, e o público traduzido tem de dar as
 * mesmas clientes.
 */
test.setTimeout(240_000)

const marca = Date.now().toString(36)
const DIA = 24 * 3600 * 1000
const db = () => banco()

type Nome = 'vip' | 'vipNoiva' | 'masculino' | 'fezHa100' | 'veioHa10' | 'nuncaVeioAntiga' | 'novaSemVisita' | 'comApp' | 'duasVisitas'
let rede: OutraRede
let c: Record<Nome, string>

test.beforeAll(async () => {
  rede = await criarOutraRede(`pmig${marca}`)
  const ficha = async (nome: string, extra: Record<string, unknown> = {}) => {
    const { data, error } = await db().from('clients').insert({
      tenant_id: rede.tenantId, branch_id: rede.branchId, name: `${PREFIXO} ${nome} ${marca}`,
      phone: '5548' + String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-9),
      gender: 'F', created_at: new Date(Date.now() - 200 * DIA).toISOString(), ...extra,
    }).select('id').single<{ id: string }>()
    expect(error, nome).toBeNull()
    return data!.id
  }
  c = {
    vip:             await ficha('Vip', { tags: [`VIP ${marca}`] }),
    vipNoiva:        await ficha('Vip e noiva', { tags: [`VIP ${marca}`, `Noiva ${marca}`] }),
    masculino:       await ficha('Masculino', { gender: 'M' }),
    fezHa100:        await ficha('Fez há 100 dias'),
    veioHa10:        await ficha('Veio há 10 dias'),
    nuncaVeioAntiga: await ficha('Nunca veio, antiga'),
    novaSemVisita:   await ficha('Nova sem visita', { created_at: new Date().toISOString() }),
    comApp:          await ficha('Com app', { auth_id: randomUUID() }),
    duasVisitas:     await ficha('Duas visitas'),
  }
  const atendimento = (cliente: string, dias: number) => ({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    status: 'COMPLETED', source: 'INTERNAL', duration_min: 30, price: 0, scheduled_at: new Date(Date.now() - dias * DIA).toISOString(),
  })
  expect((await db().from('appointments').insert([
    atendimento(c.fezHa100, 100), atendimento(c.veioHa10, 10), atendimento(c.duasVisitas, 5), atendimento(c.duasVisitas, 6),
  ])).error).toBeNull()
})

test.afterAll(async () => {
  if (c) await db().from('clients').update({ auth_id: null }).eq('id', c.comApp)
  // A rede sai com campanha e público juntos: a ligação entre os dois não segura.
  await rede?.limpar()
})

async function traduzir(regras: Record<string, unknown>) {
  const { data, error } = await db().rpc('publico_das_regras_antigas', { p_regras: regras })
  expect(error).toBeNull()
  return data as { juncao: string; regras: Record<string, unknown>[] }
}

const TODAS: Nome[] = ['vip', 'vipNoiva', 'masculino', 'fezHa100', 'veioHa10', 'nuncaVeioAntiga', 'novaSemVisita', 'comApp', 'duasVisitas']
const casos: { regra: string; regras: () => Record<string, unknown>; quem: Nome[] }[] = [
  { regra: 'nenhuma', regras: () => ({}), quem: TODAS },
  { regra: 'listas vazias', regras: () => ({ tags: [], genders: [], client_ids: [], has_app_account: false }), quem: TODAS },
  { regra: 'só a de unidade (já não recortava)', regras: () => ({ branch_ids: [randomUUID()] }), quem: TODAS },
  { regra: 'sem visita há mais de 60 dias', regras: () => ({ max_days_since_visit: 60 }), quem: ['vip', 'vipNoiva', 'masculino', 'fezHa100', 'nuncaVeioAntiga', 'comApp'] },
  { regra: 'tag', regras: () => ({ tags: [`VIP ${marca}`] }), quem: ['vip', 'vipNoiva'] },
  { regra: 'duas tags', regras: () => ({ tags: [`VIP ${marca}`, `noiva ${marca}`] }), quem: ['vipNoiva'] },
  { regra: 'sexo', regras: () => ({ genders: ['M'] }), quem: ['masculino'] },
  { regra: 'procedimento feito', regras: () => ({ procedure_ids: [rede.procedureId] }), quem: ['fezHa100', 'veioHa10', 'duasVisitas'] },
  { regra: 'só quem tem o app', regras: () => ({ has_app_account: true }), quem: ['comApp'] },
  { regra: 'ao menos 2 visitas', regras: () => ({ min_visits: 2 }), quem: ['duasVisitas'] },
  { regra: 'clientes específicas', regras: () => ({ client_ids: [c.vip, c.masculino] }), quem: ['vip', 'masculino'] },
  { regra: 'duas regras juntas', regras: () => ({ genders: ['F'], procedure_ids: [rede.procedureId], max_days_since_visit: 60 }), quem: ['fezHa100'] },
]

for (const caso of casos) {
  test(`a regra antiga "${caso.regra}" dá as mesmas clientes`, async () => {
    const { data, error } = await db().rpc('publico_clientes', { p_tenant: rede.tenantId, p_publico: await traduzir(caso.regras()) })
    expect(error).toBeNull()
    expect((data as { id: string }[]).map(x => x.id).sort()).toEqual(caso.quem.map(n => c[n]).sort())
  })
}

test('250 clientes escolhidas uma a uma seguem 250', async () => {
  const ids = Array.from({ length: 250 }, () => randomUUID())
  const p = await traduzir({ client_ids: ids })
  expect(p.regras).toEqual([{ campo: 'cliente.id', operador: 'em', valor: ids }])
})

test('a campanha com regra ganha o público dela; a sem regra segue com todas', async () => {
  const campanha = async (name: string, extra: Record<string, unknown>) => {
    const { data, error } = await db().from('notification_campaigns').insert({
      tenant_id: rede.tenantId, name, status: 'DRAFT', type: 'IMMEDIATE', title: 't', body: 'b', notification_type: 'promotion', ...extra,
    }).select('id').single<{ id: string }>()
    expect(error, name).toBeNull()
    return data!.id
  }
  const nome = `${PREFIXO} Vips ${marca}`
  const vips = await campanha(nome, { audience_rules: { tags: [`VIP ${marca}`] } })
  // Duas campanhas com o mesmo nome: dois públicos, com nomes diferentes.
  const vips2 = await campanha(nome, { audience_rules: { genders: ['M'] } })
  const comprida = await campanha(`${PREFIXO} ${'nome comprido '.repeat(8)}${marca}`, { audience_rules: { min_visits: 2 } })
  const todas = await campanha(`${PREFIXO} Todas ${marca}`, { audience_rules: { branch_ids: [rede.branchId], tags: [] } })
  const saiu = await campanha(`${PREFIXO} Saiu ${marca}`, { audience_rules: { genders: ['M'] }, status: 'COMPLETED', last_run_at: '2026-11-20T12:00:00Z' })

  expect((await db().rpc('publico_migrar_campanhas')).error).toBeNull()

  const ler = async (id: string) => (await db().from('notification_campaigns').select('publico_id, publico_enviado, publicos(nome, juncao, regras)').eq('id', id)
    .single<{ publico_id: string | null; publico_enviado: { nome: string; regras: unknown[]; enviado_em: string } | null; publicos: { nome: string; juncao: string; regras: unknown[] } | null }>()).data!
  expect((await ler(vips)).publicos).toEqual({ nome: `Público de ${nome}`, juncao: 'e', regras: [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [`VIP ${marca}`] }] })
  expect((await ler(vips2)).publicos!.nome).toBe(`Público de ${nome} (2)`)
  expect((await ler(comprida)).publicos!.nome.length).toBeLessThanOrEqual(60)
  expect(await ler(todas)).toMatchObject({ publico_id: null, publico_enviado: null })
  // A que já saiu guarda as regras com que saiu: mudar o público não muda o passado.
  expect((await ler(saiu)).publico_enviado).toMatchObject({ regras: [{ campo: 'cliente.sexo', operador: 'em', valor: ['M'] }] })

  // De novo não cria outro.
  const antes = (await ler(vips)).publico_id
  expect((await db().rpc('publico_migrar_campanhas')).error).toBeNull()
  expect((await ler(vips)).publico_id).toBe(antes)
  const { count } = await db().from('publicos').select('id', { count: 'exact', head: true }).eq('tenant_id', rede.tenantId)
  expect(count).toBe(4)
})

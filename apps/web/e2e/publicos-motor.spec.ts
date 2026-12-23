import { test, expect } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * O motor dos públicos das campanhas (o Heitor, 18/12: "não criamos nada
 * engessado, damos os meios para eles construam suas proprias logicas e
 * filtros"; "pode seguir pelo catálogo de campos no banco").
 *
 * A regra é do BANCO: a prévia e o disparo chamam a mesma `publico_clientes`.
 * Aqui, cada campo e cada comparação com quem entra e quem não entra, com o
 * instante do disparo fixo.
 */
test.setTimeout(240_000)

const marca = Date.now().toString(36)
const db = () => banco()

interface Catalogo {
  campos: { chave: string; registro: string | null; assunto: string; rotulo: string; tipo: string; fonte: string | null }[]
  operadores: { tipo: string; operador: string; rotulo: string; valor: string }[]
  registros: { chave: string; rotulo: string }[]
  fontes_fixas: Record<string, { valor: string; rotulo: string }[]>
}

test.describe('o catálogo', () => {
  let rede: OutraRede
  let admin: MembroDeTeste
  test.beforeAll(async () => {
    rede = await criarOutraRede(`pcat${marca}`)
    admin = await criarMembro(`pcat${marca}`, { tenant: rede.tenantId, rotulo: 'Admin', donoDaRede: true, permissoes: [] })
  })
  test.afterAll(async () => { await admin?.limpar(); await rede?.limpar() })

  test('todo campo tem tipo com operadores, e a expressão SQL não sai do banco', async () => {
    const { data, error } = await db().rpc('publico_catalogo')
    expect(error).toBeNull()
    const c = data as Catalogo
    const chaves = c.campos.map(x => x.chave)
    for (const k of [
      'cliente.id', 'cliente.nome', 'cliente.sexo', 'cliente.nascimento', 'cliente.idade', 'cliente.cidade', 'cliente.bairro',
      'cliente.estado', 'cliente.indicada_por', 'cliente.tags', 'cliente.desde', 'cliente.cadastrada_em', 'cliente.tem_app',
      'cliente.ultimo_acesso_app', 'cliente.tem_email', 'cliente.tem_telefone',
      'visitas.ultima', 'visitas.primeira', 'visitas.numero', 'visitas.faltas', 'visitas.cancelamentos',
      'dinheiro.total_pago', 'dinheiro.saldo_credito', 'fidelidade.pontos',
      'atendimento.procedimento', 'atendimento.categoria', 'atendimento.profissional', 'atendimento.unidade', 'atendimento.situacao',
      'atendimento.data', 'atendimento.valor', 'atendimento.nota',
      'pacote.pacote', 'pacote.comprado_em', 'pacote.vence_em', 'pacote.sessoes_restantes', 'pacote.situacao',
      'pre_pago.procedimento', 'pre_pago.comprado_em', 'pre_pago.vence_em', 'pre_pago.sessoes_restantes',
      'plano.situacao', 'plano.criado_em', 'plano.aceito_em', 'plano.valor',
      'venda_produto.produto', 'venda_produto.data', 'venda_produto.valor',
    ]) expect(chaves, k).toContain(k)
    for (const campo of c.campos) {
      expect(Object.keys(campo)).not.toContain('expressao')
      expect(c.operadores.some(o => o.tipo === campo.tipo), `operadores de ${campo.chave}`).toBe(true)
      if (campo.tipo === 'escolha' || campo.tipo === 'lista') expect(campo.fonte, `fonte de ${campo.chave}`).toBeTruthy()
      if (campo.registro) expect(c.registros.map(r => r.chave)).toContain(campo.registro)
    }
    expect(c.fontes_fixas.situacoes_atendimento).toContainEqual({ valor: 'COMPLETED', rotulo: 'Concluído' })
  })

  test('a sessão não lê nem grava os públicos, nem a Admin da rede', async () => {
    const { data: novo, error } = await db().from('publicos')
      .insert({ tenant_id: rede.tenantId, nome: `${PREFIXO} Fechado ${marca}` }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    const sessao: SupabaseClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${admin.accessToken}` } },
    })
    expect((await sessao.from('publicos').select('id')).data ?? []).toEqual([])
    expect((await sessao.from('publicos').insert({ tenant_id: rede.tenantId, nome: 'Pela sessão' })).error).not.toBeNull()
    await sessao.from('publicos').update({ nome: 'Mudou' }).eq('id', novo!.id)
    await sessao.from('publicos').delete().eq('id', novo!.id)
    const { data: depois } = await db().from('publicos').select('nome').eq('tenant_id', rede.tenantId)
    expect(depois).toEqual([{ nome: `${PREFIXO} Fechado ${marca}` }])
    expect((await sessao.rpc('publico_catalogo')).error).not.toBeNull()
  })

  test('dois públicos da mesma rede não têm o mesmo nome', async () => {
    const nome = `${PREFIXO} Repetido ${marca}`
    expect((await db().from('publicos').insert({ tenant_id: rede.tenantId, nome })).error).toBeNull()
    expect((await db().from('publicos').insert({ tenant_id: rede.tenantId, nome: nome.toUpperCase() })).error?.code).toBe('23505')
  })
})

// ─── Quem entra e quem não entra ─────────────────────────────────────────────

/** O dia do disparo nos testes: 15/03/2027, 12h em Brasília. */
const AGORA = '2027-03-15T15:00:00Z'
const diasAntes = (n: number) => new Date(Date.parse(AGORA) - n * 86_400_000).toISOString()
const diaAntes = (n: number) => diasAntes(n).slice(0, 10)

type Regra = Record<string, unknown>
interface Publico { juncao: 'e' | 'ou'; regras: Regra[] }

async function entram(tenant: string, regras: Regra[], juncao: 'e' | 'ou' = 'e', agora = AGORA): Promise<string[]> {
  const { data, error } = await db().rpc('publico_clientes', { p_tenant: tenant, p_publico: { juncao, regras } satisfies Publico, p_agora: agora })
  expect(error, JSON.stringify(regras)).toBeNull()
  return (data as { id: string }[]).map(c => c.id)
}

let rede: OutraRede
let alheia: OutraRede
const nomes = new Map<string, string>()

/** Uma ficha da rede; `chave` é o nome dela no teste. */
async function ficha(chave: string, extra: Record<string, unknown> = {}, onde: OutraRede = rede): Promise<string> {
  const { data, error } = await db().from('clients').insert({
    tenant_id: onde.tenantId, branch_id: onde.branchId, name: `${PREFIXO} ${chave} ${marca}`,
    phone: '5548' + String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-9),
    created_at: diasAntes(400), ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, chave).toBeNull()
  nomes.set(data!.id, chave)
  return data!.id
}
async function atendimento(cliente: string, diasAtras: number, extra: Record<string, unknown> = {}) {
  const { error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    status: 'COMPLETED', source: 'INTERNAL', duration_min: 30, price: 0, scheduled_at: diasAntes(diasAtras), ...extra,
  })
  expect(error, 'o atendimento').toBeNull()
}

/** Só as fichas do grupo pedido, pelo nome: cada teste olha as suas. */
async function quais(grupo: string, regras: Regra[], juncao: 'e' | 'ou' = 'e', agora = AGORA): Promise<string[]> {
  return (await entram(rede.tenantId, regras, juncao, agora)).map(id => nomes.get(id) ?? id).filter(n => n.startsWith(`${grupo}:`)).map(n => n.slice(grupo.length + 1)).sort()
}

test.describe('os dados da cliente e as datas', () => {
  test.beforeAll(async () => {
    rede = await criarOutraRede(`pmot${marca}`)
    alheia = await criarOutraRede(`pmoa${marca}`)
  })

  test('sem regra nenhuma, entram todas as ativas da rede, e só elas', async () => {
    const ativa = await ficha('todas:ativa')
    const arquivada = await ficha('todas:arquivada', { is_active: false })
    const deFora = await ficha('todas:de fora', {}, alheia)
    const ids = await entram(rede.tenantId, [])
    expect(ids).toContain(ativa)
    expect(ids).not.toContain(arquivada)
    expect(ids).not.toContain(deFora)
  })

  test('o nascimento: o dia, o mês, daqui a N dias, e a de 29/02', async () => {
    const nasce = (d: string) => ({ birth_date: `${d}T00:00:00Z` })
    await ficha('niver:hoje', nasce('1990-03-15'))
    await ficha('niver:dia 1', nasce('1985-03-01'))
    await ficha('niver:dia 31', nasce('1985-03-31'))
    await ficha('niver:em 7 dias', nasce('1992-03-22'))
    await ficha('niver:abril', nasce('1990-04-01'))
    await ficha('niver:bissexta', nasce('2000-02-29'))
    await ficha('niver:sem data')
    const n = (operador: string, valor?: unknown) => quais('niver', [{ campo: 'cliente.nascimento', operador, valor }])
    expect(await n('dia_mes_do_disparo')).toEqual(['hoje'])
    // A de 01/04 está gravada à meia-noite UTC: em Brasília seria 31/03 (a véspera).
    expect(await n('mes_do_disparo')).toEqual(['dia 1', 'dia 31', 'em 7 dias', 'hoje'])
    expect(await n('dia_mes_daqui_n_dias', 7)).toEqual(['em 7 dias'])
    expect(await n('mes_daqui_n_meses', 1)).toEqual(['abril'])
    expect(await n('mes_igual', 2)).toEqual(['bissexta'])
    expect(await n('dia_mes_igual', { dia: 29, mes: 2 })).toEqual(['bissexta'])
    expect(await n('dia_do_mes_igual', 1)).toEqual(['abril', 'dia 1'])
    expect(await n('vazio')).toEqual(['sem data'])
    expect(await n('preenchido')).toHaveLength(6)
    expect(await quais('niver', [{ campo: 'cliente.idade', operador: 'igual', valor: 37 }])).toEqual(['hoje'])
  })

  test('a regra é viva: o mesmo público noutro mês pega as daquele mês', async () => {
    expect(await quais('niver', [{ campo: 'cliente.nascimento', operador: 'mes_do_disparo' }], 'e', '2027-04-10T15:00:00Z')).toEqual(['abril'])
  })

  test('o dia do disparo é o do relógio da rede', async () => {
    // 01h UTC de 16/03 ainda é 15/03 em Brasília.
    expect(await quais('niver', [{ campo: 'cliente.nascimento', operador: 'dia_mes_do_disparo' }], 'e', '2027-03-16T01:00:00Z')).toEqual(['hoje'])
  })

  test('a última visita: o atendimento, a de antes do sistema, e o dia em que virou cliente', async () => {
    await atendimento(await ficha('ultima:veio há 100'), 100)
    await atendimento(await ficha('ultima:veio há 10'), 10)
    await atendimento(await ficha('ultima:só faltou'), 5, { status: 'NO_SHOW' })
    await ficha('ultima:de antes, há 100', { created_at: diasAntes(1), ultima_visita_antes: diaAntes(100) })
    await ficha('ultima:de antes, há 20', { ultima_visita_antes: diaAntes(20) })
    await ficha('ultima:sem atendimento, antiga')
    await ficha('ultima:cadastrada ontem', { created_at: diasAntes(1) })
    const u = (operador: string, valor?: unknown) => quais('ultima', [{ campo: 'visitas.ultima', operador, valor }])
    expect(await u('ha_mais_de_n_dias', 60)).toEqual(['de antes, há 100', 'sem atendimento, antiga', 'só faltou', 'veio há 100'].sort())
    expect(await u('ha_menos_de_n_dias', 60)).toEqual(['cadastrada ontem', 'de antes, há 20', 'veio há 10'])
    // Nunca vazia (o Heitor, 18/12).
    expect(await u('vazio')).toEqual([])
    // A fronteira: há exatamente 10 dias não é "há mais de 10".
    expect(await u('ha_mais_de_n_dias', 10)).not.toContain('veio há 10')
    expect(await u('ha_mais_de_n_dias', 9)).toContain('veio há 10')
    expect(await quais('ultima', [{ campo: 'visitas.faltas', operador: 'maior', valor: 0 }])).toEqual(['só faltou'])
    expect(await quais('ultima', [{ campo: 'visitas.numero', operador: 'igual', valor: 1 }])).toEqual(['veio há 10', 'veio há 100'])
  })

  test('as datas fixas: antes, depois e entre (os dois dias entram)', async () => {
    await ficha('desde:2025', { cliente_desde: '2025-06-01' })
    await ficha('desde:primeiro de 2026', { cliente_desde: '2026-01-01' })
    await ficha('desde:último de 2026', { cliente_desde: '2026-12-31' })
    const d = (operador: string, valor: unknown) => quais('desde', [{ campo: 'cliente.desde', operador, valor }])
    expect(await d('entre', { de: '2026-01-01', ate: '2026-12-31' })).toEqual(['primeiro de 2026', 'último de 2026'])
    expect(await d('antes_de', '2026-01-01')).toEqual(['2025'])
    expect(await d('depois_de', '2026-01-01')).toEqual(['último de 2026'])
  })

  test('o campo vazio fica fora de toda comparação, inclusive do "não é"', async () => {
    await ficha('sexo:F', { gender: 'F' })
    await ficha('sexo:M', { gender: 'M' })
    await ficha('sexo:sem')
    expect(await quais('sexo', [{ campo: 'cliente.sexo', operador: 'em', valor: ['F'] }])).toEqual(['F'])
    expect(await quais('sexo', [{ campo: 'cliente.sexo', operador: 'nao_em', valor: ['F'] }])).toEqual(['M'])
  })

  test('as tags: todas, alguma e nenhuma, sem diferença de maiúscula', async () => {
    await ficha('tag:as duas', { tags: [`Vip ${marca}`, `Noiva ${marca}`] })
    await ficha('tag:só vip', { tags: [`Vip ${marca}`] })
    await ficha('tag:sem tag')
    const t = (operador: string, valor: string[]) => quais('tag', [{ campo: 'cliente.tags', operador, valor }])
    expect(await t('tem_todas', [`VIP ${marca}`, `noiva ${marca}`])).toEqual(['as duas'])
    expect(await t('tem_alguma', [`vip ${marca}`, `noiva ${marca}`])).toEqual(['as duas', 'só vip'])
    expect(await t('nao_tem_nenhuma', [`noiva ${marca}`])).toEqual(['sem tag', 'só vip'])
  })

  test('o texto vai como valor: aspa, ponto e vírgula, % e {hoje} não são comando', async () => {
    const estranho = `a'b;%_\\ {hoje} "x"`
    await ficha('texto:estranha', { city: `Cidade ${estranho}` })
    await ficha('texto:comum', { city: 'São Paulo' })
    await ficha('texto:sem cidade', { city: '  ' })
    const c = (operador: string, valor?: string) => quais('texto', [{ campo: 'cliente.cidade', operador, valor }])
    expect(await c('contem', estranho)).toEqual(['estranha'])
    expect(await c('contem', '%')).toEqual(['estranha'])
    expect(await c('igual', 'são paulo')).toEqual(['comum'])
    expect(await c('comeca_com', 'SÃO')).toEqual(['comum'])
    expect(await c('diferente', 'São Paulo')).toEqual(['estranha'])
    expect(await c('vazio')).toEqual(['sem cidade'])
    expect(await c('preenchido')).toEqual(['comum', 'estranha'])
  })

  test('E pede todas as regras; OU, qualquer uma', async () => {
    await ficha('juncao:F de Joinville', { gender: 'F', city: 'Joinville' })
    await ficha('juncao:F de Itajaí', { gender: 'F', city: 'Itajaí' })
    await ficha('juncao:M de Joinville', { gender: 'M', city: 'Joinville' })
    await ficha('juncao:M de Itajaí', { gender: 'M', city: 'Itajaí' })
    const regras = [{ campo: 'cliente.sexo', operador: 'em', valor: ['F'] }, { campo: 'cliente.cidade', operador: 'igual', valor: 'Joinville' }]
    expect(await quais('juncao', regras, 'e')).toEqual(['F de Joinville'])
    expect(await quais('juncao', regras, 'ou')).toEqual(['F de Itajaí', 'F de Joinville', 'M de Joinville'])
    // O OU não abre a porta para a outra rede.
    const deFora = await ficha('juncao:de fora', { gender: 'F', city: 'Joinville' }, alheia)
    expect(await entram(rede.tenantId, regras, 'ou')).not.toContain(deFora)
    expect(await entram(rede.tenantId, [{ campo: 'cliente.id', operador: 'em', valor: [deFora] }], 'ou')).toEqual([])
  })

  test('o dinheiro e os pontos: o pago da ficha, o crédito e o saldo', async () => {
    const pagou = await ficha('grana:pagou 300')
    const nada = await ficha('grana:nada')
    const { error } = await db().from('financial_transactions').insert([
      { branch_id: rede.branchId, client_id: pagou, type: 'INCOME', category: 'Procedimento', description: 'e2e', amount: 300, created_by: rede.professionalId, is_paid: true, paid_at: diasAntes(3), payment_method: 'PIX' },
      { branch_id: rede.branchId, client_id: nada, type: 'INCOME', category: 'Procedimento', description: 'e2e', amount: 900, created_by: rede.professionalId, is_paid: false },
    ])
    expect(error).toBeNull()
    expect((await db().from('internal_credits').insert({ client_id: nada, branch_id: rede.branchId, amount: 50, description: 'e2e', concedido: true })).error).toBeNull()
    expect(await quais('grana', [{ campo: 'dinheiro.total_pago', operador: 'maior', valor: 299.99 }])).toEqual(['pagou 300'])
    expect(await quais('grana', [{ campo: 'dinheiro.total_pago', operador: 'igual', valor: 0 }])).toEqual(['nada'])
    expect(await quais('grana', [{ campo: 'dinheiro.saldo_credito', operador: 'entre', valor: { de: 50, ate: 60 } }])).toEqual(['nada'])
    expect(await quais('grana', [{ campo: 'fidelidade.pontos', operador: 'menor', valor: 1 }])).toEqual(['nada', 'pagou 300'])
  })

  test('com aparelho: vale o de qualquer ficha do mesmo login', async () => {
    const login = crypto.randomUUID()
    await ficha('aparelho:com', { auth_id: login })
    const naOutra = await ficha('aparelho:na outra', { auth_id: login }, alheia)
    const sem = await ficha('aparelho:sem')
    expect((await db().from('push_tokens').insert({ token: `e2e-${marca}`, platform: 'android', client_id: naOutra })).error).toBeNull()
    const regra = [{ campo: 'cliente.nome', operador: 'contem', valor: 'aparelho:' }]
    expect(await quais('aparelho', regra)).toEqual(['com', 'sem'])
    const { data, error } = await db().rpc('publico_com_aparelho_de', { p_tenant: rede.tenantId, p_publico: { juncao: 'e', regras: regra }, p_agora: AGORA })
    expect(error).toBeNull()
    expect(data).toBe(1)
    expect(await quais('aparelho', [{ campo: 'cliente.tem_app', operador: 'sim' }])).toEqual(['com'])
    expect(await quais('aparelho', [{ campo: 'cliente.tem_app', operador: 'nao' }])).toEqual(['sem'])
    expect(sem).toBeTruthy()
    // O login inventado não existe no Auth: sai antes da limpeza.
    expect((await db().from('clients').update({ auth_id: null }).eq('auth_id', login)).error).toBeNull()
  })

  test('a regra que o catálogo não conhece é recusada, com o motivo, e nada se lê', async () => {
    const tortas: [string, unknown, RegExp][] = [
      ['campo inventado', { campo: 'cliente.document', operador: 'igual', valor: 'x' }, /campo que não existe/],
      ['campo com SQL', { campo: "cliente.nome' or true --", operador: 'igual', valor: 'x' }, /campo que não existe/],
      ['operador de outro tipo', { campo: 'cliente.nome', operador: 'maior', valor: 1 }, /comparação/],
      ['número em texto', { campo: 'cliente.idade', operador: 'maior', valor: '1; drop table clients' }, /número/],
      ['dias negativos', { campo: 'visitas.ultima', operador: 'ha_mais_de_n_dias', valor: -3 }, /dias/],
      ['dias quebrados', { campo: 'visitas.ultima', operador: 'ha_mais_de_n_dias', valor: 1.5 }, /dias/],
      ['dias sem fim', { campo: 'visitas.ultima', operador: 'ha_mais_de_n_dias', valor: 9e12 }, /dias/],
      ['data que não existe', { campo: 'cliente.desde', operador: 'antes_de', valor: '2027-02-30' }, /data/],
      ['31 de fevereiro', { campo: 'cliente.nascimento', operador: 'dia_mes_igual', valor: { dia: 31, mes: 2 } }, /dia e o mês/],
      ['faixa ao contrário', { campo: 'cliente.idade', operador: 'entre', valor: { de: 40, ate: 30 } }, /começa depois/],
      ['lista vazia', { campo: 'cliente.sexo', operador: 'em', valor: [] }, /escolha/i],
      ['sem valor', { campo: 'cliente.nome', operador: 'contem', valor: '  ' }, /texto/],
      ['registro inventado', { registro: 'prontuario', quantos: 'ao_menos_um', condicoes: [] }, /registro que não existe/],
      ['regra que não é regra', 'texto solto', /regra 1/i],
      ['campo de registro solto', { campo: 'atendimento.data', operador: 'preenchido' }, /campo que não existe/],
    ]
    for (const [oQue, regra, motivo] of tortas) {
      const p_publico = { juncao: 'e', regras: [regra] }
      const { data: frase, error: eC } = await db().rpc('publico_conferir', { p_publico })
      expect(eC, oQue).toBeNull()
      expect(frase, oQue).toMatch(motivo)
      const { data, error } = await db().rpc('publico_clientes', { p_tenant: rede.tenantId, p_publico, p_agora: AGORA })
      expect(error?.message, oQue).toMatch(motivo)
      expect(data, oQue).toBeNull()
    }
    expect((await db().rpc('publico_conferir', { p_publico: { juncao: 'xor', regras: [] } })).data).toBeTruthy()
    expect((await db().rpc('publico_conferir', { p_publico: { juncao: 'e', regras: [] } })).data).toBeNull()
  })
})

test.describe('tem registro que…', () => {
  test.afterAll(async () => { await rede?.limpar(); await alheia?.limpar() })

  const registro = (r: string, quantos: string, condicoes: Regra[], n?: number) => ({ registro: r, quantos, condicoes, ...(n === undefined ? {} : { n }) })

  test('fez o procedimento, concluído, há mais de 120 dias', async () => {
    const { data: outro } = await db().from('procedures')
      .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Peeling ${marca}`, category: `Pele ${marca}`, duration_min: 30, price: 0 }).select('id').single<{ id: string }>()
    await atendimento(await ficha('fez:há 150'), 150)
    await atendimento(await ficha('fez:há 30'), 30)
    await atendimento(await ficha('fez:agendou e faltou'), 150, { status: 'NO_SHOW' })
    await atendimento(await ficha('fez:outro procedimento'), 150, { procedure_id: outro!.id, price: 80 })
    await ficha('fez:nada')
    // As condições valem para o MESMO atendimento: um antigo de outro, um recente deste.
    const misto = await ficha('fez:misto')
    await atendimento(misto, 150, { procedure_id: outro!.id })
    await atendimento(misto, 30)

    const este = { campo: 'atendimento.procedimento', operador: 'em', valor: [rede.procedureId] }
    const concluido = { campo: 'atendimento.situacao', operador: 'em', valor: ['COMPLETED'] }
    const antigo = { campo: 'atendimento.data', operador: 'ha_mais_de_n_dias', valor: 120 }
    expect(await quais('fez', [registro('atendimento', 'ao_menos_um', [este, concluido, antigo])])).toEqual(['há 150'])
    expect(await quais('fez', [registro('atendimento', 'nenhum', [este, concluido])])).toEqual(['agendou e faltou', 'nada', 'outro procedimento'])
    expect(await quais('fez', [registro('atendimento', 'nenhum', [])])).toEqual(['nada'])
    expect(await quais('fez', [registro('atendimento', 'pelo_menos', [concluido], 2)])).toEqual(['misto'])
    expect(await quais('fez', [registro('atendimento', 'no_maximo', [], 0)])).toEqual(['nada'])
    expect(await quais('fez', [registro('atendimento', 'ao_menos_um', [{ campo: 'atendimento.categoria', operador: 'em', valor: [`Pele ${marca}`] }])])).toEqual(['misto', 'outro procedimento'])
    expect(await quais('fez', [registro('atendimento', 'ao_menos_um', [{ campo: 'atendimento.valor', operador: 'maior', valor: 50 }])])).toEqual(['outro procedimento'])
  })

  test('OU com "nenhum": quem não tem registro entra, e a de outra rede nunca', async () => {
    await ficha('ou:sem nada')
    await atendimento(await ficha('ou:F com atendimento', { gender: 'F' }), 5)
    await atendimento(await ficha('ou:M com atendimento', { gender: 'M' }), 5)
    const deFora = await ficha('ou:de fora', {}, alheia)
    const regras = [registro('atendimento', 'nenhum', []), { campo: 'cliente.sexo', operador: 'em', valor: ['F'] }]
    expect(await quais('ou', regras, 'ou')).toEqual(['F com atendimento', 'sem nada'])
    expect(await entram(rede.tenantId, regras, 'ou')).not.toContain(deFora)
  })

  test('o pacote: vence daqui a 7 dias, e a situação', async () => {
    const { data: pac, error: eP } = await db().from('service_packages')
      .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Pacote ${marca}`, total_sessions: 5, price: 500, procedure_id: rede.procedureId }).select('id').single<{ id: string }>()
    expect(eP).toBeNull()
    const pacote = async (chave: string, venceEm: number, extra: Record<string, unknown> = {}) => {
      const { error } = await db().from('client_packages').insert({
        client_id: await ficha(`pacote:${chave}`), package_id: pac!.id, branch_id: rede.branchId, purchased_at: diasAntes(60),
        expires_at: diasAntes(-venceEm), total_sessions: 5, used_sessions: 2, price: 500, ...extra,
      })
      expect(error, chave).toBeNull()
    }
    await pacote('em 7 dias', 7)
    await pacote('em 7, cancelado', 7, { cancelado_em: diasAntes(1) })
    await pacote('em 8 dias', 8)
    await pacote('vence hoje', 0)
    await pacote('venceu ontem', -1)
    await pacote('usou tudo', 7, { used_sessions: 5 })
    const situacao = (s: string) => ({ campo: 'pacote.situacao', operador: 'em', valor: [s] })
    expect(await quais('pacote', [registro('pacote', 'ao_menos_um', [{ campo: 'pacote.vence_em', operador: 'daqui_n_dias', valor: 7 }, situacao('ativo')])])).toEqual(['em 7 dias'])
    // O que vence hoje ainda vale hoje.
    expect(await quais('pacote', [registro('pacote', 'ao_menos_um', [situacao('ativo')])])).toEqual(['em 7 dias', 'em 8 dias', 'vence hoje'])
    expect(await quais('pacote', [registro('pacote', 'ao_menos_um', [situacao('vencido')])])).toEqual(['venceu ontem'])
    expect(await quais('pacote', [registro('pacote', 'ao_menos_um', [situacao('cancelado')])])).toEqual(['em 7, cancelado'])
    expect(await quais('pacote', [registro('pacote', 'ao_menos_um', [{ campo: 'pacote.sessoes_restantes', operador: 'igual', valor: 3 }, { campo: 'pacote.pacote', operador: 'em', valor: [pac!.id] }])]))
      .toEqual(['em 7 dias', 'em 8 dias', 'vence hoje', 'venceu ontem'])
  })

  test('o plano, o pré-pago e a venda de produto', async () => {
    const proposto = await rede.criarPlanoProposto(`plano ${marca}`, { semTermo: true })
    nomes.set(proposto.clientId, 'resto:plano de 50')
    await ficha('resto:sem nada')
    expect(await quais('resto', [registro('plano', 'ao_menos_um', [{ campo: 'plano.situacao', operador: 'em', valor: ['PROPOSED'] }, { campo: 'plano.valor', operador: 'igual', valor: 50 }])])).toEqual(['plano de 50'])
    expect(await quais('resto', [registro('plano', 'ao_menos_um', [{ campo: 'plano.aceito_em', operador: 'preenchido' }])])).toEqual([])

    const comprou = await ficha('resto:pré-pago com 1')
    const { data: venda, error: eV } = await db().from('procedure_sales').insert({
      tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: comprou, procedure_id: rede.procedureId, quantity: 2,
      preco_unitario_tabela: 100, preco_tabela: 200, price: 200, sold_at: diasAntes(20),
    }).select('id').single<{ id: string }>()
    expect(eV).toBeNull()
    await db().from('procedure_sale_units').delete().eq('sale_id', venda!.id)
    expect((await db().from('procedure_sale_units').insert([{ sale_id: venda!.id, numero: 1, preco: 100, status: 'USADA' }, { sale_id: venda!.id, numero: 2, preco: 100, status: 'DISPONIVEL' }])).error).toBeNull()
    expect(await quais('resto', [registro('pre_pago', 'ao_menos_um', [{ campo: 'pre_pago.sessoes_restantes', operador: 'igual', valor: 1 }, { campo: 'pre_pago.comprado_em', operador: 'ha_menos_de_n_dias', valor: 30 }])])).toEqual(['pré-pago com 1'])

    const creme = await rede.criarProduto(`Creme ${marca}`)
    const serum = await rede.criarProduto(`Sérum ${marca}`)
    const vender = async (chave: string, extra: Record<string, unknown>, itens: { product_id: string; quantity: number; devolvidas?: number }[]) => {
      const { data, error } = await db().from('product_sales').insert({
        tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: await ficha(`resto:${chave}`), product_id: itens[0]!.product_id,
        quantity: 1, preco_unitario: 90, preco_tabela: 90, price: 90, sold_at: diasAntes(8), ...extra,
      }).select('id').single<{ id: string }>()
      expect(error, chave).toBeNull()
      await db().from('product_sale_items').delete().eq('sale_id', data!.id)
      const { error: eI } = await db().from('product_sale_items').insert(itens.map((i, k) => ({
        sale_id: data!.id, tenant_id: rede.tenantId, sort_order: k, preco_unitario: 90, preco_tabela: 90, devolvidas: 0, ...i,
      })))
      expect(eI, chave).toBeNull()
    }
    await vender('os dois', {}, [{ product_id: creme, quantity: 1 }, { product_id: serum, quantity: 1 }])
    await vender('devolveu o creme', {}, [{ product_id: creme, quantity: 1, devolvidas: 1 }, { product_id: serum, quantity: 1 }])
    await vender('estornou tudo', { estornada_em: diasAntes(2), produto_voltou: true }, [{ product_id: creme, quantity: 1 }])
    const produto = (operador: string, ...valor: string[]) => quais('resto', [registro('venda_produto', 'ao_menos_um', [{ campo: 'venda_produto.produto', operador, valor }])])
    expect(await produto('em', creme)).toEqual(['os dois'])
    expect(await produto('em', serum)).toEqual(['devolveu o creme', 'os dois'])
    expect(await produto('nao_em', creme)).toEqual(['devolveu o creme'])
  })

  test('a condição do registro é do próprio registro, e o "pelo menos" pede um número', async () => {
    const frase = async (r: unknown) => (await db().rpc('publico_conferir', { p_publico: { juncao: 'e', regras: [r] } })).data as string | null
    expect(await frase(registro('atendimento', 'ao_menos_um', [{ campo: 'pacote.vence_em', operador: 'vazio' }]))).toMatch(/campo que não existe/)
    expect(await frase(registro('atendimento', 'ao_menos_um', [{ campo: 'cliente.nome', operador: 'vazio' }]))).toMatch(/campo que não existe/)
    expect(await frase(registro('atendimento', 'pelo_menos', []))).toMatch(/quantos/)
    expect(await frase(registro('atendimento', 'pelo_menos', [], -1))).toMatch(/quantos/)
    expect(await frase(registro('atendimento', 'muitos', []))).toMatch(/quantos/)
    expect(await frase(registro('atendimento', 'pelo_menos', [], 2))).toBeNull()
  })
})

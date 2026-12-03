import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A revisão da R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o
 * placar (a proposta)"). O "sem mudança" da prévia tem de ser o da gravação:
 *
 * 1. A indicação: a gravação é linha a linha, e a ficha NOVA que uma linha
 *    anterior cria entra na conta do "Indicado por" de uma linha seguinte
 *    (`fichas_pelo_nome` a acha). A prévia soma ao que a rede tem as fichas
 *    novas das linhas de número menor, com o nome de quem indicou.
 * 2. O custo: o nome de quem indicou se procura uma vez, os pacotes de fora de
 *    todas as fichas num pedido por lote, e a conta para na primeira mudança.
 *    O dado ruim da planilha (um procedimento que não é uuid) não trava a prévia.
 * 3. As travas de `importarContatos` na leitura nova: só a Admin da rede, a
 *    unidade da rede e ao alcance (a da tela e a da linha), e o pacote de fora
 *    só para quem o traz.
 * 4. Na tela, a unidade não zera o que a pessoa marcou na prévia, e os dados
 *    só vão nos clientes.
 */

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('@/lib/importacao/referencias', () => ({ referenciasDaRede: async () => ({}) }))
vi.mock('@/lib/crm/oportunidade', () => ({ criarOportunidadeCore: vi.fn() }))
vi.mock('@/lib/contatos/propagar', () => ({ propagarDadosDaPessoa: vi.fn() }))

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')

type Op = { op: string; args: unknown[] }
const chamadas: { tabela: string; ops: Op[] }[] = []
let responder: (tabela: string, ops: Op[]) => unknown = () => null
function construtor(tabela: string, argsDoRpc?: unknown) {
  const ops: Op[] = argsDoRpc ? [{ op: 'rpc', args: [argsDoRpc] }] : []
  chamadas.push({ tabela, ops })
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'in', 'is', 'limit', 'order', 'range', 'maybeSingle', 'single']) {
    b[op] = (...args: unknown[]) => { ops.push({ op, args }); return b }
  }
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    try { return Promise.resolve({ data: responder(tabela, ops), error: null }).then(ok, falhou) } catch (e) { return Promise.reject(e).then(ok, falhou) }
  }
  return b
}
const admin = { from: (t: string) => construtor(t), rpc: (nome: string, args: unknown) => construtor(`rpc:${nome}`, args) }
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin }))

const U1 = '11111111-1111-4111-8111-111111111111'
const U2 = '22222222-2222-4222-8222-222222222222'
const P1 = '33333333-3333-4333-8333-333333333333'
let ctx: Record<string, unknown> = {}
let alcanca = (_: unknown, id: string) => id === U1
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ctx,
  can: () => true,
  assertPermission: vi.fn(), assertRecurso: vi.fn(),
  alcancaUnidade: (c: unknown, id: string) => alcanca(c, id),
}))

const ficha = (id: string, extra: Record<string, unknown> = {}) => ({
  id, tenant_id: 't', name: `Ficha ${id}`, phone: '(48) 98888-0000', document: null, email: null, birth_date: null,
  tags: [], indicada_por: null, referred_by: null, ...extra,
})

beforeEach(() => {
  chamadas.length = 0
  responder = () => null
  ctx = { tenantId: 't', branchId: null, isNetworkAdmin: true, permissions: { clients: 'MANAGE', financial: 'MANAGE' } }
  alcanca = (_: unknown, id: string) => id === U1
})

// ── 1. a indicação conta as fichas novas das linhas de antes ─────────────────
// A prévia faz a conta da gravação linha a linha (`semMudancaNaPrevia`, com os
// fatos que o servidor leu em `fatosDaPrevia`).
const fatosDe = (fichas: Record<string, Record<string, unknown>>) => Object.fromEntries(Object.entries(fichas).map(([id, f]) => [id, {
  preenchidos: ['name', 'phone', 'referred_by'], tags: [], indicada: false, menor: null, pacotes: [], ...f,
}]))
async function semMudanca(p: {
  prontas: { numero: number; dados: Record<string, unknown>; mesmoTelefone?: { numero: number; nome: string } }[]
  cruzados: { numero: number; nome: string; como: 'cpf' | 'telefone'; id: string }[]
  fichas: Record<string, Record<string, unknown>>; indicacoes: Record<string, string[]>
  naoCompletar?: Set<number>; branchId?: string | null
}) {
  const { semMudancaNaPrevia } = await import('@/lib/importacao/o-que-entra')
  return semMudancaNaPrevia({
    prontas: p.prontas, cruzados: p.cruzados, naoCompletar: p.naoCompletar ?? new Set(),
    fichas: fatosDe(p.fichas) as never, indicacoes: p.indicacoes, branchId: p.branchId ?? null,
  })
}

describe('1. a indicação: a prévia conta as fichas novas das linhas de antes, como a gravação', () => {
  const prontas = [
    { numero: 3, dados: { name: 'Dora' } },
    { numero: 7, dados: { name: 'Eva', referred_by: 'Dora' } },
  ]
  const cruzados = [{ numero: 7, nome: 'Eva', como: 'cpf' as const, id: 'e1' }]

  it('o servidor dá as fichas da rede com o nome de quem indicou', async () => {
    const { fatosDaPrevia } = await import('@/lib/importacao/processar')
    responder = (tabela) => {
      if (tabela === 'clients') return [ficha('e1', { name: 'Eva', referred_by: 'Dora' })]
      if (tabela === 'rpc:fichas_pelo_nome') return []
      throw new Error(`tabela inesperada: ${tabela}`)
    }
    const r = await fatosDaPrevia(admin as never, 't', [{ numero: 7, id: 'e1' }], new Map([[7, { name: 'Eva', referred_by: 'Dora' }]]))
    expect(r.indicacoes).toEqual({ Dora: [] })
  })

  it('caso A: a linha 3 cria a Dora, e a linha 7 (ficha que já existe) liga a indicação a ela: completa', async () => {
    const { destinoDeCadaLinha } = await import('@/lib/importacao/o-que-entra')
    const sem = await semMudanca({ prontas, cruzados, fichas: { e1: {} }, indicacoes: { Dora: [] } })
    expect(sem.has(7)).toBe(false)
    expect(destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados: cruzados.map(c => ({ ...c, semMudanca: sem.has(c.numero) })), naoCompletar: new Set() }).get(7))
      .toBe('completa a ficha de Eva (o mesmo CPF)')
  })

  it('caso B: a rede já tem uma Dora e a linha 3 cria outra: duas, não liga — sem mudança', async () => {
    const { destinoDeCadaLinha } = await import('@/lib/importacao/o-que-entra')
    const sem = await semMudanca({ prontas, cruzados, fichas: { e1: {} }, indicacoes: { Dora: ['d1'] } })
    expect(sem.has(7)).toBe(true)
    expect(destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados: cruzados.map(c => ({ ...c, semMudanca: sem.has(c.numero) })), naoCompletar: new Set() }).get(7))
      .toBe('sem mudança na ficha de Eva (o mesmo CPF)')
  })

  it('só contam as linhas de ANTES que viram ficha nova ativa, com o mesmo nome sem acento nem caixa', async () => {
    const semA7 = async (linhas: { numero: number; dados: Record<string, unknown>; mesmoTelefone?: { numero: number; nome: string } }[], naoCompletar = new Set<number>(), outros: { numero: number; nome: string; como: 'cpf' | 'telefone'; id: string }[] = []) =>
      (await semMudanca({
        prontas: [...linhas, { numero: 7, dados: { name: 'Eva', referred_by: 'Dora' } }], naoCompletar,
        cruzados: [...outros, ...cruzados], fichas: { e1: {} }, indicacoes: { Dora: [] },
      })).has(7)
    // A Dora da linha 9 nasce depois: a linha 7 não a acha.
    expect(await semA7([{ numero: 9, dados: { name: 'Dora' } }])).toBe(true)
    // "DÓRA" com espaços é a mesma (fichas_pelo_nome: sem acento, sem caixa, espaços juntos).
    expect(await semA7([{ numero: 3, dados: { name: '  DÓRA ' } }])).toBe(false)
    // A ficha nova inativa não conta (fichas_pelo_nome só acha as ativas).
    expect(await semA7([{ numero: 3, dados: { name: 'Dora', ativo: 'false' } }])).toBe(true)
    // A linha que vai para uma ficha que já existe não cria a Dora.
    expect(await semA7([{ numero: 3, dados: { name: 'Dora' } }], new Set(), [{ numero: 3, nome: 'Outra', como: 'cpf', id: 'o1' }])).toBe(true)
    // A desmarcada ("vira uma ficha nova") cria.
    expect(await semA7([{ numero: 3, dados: { name: 'Dora' } }], new Set([3]), [{ numero: 3, nome: 'Mãe', como: 'telefone', id: 'm1' }])).toBe(false)
    // A que junta com outra linha da planilha não cria.
    expect(await semA7([{ numero: 2, dados: { name: 'Ana' } }, { numero: 3, dados: { name: 'Dora' }, mesmoTelefone: { numero: 2, nome: 'Ana' } }])).toBe(true)
  })

  it('a gravação e a prévia dividem a regra do "liga com uma só"', () => {
    expect(ler('lib/importacao/mudanca-na-ficha.ts')).toMatch(/indicacaoLiga\(outras\.length\)/)
    expect(ler('lib/importacao/processar.ts')).toMatch(/mudancaNaFicha\(/)
    expect(ler('lib/importacao/o-que-entra.ts')).toMatch(/mudancaNaFicha\(/)
  })
})

// ── 2. o custo ──────────────────────────────────────────────────────────────
describe('2. o custo da prévia', () => {
  it('o nome de quem indicou se procura uma vez; os pacotes de fora, num pedido por lote', async () => {
    const { fatosDaPrevia } = await import('@/lib/importacao/processar')
    const fichas = Array.from({ length: 30 }, (_, i) => ficha(`f${i}`, { referred_by: 'Ninguém' }))
    responder = (tabela, ops) => {
      if (tabela === 'clients') {
        const ids = ops.find(o => o.op === 'in')!.args[1] as string[]
        return fichas.filter(f => ids.includes(f.id))
      }
      if (tabela === 'rpc:fichas_pelo_nome') return []
      if (tabela === 'client_packages') {
        // O pacote de fora da f0 já está na ficha.
        return [{ client_id: 'f0', total_sessions: 10, usadas_antes: 2, service_packages: { procedure_id: P1 } }]
      }
      throw new Error(`tabela inesperada: ${tabela}`)
    }
    const linhas = new Map<number, Record<string, unknown>>(fichas.map((f, i) => [i + 2, {
      name: f.name, referred_by: 'Ninguém', ...(i < 2 ? { pacote: [`${P1}|10|2||`] } : {}),
    }]))
    const achados = fichas.map((f, i) => ({ numero: i + 2, id: f.id }))
    const fatos = await fatosDaPrevia(admin as never, 't', achados, linhas)
    expect(chamadas.filter(c => c.tabela === 'clients')).toHaveLength(1)
    expect(chamadas.filter(c => c.tabela === 'rpc:fichas_pelo_nome')).toHaveLength(1)
    expect(chamadas.filter(c => c.tabela === 'client_packages')).toHaveLength(1)
    // A f0 já tem o pacote: sem mudança; a f1 ganha o pacote: muda.
    const { semMudancaNaPrevia } = await import('@/lib/importacao/o-que-entra')
    const sem = semMudancaNaPrevia({
      prontas: [...linhas].map(([numero, dados]) => ({ numero, dados })), naoCompletar: new Set(),
      cruzados: achados.map(a => ({ ...a, como: 'cpf' as const })), ...fatos, branchId: U1,
    })
    expect(sem.has(2)).toBe(true)
    expect(sem.has(3)).toBe(false)
  })

  it('nenhum pedido por linha: a conta da prévia não vai ao banco', async () => {
    const { semMudancaNaPrevia } = await import('@/lib/importacao/o-que-entra')
    semMudancaNaPrevia({
      prontas: [{ numero: 2, dados: { name: 'Bia', email: 'bia@exemplo.com', referred_by: 'Dora' } }],
      cruzados: [{ numero: 2, como: 'cpf', id: 'b1' }], naoCompletar: new Set(),
      fichas: fatosDe({ b1: {} }) as never, indicacoes: { Dora: [] }, branchId: null,
    })
    expect(chamadas).toHaveLength(0)
  })

  it('o procedimento que não é uuid não vai ao banco nem trava a prévia: o pacote não entra', async () => {
    const { fatosDaPrevia } = await import('@/lib/importacao/processar')
    const { semMudancaNaPrevia } = await import('@/lib/importacao/o-que-entra')
    responder = (tabela) => {
      if (tabela === 'clients') return [ficha('c1')]
      throw new Error(`22P02: invalid input syntax for type uuid (${tabela})`)
    }
    const linhas = new Map([[2, { name: 'Ficha c1', pacote: ['nao-e-uuid|10|2||'] }]])
    const fatos = await fatosDaPrevia(admin as never, 't', [{ numero: 2, id: 'c1' }], linhas)
    const sem = semMudancaNaPrevia({
      prontas: [{ numero: 2, dados: linhas.get(2)! }], cruzados: [{ numero: 2, como: 'cpf', id: 'c1' }], naoCompletar: new Set(),
      ...fatos, branchId: U1,
    })
    expect(sem.has(2)).toBe(true)
  })
})

// ── 3. as travas da leitura nova ────────────────────────────────────────────
describe('3. as travas do cruzamento com os dados das linhas', () => {
  const linhaCom = (dados: Record<string, unknown>) => [{ numero: 2, phone: '5548988880000', name: 'Ana', dados: { name: 'Ana', ...dados } }]
  beforeEach(() => {
    responder = (tabela, ops) => {
      if (tabela === 'rpc:importacao_cruzamento') return [{ numero: 2, id: 'a1', nome: 'Ana', como: 'telefone' }]
      if (tabela === 'branches') {
        const ids = (ops.find(o => o.op === 'in')?.args[1] ?? [ops.find(o => o.op === 'eq' && o.args[0] === 'id')?.args[1]]) as string[]
        return ids.filter(id => id === U1 || id === U2).map(id => ({ id }))
      }
      if (tabela === 'clients') return [ficha('a1', { name: 'Ana' })]
      if (tabela === 'client_packages') return []
      throw new Error(`tabela inesperada: ${tabela}`)
    }
  })
  const cruzar = async (entrada: Record<string, unknown>) => {
    const { cruzamentoDaImportacao } = await import('@/actions/importacao')
    return cruzamentoDaImportacao({ destino: 'clientes', etapaId: null, ...entrada } as never)
  }

  it('com tudo certo, dá a ficha da linha e os fatos para a prévia', async () => {
    const r = await cruzar({ linhas: linhaCom({}), branchId: U1 })
    expect('itens' in r && r.itens).toEqual([{ numero: 2, nome: 'Ana', como: 'telefone', id: 'a1' }])
    expect('fatos' in r && r.fatos?.fichas.a1).toBeTruthy()
  })

  it('só a Admin da rede (as Importações são da rede toda)', async () => {
    ctx = { ...ctx, isNetworkAdmin: false }
    expect(await cruzar({ linhas: linhaCom({}) })).toHaveProperty('error')
    // Sem os dados, o cruzamento de antes segue (quem completa quem).
    const sem = await cruzar({ linhas: [{ numero: 2, phone: '5548988880000', name: 'Ana' }] })
    expect('itens' in sem && sem.itens).toHaveLength(1)
  })

  it('a unidade da tela: da rede e ao alcance', async () => {
    expect(await cruzar({ linhas: linhaCom({}), branchId: 'nao-e-uuid' })).toHaveProperty('error')
    expect(await cruzar({ linhas: linhaCom({}), branchId: '44444444-4444-4444-8444-444444444444' })).toHaveProperty('error')
    expect(await cruzar({ linhas: linhaCom({}), branchId: U2 })).toHaveProperty('error')
  })

  it('a unidade da linha: da rede e ao alcance', async () => {
    expect(await cruzar({ linhas: linhaCom({ unidade: 'nao-e-uuid' }) })).toHaveProperty('error')
    expect(await cruzar({ linhas: linhaCom({ unidade: '44444444-4444-4444-8444-444444444444' }) })).toHaveProperty('error')
    expect(await cruzar({ linhas: linhaCom({ unidade: U2 }) })).toHaveProperty('error')
    expect(await cruzar({ linhas: linhaCom({ unidade: U1 }) })).not.toHaveProperty('error')
  })

  it('o pacote de fora só para quem o traz (o Financeiro em Gerenciar)', async () => {
    ctx = { ...ctx, permissions: { clients: 'MANAGE', financial: 'VIEW' } }
    expect(await cruzar({ linhas: linhaCom({ pacote: [`${P1}|10|2||`] }), branchId: U1 })).toHaveProperty('error')
  })
})

// ── 4. a tela ───────────────────────────────────────────────────────────────
describe('4. a tela', () => {
  const tela = ler('components/branch/importador-de-contatos.tsx')
  it('a unidade muda o cruzamento, não o que a pessoa marcou na prévia', () => {
    expect(tela).toMatch(/const chaveDasEscolhas = /)
    expect(tela).toMatch(/const chaveDoCruzamento = chaveDasEscolhas \?/)
    expect(tela).not.toMatch(/escolhas\.chave === chaveDoCruzamento/)
    expect(tela).not.toMatch(/chave: chaveDoCruzamento, m \}/)
  })
  it('os dados vão ao cruzamento, e a prévia resolve a indicação', () => {
    // Iam só nos clientes; a R84 (o Heitor, 03/12: "Igual à ficha: \"sem
    // mudança\" na prévia dos contatos (a proposta)") os leva aos contatos também.
    expect(tela).toMatch(/\n\s+dados: l\.dados,/)
    expect(tela).toContain('contaDaPrevia(')
  })
})

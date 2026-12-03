import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A prévia das fichas simula a gravação LINHA A LINHA (R82, o Heitor, 03/12:
 * "A prévia diz \"sem mudança\", como o placar (a proposta)"; IM-12: o "sem
 * mudança" da prévia e o do placar são a mesma conta). A importação grava em
 * série: o que a linha de cima completa na ficha vale para a linha seguinte da
 * mesma ficha, também na ficha que nasce na própria planilha e recebe outra
 * linha ("junta com a linha N", marcada). O servidor dá os fatos do banco num
 * pedido por lote (o que a ficha já tem, os pacotes de fora, as fichas com o
 * nome de quem indicou); a prévia faz a conta da gravação (`mudancaNaFicha`).
 */

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('@/lib/importacao/referencias', () => ({ referenciasDaRede: async () => ({}) }))
vi.mock('@/lib/crm/oportunidade', () => ({ criarOportunidadeCore: vi.fn() }))
vi.mock('@/lib/contatos/propagar', () => ({ propagarDadosDaPessoa: vi.fn() }))

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')

const U1 = '11111111-1111-4111-8111-111111111111'
const P1 = '33333333-3333-4333-8333-333333333333'
const ficha = (extra: Record<string, unknown> = {}) => ({
  preenchidos: ['name', 'phone'], tags: [] as string[], indicada: false, menor: null, pacotes: [] as string[], ...extra,
})
type Pronta = { numero: number; dados: Record<string, unknown>; mesmoTelefone?: { numero: number; nome: string } }
type Cruzado = { numero: number; nome: string; como: 'cpf' | 'telefone'; id: string }

async function simular(p: {
  prontas: Pronta[]; cruzados?: Cruzado[]; naoCompletar?: Set<number>
  fichas?: Record<string, ReturnType<typeof ficha>>; indicacoes?: Record<string, string[]>; branchId?: string | null
}) {
  const { semMudancaNaPrevia } = await import('@/lib/importacao/o-que-entra')
  return [...semMudancaNaPrevia({
    prontas: p.prontas, cruzados: p.cruzados ?? [], naoCompletar: p.naoCompletar ?? new Set(),
    fichas: p.fichas ?? {}, indicacoes: p.indicacoes ?? {}, branchId: p.branchId ?? null,
  })].sort((a, b) => a - b)
}

describe('a ficha que já existe recebe duas linhas', () => {
  const cruzados: Cruzado[] = [{ numero: 2, nome: 'Ana', como: 'telefone', id: 'f1' }, { numero: 3, nome: 'Ana', como: 'telefone', id: 'f1' }]

  it('o e-mail que a linha de cima completa: a seguinte, com o mesmo, não muda nada', async () => {
    expect(await simular({
      prontas: [
        { numero: 2, dados: { name: 'Ana', phone: '48988880000', email: 'ana@exemplo.com' } },
        { numero: 3, dados: { name: 'Ana', phone: '48988880000', email: 'ana@exemplo.com' } },
      ],
      cruzados, fichas: { f1: ficha() },
    })).toEqual([3])
  })

  it('o pacote de antes que a linha de cima traz não entra de novo', async () => {
    expect(await simular({
      prontas: [
        { numero: 2, dados: { name: 'Ana', phone: '48988880000', pacote: [`${P1}|10|2||`] } },
        { numero: 3, dados: { name: 'Ana', phone: '48988880000', pacote: [`${P1}|10|2||`] } },
      ],
      cruzados, fichas: { f1: ficha() }, branchId: U1,
    })).toEqual([3])
  })

  it('a indicação que a linha de cima liga (mesmo junto com o e-mail): a seguinte não liga de novo', async () => {
    expect(await simular({
      prontas: [
        { numero: 2, dados: { name: 'Ana', phone: '48988880000', email: 'ana@exemplo.com', referred_by: 'Dora' } },
        { numero: 3, dados: { name: 'Ana', phone: '48988880000', referred_by: 'Dora' } },
      ],
      cruzados, fichas: { f1: ficha() }, indicacoes: { Dora: ['d1'] },
    })).toEqual([3])
  })
})

describe('a ficha que nasce na planilha e recebe outra linha', () => {
  const prontas: Pronta[] = [
    { numero: 2, dados: { name: 'Ana', phone: '48988880000', email: 'ana@exemplo.com', referred_by: 'Dora', pacote: [`${P1}|10|2||`] } },
    // O mesmo telefone, outro nome, marcada para juntar: nada que a ficha da linha 2 não tenha.
    { numero: 3, dados: { name: 'Ana S.', phone: '48988880000', email: 'outra@exemplo.com', referred_by: 'Dora', pacote: [`${P1}|10|2||`] }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
    // A tag nova muda a ficha.
    { numero: 4, dados: { name: 'Ana Souza', phone: '48988880000', tags: ['VIP'] }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
  ]

  it('a linha que junta e não traz nada novo é "sem mudança"; a que traz, muda', async () => {
    expect(await simular({ prontas, indicacoes: { Dora: ['d1'] }, branchId: U1 })).toEqual([3])
  })

  it('a desmarcada vira ficha nova: não entra na conta', async () => {
    expect(await simular({ prontas, naoCompletar: new Set([3, 4]), indicacoes: { Dora: ['d1'] }, branchId: U1 })).toEqual([])
  })

  it('a prévia diz "sem mudança na ficha da linha N"', async () => {
    const { destinoDeCadaLinha } = await import('@/lib/importacao/o-que-entra')
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados: [], naoCompletar: new Set(), juntasSemMudanca: new Set([3]) })
    expect(d.get(3)).toBe('sem mudança na ficha da linha 2 · Ana (o mesmo telefone)')
    expect(d.get(4)).toBe('junta com a linha 2 · Ana (o mesmo telefone)')
  })
})

describe('a indicação conta as fichas novas das linhas de antes', () => {
  const prontas: Pronta[] = [
    { numero: 3, dados: { name: 'Dora', phone: '48988881111' } },
    { numero: 7, dados: { name: 'Eva', phone: '48988882222', referred_by: 'Dora' } },
  ]
  const cruzados: Cruzado[] = [{ numero: 7, nome: 'Eva', como: 'cpf', id: 'e1' }]
  // A ficha da Eva já tem o texto do "Indicado por": só a indicação que liga muda a ficha.
  const eva = () => ficha({ preenchidos: ['name', 'phone', 'referred_by'] })
  it('caso A: a linha 3 cria a Dora, e a linha 7 liga a indicação a ela', async () => {
    expect(await simular({ prontas, cruzados, fichas: { e1: eva() }, indicacoes: { Dora: [] } })).toEqual([])
  })
  it('caso B: a rede já tem uma Dora e a linha 3 cria outra: não liga', async () => {
    expect(await simular({ prontas, cruzados, fichas: { e1: eva() }, indicacoes: { Dora: ['d1'] } })).toEqual([7])
  })
})

// ── os fatos do banco, num pedido por lote ──────────────────────────────────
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

describe('os fatos do banco para a prévia', () => {
  beforeEach(() => { chamadas.length = 0 })

  it('o que a ficha tem, sem os valores; o nome de quem indicou uma vez; os pacotes num pedido', async () => {
    const { fatosDaPrevia } = await import('@/lib/importacao/processar')
    responder = (tabela, ops) => {
      if (tabela === 'clients') return [
        { id: 'f1', name: 'Ana', phone: '48988880000', email: null, document: '', birth_date: '2015-01-01', tags: ['VIP'], indicada_por: null },
        { id: 'f2', name: 'Bia', phone: '48988883333', email: 'bia@exemplo.com', document: null, birth_date: null, tags: null, indicada_por: 'd1' },
      ]
      if (tabela === 'rpc:fichas_pelo_nome') return (ops[0]!.args[0] as { p_nome: string }).p_nome === 'Dora' ? [{ id: 'd1' }] : []
      if (tabela === 'client_packages') return [{ id: 'cp1', client_id: 'f1', total_sessions: 10, usadas_antes: 2, service_packages: { procedure_id: P1 } }]
      throw new Error(`tabela inesperada: ${tabela}`)
    }
    const linhas = new Map<number, Record<string, unknown>>([
      [2, { name: 'Ana', referred_by: 'Dora', pacote: [`${P1}|10|2||`] }],
      [3, { name: 'Bia', referred_by: 'Dora', pacote: ['nao-e-uuid|10|2||'] }],
      // A ficha nova da planilha também pode indicar.
      [4, { name: 'Clara', referred_by: ' Ninguém ' }],
    ])
    const f = await fatosDaPrevia(admin as never, 't', [{ numero: 2, id: 'f1' }, { numero: 3, id: 'f2' }], linhas)
    expect(f.fichas.f1).toEqual({ preenchidos: ['name', 'phone', 'birth_date', 'tags'], tags: ['VIP'], indicada: false, menor: true, pacotes: [`${P1}|10|2`] })
    expect(f.fichas.f2).toEqual({ preenchidos: ['name', 'phone', 'email'], tags: [], indicada: true, menor: null, pacotes: [] })
    expect(f.indicacoes).toEqual({ Dora: ['d1'], Ninguém: [] })
    expect(chamadas.filter(c => c.tabela === 'rpc:fichas_pelo_nome')).toHaveLength(2)
    const pacotes = chamadas.filter(c => c.tabela === 'client_packages')
    expect(pacotes).toHaveLength(1)
    // Só a ficha cuja linha traz um pacote de procedimento que é um id vai ao banco.
    expect(pacotes[0]!.ops.find(o => o.op === 'in')!.args[1]).toEqual(['f1'])
  })
})

describe('a tela faz a conta da gravação', () => {
  it('a prévia simula em série e conta as linhas que juntam sem mudar nada', () => {
    const tela = ler('components/branch/importador-de-contatos.tsx')
    expect(tela).toContain('contaDaPrevia(')
    expect(tela).toContain('juntasSemMudanca')
  })
})

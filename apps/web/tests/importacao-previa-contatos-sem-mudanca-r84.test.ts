import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R84 (o Heitor, 03/12: "Igual à ficha: \"sem mudança\" na prévia dos
 * contatos (a proposta)"). Na importação de contatos do CRM, a linha que cai
 * num contato que já existe e não muda nada dizia "junta com Ana" na prévia, e
 * o placar depois dizia "sem mudança". A prévia diz "sem mudança em Ana (o
 * mesmo telefone)" e o botão conta como o placar, como na ficha (R82). A conta
 * é a da gravação (`mudancaNoContato`), numa função só. A junção de duas
 * linhas da planilha (IM-14/IM-15) segue "junta com a linha N". O que se grava
 * não muda.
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

let ctx: Record<string, unknown> = {}
let podeOCrm = true
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ctx,
  can: (_: unknown, modulo: string) => modulo !== 'crm' || podeOCrm,
  assertPermission: vi.fn(), assertRecurso: vi.fn(),
  alcancaUnidade: () => true,
}))

const CONTATOS = [
  { id: 'l1', name: 'Luana Prado', phone: '5551997000022', email: null, social_media: null, tags: [] },
  { id: 'n1', name: '+55 51 99700-0033', phone: '5551997000033', email: 'x@exemplo.com', social_media: null, tags: [] },
  { id: 'v1', name: 'Vera', phone: '5551997000044', email: 'vera@exemplo.com', social_media: null, tags: ['VIP'] },
]

beforeEach(() => {
  chamadas.length = 0
  podeOCrm = true
  ctx = { tenantId: 't', branchId: null, isNetworkAdmin: true, permissions: { crm: 'MANAGE' } }
  responder = (tabela, ops) => {
    if (tabela === 'contacts') {
      const ids = ops.find(o => o.op === 'in')!.args[1] as string[]
      return CONTATOS.filter(c => ids.includes(c.id))
    }
    if (tabela === 'rpc:importacao_cruzamento') return [{ numero: 2, id: 'l1', nome: 'Luana Prado', como: 'telefone' }]
    throw new Error(`tabela inesperada: ${tabela}`)
  }
})

describe('R84: a prévia dos contatos, pura', () => {
  it('o contato que já existe e não muda nada: "sem mudança em X"; a junção de duas linhas segue "junta com a linha N"', async () => {
    const { destinoDeCadaLinha } = await import('@/lib/importacao/o-que-entra')
    const d = destinoDeCadaLinha({
      destino: 'contatos',
      prontas: [
        { numero: 2, dados: { name: 'Renata', phone: '5551997000022' } },
        { numero: 3, dados: { name: 'Bia', phone: '5551997000055' } },
        { numero: 4, dados: { name: 'Bia de novo', phone: '5551997000055' } },
        { numero: 5, dados: { name: 'Dora', email: 'dora@exemplo.com' } },
      ],
      cruzados: [
        { numero: 2, nome: 'Luana Prado', como: 'telefone', semMudanca: true },
        { numero: 5, nome: 'Dora', como: 'email' },
      ],
      naoCompletar: new Set(),
    })
    expect(d.get(2)).toBe('sem mudança em Luana Prado (o mesmo telefone)')
    expect(d.get(4)).toBe('junta com a linha 3 (o mesmo telefone)')
    expect(d.get(5)).toBe('junta com Dora (o mesmo e-mail)')
  })

  it('o botão conta como o placar', async () => {
    const { textoDoBotaoDeImportar, contagemDeQuemJaExiste } = await import('@/lib/importacao/o-que-entra')
    const quem = contagemDeQuemJaExiste({
      destino: 'contatos', naoCompletar: new Set(),
      cruzados: [{ numero: 2, como: 'telefone', semMudanca: true }, { numero: 5, como: 'email' }],
    })
    expect(textoDoBotaoDeImportar({ destino: 'contatos', prontas: 3, juntamNaPlanilha: 0, completam: quem.completam, semMudanca: quem.semMudanca }))
      .toBe('Importar 3 linhas: 1 contato novo, 1 completa quem já existe, 1 sem mudança')
  })
})

describe('R84: a conta da gravação, no servidor', () => {
  it('só o vazio e as tags novas mudam o contato; a linha anterior entra na conta da seguinte; um pedido só', async () => {
    const { contatosSemMudanca } = await import('@/lib/importacao/processar')
    const achados = [
      { numero: 2, id: 'l1' }, { numero: 3, id: 'n1' }, { numero: 4, id: 'v1' }, { numero: 5, id: 'v1' },
      { numero: 6, id: 'l1' }, { numero: 7, id: 'l1' },
    ]
    const linhas = new Map<number, Record<string, unknown>>([
      // Nome e telefone o contato já tem: nada muda.
      [2, { name: 'Renata Quintas', phone: '5551997000022' }],
      // O nome do contato é só o número: a planilha dá o nome.
      [3, { name: 'Nina', phone: '5551997000033' }],
      // A tag que ele já tem não muda nada; a nova, sim.
      [4, { name: 'Vera', phone: '5551997000044', tags: ['VIP'] }],
      [5, { name: 'Vera', phone: '5551997000044', tags: ['Retorno'] }],
      // A 6 dá o e-mail que faltava; a 7 traz o mesmo e já não muda nada (a gravação é linha a linha).
      [6, { name: 'Luana', phone: '5551997000022', email: 'luana@exemplo.com' }],
      [7, { name: 'Luana', phone: '5551997000022', email: 'luana@exemplo.com' }],
    ])
    const sem = await contatosSemMudanca(admin as never, 't', achados, linhas)
    expect([...sem].sort((a, b) => a - b)).toEqual([2, 4, 7])
    expect(chamadas.filter(c => c.tabela === 'contacts')).toHaveLength(1)
  })

  it('a gravação e a prévia usam a mesma regra', () => {
    const processar = ler('lib/importacao/processar.ts')
    const gravarContato = processar.slice(processar.indexOf('async function gravarContato('), processar.indexOf('async function temOportunidadeAberta('))
    expect(gravarContato).toContain('mudancaNoContato(')
    expect(gravarContato).not.toContain('soOVazio(')
  })
})

describe('R84: o cruzamento dos contatos', () => {
  const cruzar = async (linhas: Record<string, unknown>[]) => {
    const { cruzamentoDaImportacao } = await import('@/actions/importacao')
    return cruzamentoDaImportacao({ destino: 'contatos', etapaId: null, linhas } as never)
  }
  const linha = { numero: 2, phone: '5551997000022', name: 'Renata Quintas', dados: { name: 'Renata Quintas', phone: '5551997000022' } }

  it('diz a linha sem mudança', async () => {
    const r = await cruzar([linha])
    expect('itens' in r && r.itens).toEqual([{ numero: 2, nome: 'Luana Prado', como: 'telefone', semMudanca: true }])
  })

  it('só a Admin da rede lê os dados; sem o CRM em Gerenciar, nada', async () => {
    ctx = { ...ctx, isNetworkAdmin: false }
    expect(await cruzar([linha])).toHaveProperty('error')
    ctx = { ...ctx, isNetworkAdmin: true }
    podeOCrm = false
    const r = await cruzar([linha])
    expect('itens' in r && r.itens).toEqual([])
    expect(chamadas.filter(c => c.tabela === 'contacts')).toHaveLength(0)
  })
})

describe('R84: a tela', () => {
  const tela = ler('components/branch/importador-de-contatos.tsx')
  it('manda os dados das linhas nos contatos também, e a caixa diz "sem mudança em"', () => {
    expect(tela).not.toMatch(/destino === 'clientes' \? \{ dados: l\.dados \}/)
    expect(tela).toMatch(/\n\s+dados: l\.dados,/)
    expect(tela).toContain("'sem mudança em'")
  })
})

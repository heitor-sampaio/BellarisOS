import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a
 * proposta)"). A prévia da importação dizia "completa a ficha de Ana (o mesmo
 * CPF)" também na linha que não acrescenta nada, e o botão contava igual
 * ("3 completam quem já existe"); depois de importar, o placar dizia
 * "1 completado · 2 sem mudança". A prévia conta como o placar: a linha que
 * não muda nada diz "sem mudança na ficha de Ana (o mesmo CPF)", e o botão
 * "Importar 31 linhas: 28 fichas novas, 1 completa quem já existe, 2 sem
 * mudança". O "sem mudança" da prévia sai da MESMA regra do placar
 * (`lib/importacao/processar.ts`), numa função só. O que se grava não muda.
 */

vi.mock('@/lib/importacao/referencias', () => ({ referenciasDaRede: async () => ({}) }))
vi.mock('@/lib/crm/oportunidade', () => ({ criarOportunidadeCore: vi.fn() }))
vi.mock('@/lib/contatos/propagar', () => ({ propagarDadosDaPessoa: vi.fn() }))

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')

describe('R82: a prévia, pura', () => {
  it('a linha que não muda nada diz "sem mudança na ficha de X"; a que completa, "completa a ficha de X"', async () => {
    const { destinoDeCadaLinha } = await import('@/lib/importacao/o-que-entra')
    const d = destinoDeCadaLinha({
      destino: 'clientes',
      prontas: [{ numero: 2, dados: { name: 'Ana da Planilha' } }, { numero: 3, dados: { name: 'Bia' } }, { numero: 4, dados: { name: 'Otília' } }, { numero: 5, dados: { name: 'Filha' } }],
      cruzados: [
        { numero: 2, nome: 'Ana', como: 'cpf', semMudanca: true },
        { numero: 3, nome: 'Bia', como: 'cpf' },
        { numero: 4, nome: 'Otília', como: 'telefone', semMudanca: true },
        { numero: 5, nome: 'Marlene', como: 'telefone', semMudanca: true },
      ],
      naoCompletar: new Set([5]),
    })
    expect(d.get(2)).toBe('sem mudança na ficha de Ana (o mesmo CPF)')
    expect(d.get(3)).toBe('completa a ficha de Bia (o mesmo CPF)')
    expect(d.get(4)).toBe('sem mudança na ficha de Otília (o mesmo telefone)')
    // Desmarcada, vira ficha nova: o "sem mudança" não vale.
    expect(d.get(5)).toBe('ficha nova (o mesmo telefone de Marlene)')
  })

  it('o botão conta como o placar', async () => {
    const { textoDoBotaoDeImportar } = await import('@/lib/importacao/o-que-entra')
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 31, juntamNaPlanilha: 0, completam: 3, semMudanca: 2 }))
      .toBe('Importar 31 linhas: 28 fichas novas, 1 completa quem já existe, 2 sem mudança')
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 2, juntamNaPlanilha: 0, completam: 2, semMudanca: 2 }))
      .toBe('Importar 2 linhas: nenhuma ficha nova, 2 sem mudança')
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 5, juntamNaPlanilha: 1, completam: 2, semMudanca: 1 }))
      .toBe('Importar 5 linhas: 2 fichas novas, 1 completa quem já existe, 1 sem mudança, 1 linha junta com outra')
  })

  it('quem já existe: as que completam e as sem mudança, fora a desmarcada', async () => {
    const { contagemDeQuemJaExiste } = await import('@/lib/importacao/o-que-entra')
    const cruzados = [
      { numero: 2, nome: 'Ana', como: 'cpf' as const, semMudanca: true },
      { numero: 3, nome: 'Bia', como: 'cpf' as const },
      { numero: 4, nome: 'Marlene', como: 'telefone' as const, semMudanca: true },
    ]
    expect(contagemDeQuemJaExiste({ destino: 'clientes', cruzados, naoCompletar: new Set([4]) })).toEqual({ completam: 2, semMudanca: 1 })
    expect(contagemDeQuemJaExiste({ destino: 'clientes', cruzados, naoCompletar: new Set() })).toEqual({ completam: 3, semMudanca: 2 })
    expect(contagemDeQuemJaExiste({ destino: 'contatos', cruzados, naoCompletar: new Set([4]) })).toEqual({ completam: 3, semMudanca: 2 })
  })
})

// O "sem mudança" da prévia é a regra da importação: o mesmo cálculo, no servidor.
type Resultado = { data: unknown; error: null }
function adminFalso(responder: (tabela: string, ops: { op: string; args: unknown[] }[]) => unknown) {
  const construtor = (tabela: string, argsDoRpc?: unknown) => {
    const ops: { op: string; args: unknown[] }[] = argsDoRpc ? [{ op: 'rpc', args: [argsDoRpc] }] : []
    const b: Record<string, unknown> = {}
    for (const op of ['select', 'eq', 'in', 'is', 'limit', 'order', 'range', 'maybeSingle', 'single']) {
      b[op] = (...args: unknown[]) => { ops.push({ op, args }); return b }
    }
    b.then = (ok: (r: Resultado) => unknown) => Promise.resolve({ data: responder(tabela, ops), error: null }).then(ok)
    return b
  }
  return { from: (t: string) => construtor(t), rpc: (nome: string, args: unknown) => construtor(`rpc:${nome}`, args) }
}

describe('R82: o "sem mudança" da prévia, pela regra da importação', () => {
  const FICHAS = [
    { id: 'a1', tenant_id: 't', name: 'Ana', phone: '(48) 98888-0000', document: '52998224725', email: null, birth_date: null, tags: [], indicada_por: null, referred_by: null },
    { id: 'b1', tenant_id: 't', name: 'Bia', phone: '(48) 98888-1111', document: '11144477735', email: null, birth_date: null, tags: [], indicada_por: null, referred_by: null },
    { id: 'c1', tenant_id: 't', name: 'Carla', phone: '(48) 98888-2222', document: null, email: null, birth_date: null, tags: [], indicada_por: null, referred_by: 'Dora' },
    { id: 'e1', tenant_id: 't', name: 'Eva', phone: '(48) 98888-3333', document: null, email: null, birth_date: null, tags: [], indicada_por: null, referred_by: 'Ninguém' },
    { id: 'f1', tenant_id: 't', name: 'Fábia', phone: '(48) 98888-4444', document: null, email: null, birth_date: null, tags: ['VIP'], indicada_por: null, referred_by: null },
  ]
  const responder = (tabela: string, ops: { op: string; args: unknown[] }[]) => {
    if (tabela === 'clients') {
      const ids = ops.find(o => o.op === 'in')?.args[1] as string[]
      return FICHAS.filter(f => ids.includes(f.id))
    }
    if (tabela === 'rpc:fichas_pelo_nome') {
      const nome = (ops[0]!.args[0] as { p_nome: string }).p_nome
      return nome === 'Dora' ? [{ id: 'd1', name: 'Dora' }] : []
    }
    if (tabela === 'client_packages') return []
    throw new Error(`tabela inesperada: ${tabela}`)
  }

  it('clientes: só o vazio, a indicação que liga e o pacote que entra mudam a ficha', async () => {
    const { fatosDaPrevia } = await import('@/lib/importacao/processar')
    const admin = adminFalso(responder)
    const achados = [
      { numero: 2, id: 'a1' }, { numero: 3, id: 'b1' }, { numero: 4, id: 'c1' }, { numero: 5, id: 'e1' }, { numero: 6, id: 'f1' }, { numero: 7, id: 'f1' },
    ]
    const linhas = new Map<number, Record<string, unknown>>([
      // O nome e o telefone a ficha já tem: nada muda.
      [2, { name: 'Ana da Planilha', phone: '48977770000', document: '52998224725' }],
      // O e-mail está em branco na ficha: completa.
      [3, { name: 'Bia', document: '11144477735', email: 'bia@exemplo.com' }],
      // O "Indicado por" liga a UMA ficha de mesmo nome: muda.
      [4, { name: 'Carla', referred_by: 'Dora' }],
      // Nenhuma ficha com o nome: fica o texto que já estava, nada muda.
      [5, { name: 'Eva', referred_by: 'Ninguém' }],
      // A tag que a ficha já tem não muda nada; o pacote de antes, sim.
      [6, { name: 'Fábia', tags: ['VIP'] }],
      [7, { name: 'Fábia', pacote: ['33333333-3333-4333-8333-333333333333|10|2||'] }],
    ])
    // O servidor dá os fatos do banco; a prévia faz a conta da gravação (`mudancaNaFicha`).
    const fatos = await fatosDaPrevia(admin as never, 't', achados, linhas)
    const { semMudancaNaPrevia } = await import('@/lib/importacao/o-que-entra')
    const contar = (branchId: string | null) => [...semMudancaNaPrevia({
      prontas: [...linhas].map(([numero, dados]) => ({ numero, dados })), naoCompletar: new Set(),
      cruzados: achados.map(a => ({ ...a, como: 'telefone' as const })), ...fatos, branchId,
    })].sort((a, b) => a - b)
    // A 3 completa o e-mail; a 4 liga a indicação à Dora, que é uma ficha só; a 7 traz o pacote.
    // Ninguém se chama "Ninguém": a 5 não muda nada.
    expect(contar('u1')).toEqual([2, 5, 6])
    // Sem a unidade dos pacotes, o pacote não entra: a linha não muda nada.
    expect(contar(null)).toEqual([2, 5, 6, 7])
  })

  it('a importação e a prévia usam a mesma regra', () => {
    const processar = ler('lib/importacao/processar.ts')
    const gravarCliente = processar.slice(processar.indexOf('async function gravarCliente('), processar.indexOf('async function gravarContato('))
    expect(gravarCliente).toContain('mudancaNaFicha(')
    expect(gravarCliente).not.toContain('soOVazio(')
    const acao = ler('actions/importacao.ts')
    const cruzamento = acao.slice(acao.indexOf('export async function cruzamentoDaImportacao('), acao.indexOf('export interface AndamentoDaImportacao'))
    // Nos clientes, os fatos para a prévia fazer a conta da ficha (R82); nos
    // contatos, a conta do contato (R84: o Heitor, 03/12, "Igual à ficha:
    // \"sem mudança\" na prévia dos contatos (a proposta)").
    expect(cruzamento).toMatch(/if \(destino === 'clientes'\) fatos = await fatosDaPrevia\(/)
    const oQueEntra = ler('lib/importacao/o-que-entra.ts')
    expect(oQueEntra.slice(oQueEntra.indexOf('export function semMudancaNaPrevia('))).toContain('mudancaNaFicha(')
  })

  it('a tela manda os dados das linhas ao cruzamento e conta pela mesma conta', () => {
    const tela = ler('components/branch/importador-de-contatos.tsx')
    expect(tela).toMatch(/cruzamentoDaImportacao\(\{[^}]*branchId/)
    expect(tela).toContain('contagemDeQuemJaExiste(')
    expect(tela).toMatch(/textoDoBotaoDeImportar\(\{[^}]*semMudanca/)
    expect(tela).toContain('sem mudança na ficha de')
  })
})

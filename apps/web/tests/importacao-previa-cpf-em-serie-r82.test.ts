import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O destino que a prévia mostra é o da gravação, linha a linha (IM-12: o
 * destino de cada linha pela mesma conta do botão; R82, o Heitor, 03/12: "A
 * prévia diz \"sem mudança\", como o placar (a proposta)", e o que se grava não
 * muda). Pelo telefone, a gravação só acha a ficha SEM CPF
 * (`cliente_por_telefone`, `p_sem_cpf`: telefone de ficha com CPF pode ser de
 * outra pessoa — docs/regras/crm-inbox.md). Quando uma linha de cima preenche
 * o CPF da ficha, a linha seguinte sem CPF do mesmo telefone não a acha mais:
 * vira ficha nova, ou entra na ficha sem CPF desse telefone que uma linha de
 * cima criou. A prévia e o botão dizem isso.
 */

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')
const FONE = '48988880000'

type Pronta = { numero: number; dados: Record<string, unknown>; mesmoTelefone?: { numero: number; nome: string }; completaAFichaDaLinha?: { numero: number; nome: string } }
type Cruzado = { numero: number; nome: string; como: 'cpf' | 'telefone'; id: string }

async function contar(prontas: Pronta[], cruzados: Cruzado[] = [], fichas: Record<string, unknown> = {}) {
  const { contaDaPrevia } = await import('@/lib/importacao/o-que-entra')
  return contaDaPrevia({ prontas, cruzados, naoCompletar: new Set(), fichas: fichas as never, indicacoes: {}, branchId: null })
}
const semCpf = { preenchidos: ['name', 'phone'], tags: [], indicada: false, menor: null, pacotes: [] }

describe('a ficha que já existe ganha o CPF de uma linha de cima', () => {
  const cruzados: Cruzado[] = [
    { numero: 2, nome: 'Fábia', como: 'telefone', id: 'f1' },
    { numero: 3, nome: 'Fábia', como: 'telefone', id: 'f1' },
  ]
  const prontas: Pronta[] = [
    { numero: 2, dados: { name: 'Fábia', phone: FONE, document: '52998224725' } },
    { numero: 3, dados: { name: 'Fabi', phone: FONE } },
  ]

  it('a linha seguinte sem CPF do mesmo telefone vira ficha nova, e a prévia diz por quê', async () => {
    const conta = await contar(prontas, cruzados, { f1: semCpf })
    expect(conta.para.get(2)).toBe('rede')
    expect(conta.para.get(3)).toBe('nova')
    expect(conta.redirecionadas.get(3)).toEqual({ nova: true, deQuem: 'Fábia', linhaDoCpf: 2 })
    const { destinoDeCadaLinha, contagemDaPrevia, textoDoBotaoDeImportar } = await import('@/lib/importacao/o-que-entra')
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados, naoCompletar: new Set(), redirecionadas: conta.redirecionadas })
    expect(d.get(3)).toBe('ficha nova (a ficha de Fábia ganha o CPF da linha 2)')
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 2, ...contagemDaPrevia(conta) }))
      .toBe('Importar 2 linhas: 1 ficha nova, 1 completa quem já existe')
  })

  it('sem o CPF na linha de cima, a seguinte completa a ficha', async () => {
    const conta = await contar([{ ...prontas[0]!, dados: { name: 'Fábia', phone: FONE } }, prontas[1]!], cruzados, { f1: semCpf })
    expect(conta.para.get(3)).toBe('rede')
    expect(conta.redirecionadas.size).toBe(0)
  })
})

describe('a ficha que nasce na planilha ganha o CPF de uma linha de cima', () => {
  const prontas: Pronta[] = [
    { numero: 2, dados: { name: 'Ana', phone: FONE } },
    { numero: 3, dados: { name: 'Ana', phone: FONE, document: '52998224725' }, completaAFichaDaLinha: { numero: 2, nome: 'Ana' } },
    // Marcadas para juntar com a linha 2: a gravação não acha mais a ficha dela (já tem CPF).
    { numero: 4, dados: { name: 'Bia', phone: FONE }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
    { numero: 5, dados: { name: 'Carla', phone: FONE }, mesmoTelefone: { numero: 2, nome: 'Ana' } },
  ]

  it('a primeira vira ficha nova; a seguinte entra na ficha sem CPF que ela criou', async () => {
    const conta = await contar(prontas)
    expect([...conta.para]).toEqual([[2, 'nova'], [3, 'planilha'], [4, 'nova'], [5, 'planilha']])
    expect(conta.redirecionadas.get(4)).toEqual({ nova: true, deQuem: 'Ana', linhaDoCpf: 3 })
    expect(conta.redirecionadas.get(5)).toEqual({ linha: 4, nome: 'Bia' })
    // A Carla não traz nada que a ficha da Bia não tenha.
    expect([...conta.semMudanca]).toEqual([5])
    const { destinoDeCadaLinha, contagemDaPrevia, textoDoBotaoDeImportar } = await import('@/lib/importacao/o-que-entra')
    const d = destinoDeCadaLinha({
      destino: 'clientes', prontas, cruzados: [], naoCompletar: new Set(),
      juntasSemMudanca: new Set([5]), redirecionadas: conta.redirecionadas,
    })
    expect(d.get(4)).toBe('ficha nova (a ficha de Ana ganha o CPF da linha 3)')
    expect(d.get(5)).toBe('sem mudança na ficha da linha 4 · Bia (o mesmo telefone)')
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 4, ...contagemDaPrevia(conta) }))
      .toBe('Importar 4 linhas: 2 fichas novas, 1 sem mudança, 1 linha junta com outra')
  })
})

describe('a tela usa a conta', () => {
  it('o destino e o botão saem da conta da prévia', () => {
    const tela = ler('components/branch/importador-de-contatos.tsx')
    expect(tela).toContain('contaDaPrevia(')
    expect(tela).toContain('contagemDaPrevia(')
    expect(tela).toMatch(/redirecionadas/)
  })
})

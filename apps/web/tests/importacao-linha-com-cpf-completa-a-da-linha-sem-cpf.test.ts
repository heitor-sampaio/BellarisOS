import { describe, it, expect } from 'vitest'
import { marcarRepetidas, type LinhaValidada } from '@/lib/importacao/normalizar'
import { destinoDeCadaLinha, linhasQueJuntamNaPlanilha, textoDoBotaoDeImportar } from '@/lib/importacao/o-que-entra'

/**
 * Achado da 59ª (IM-12, "pela mesma conta do botão"; princípio 3): a linha 5
 * sem CPF e a linha 6 com CPF, o mesmo telefone e o mesmo nome. A prévia dizia
 * "ficha nova" nas duas e o botão contava 2 fichas novas, mas o servidor
 * (`gravarCliente`) não acha o CPF, procura a ficha SEM CPF do telefone, acha a
 * que a linha 5 acabou de criar e, com o nome casando, a completa: 1 nova e 1
 * completada. Decisão do Claude, 02/12: a prévia diz o que o servidor faz.
 */
const FONE = '5567999990011'
const CPF = '52998224725'
const linha = (numero: number, name: string, document?: string, phone = FONE): LinhaValidada =>
  ({ numero, dados: { name, phone, ...(document ? { document } : {}) }, erros: [] })

describe('a linha com CPF depois da linha sem CPF, no mesmo telefone', () => {
  it('com o mesmo nome, completa a ficha da linha anterior', () => {
    const r = marcarRepetidas('clientes', [linha(5, 'Ana Lima'), linha(6, 'ana  LIMA', CPF)])
    expect(r.map(l => l.erros)).toEqual([[], []])
    expect(r[1]!.completaAFichaDaLinha).toEqual({ numero: 5, nome: 'Ana Lima' })
    expect(r[1]!.mesmoTelefone).toBeUndefined()
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas: r, cruzados: [], naoCompletar: new Set() })
    expect(d.get(5)).toBe('ficha nova')
    expect(d.get(6)).toBe('completa a ficha da linha 5 · Ana Lima (o mesmo telefone)')
  })

  it('o botão conta a mesma coisa: 1 ficha nova e 1 linha que junta com outra', () => {
    const r = marcarRepetidas('clientes', [linha(5, 'Ana Lima'), linha(6, 'Ana Lima', CPF)])
    const juntam = linhasQueJuntamNaPlanilha('clientes', r, new Set(), new Set())
    expect(juntam).toEqual([6])
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 2, juntamNaPlanilha: juntam.length, completam: 0 }))
      .toBe('Importar 2 linhas: 1 ficha nova, 1 linha junta com outra')
  })

  it('completada, a ficha tem CPF: a próxima linha de outro CPF, mesmo com o nome, é outra ficha', () => {
    const r = marcarRepetidas('clientes', [linha(5, 'Ana Lima'), linha(6, 'Ana Lima', CPF), linha(7, 'Ana Lima', '16899535009')])
    expect(r[2]!.completaAFichaDaLinha).toBeUndefined()
    expect(r[2]!.mesmoTelefoneComCpf).toEqual({ numero: 6, nome: 'Ana Lima' })
  })

  it('com outro nome, ou com a linha com CPF primeiro, segue ficha nova', () => {
    const outroNome = marcarRepetidas('clientes', [linha(5, 'Ana Lima'), linha(6, 'Bia Lima', CPF)])
    expect(outroNome[1]!.completaAFichaDaLinha).toBeUndefined()
    const cpfPrimeiro = marcarRepetidas('clientes', [linha(5, 'Ana Lima', CPF), linha(6, 'Ana Lima')])
    expect(cpfPrimeiro[1]!.completaAFichaDaLinha).toBeUndefined()
    // A linha que já cruza com a rede é decidida pelo cruzamento.
    const r = marcarRepetidas('clientes', [linha(5, 'Ana Lima'), linha(6, 'Ana Lima', CPF)])
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas: r, cruzados: [{ numero: 6, nome: 'Ana L.', como: 'cpf' }], naoCompletar: new Set() })
    expect(d.get(6)).toBe('completa a ficha de Ana L. (o mesmo CPF)')
    expect(linhasQueJuntamNaPlanilha('clientes', r, new Set([6]), new Set())).toEqual([])
  })
})

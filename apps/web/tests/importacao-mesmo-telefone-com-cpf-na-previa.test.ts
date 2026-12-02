import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { marcarRepetidas, type LinhaValidada } from '@/lib/importacao/normalizar'
import { destinoDeCadaLinha, linhasQueJuntamNaPlanilha, linhasQueNaoJuntam, linhasDeOutroNomeQueJuntam } from '@/lib/importacao/o-que-entra'

/**
 * D5 da 59ª simulação (crm-inbox:IM-12, "a prévia diz … a linha que repete o
 * telefone de outra"): a Carmelita (linha 5) e a Dirce (linha 6) têm o mesmo
 * telefone e CPFs diferentes. Com CPF, a pessoa da planilha é o CPF
 * (`chaveDaPessoa`), a linha da Dirce não ganhava `mesmoTelefone` e a prévia
 * não dizia nada. Decisão do Claude 10 do relatório (02/12): sem a caixa
 * "Juntar" (dois CPFs são duas pessoas — CL-07, CL-08); a prévia diz o fato
 * da linha, e cada uma vira a sua ficha.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const FONE = '5567999990001'
const CPF_C = '52998224725'
const CPF_D = '16899535009'
const linha = (numero: number, name: string, document?: string, phone = FONE): LinhaValidada =>
  ({ numero, dados: { name, phone, ...(document ? { document } : {}) }, erros: [] })

describe('o mesmo telefone em duas linhas com CPFs diferentes', () => {
  it('a segunda diz de qual linha é o telefone, sem virar a escolha de juntar', () => {
    const r = marcarRepetidas('clientes', [linha(5, 'Carmelita Duarte', CPF_C), linha(6, 'Dirce Duarte', CPF_D)])
    expect(r.map(l => l.erros)).toEqual([[], []])
    expect(r[1]!.mesmoTelefoneComCpf).toEqual({ numero: 5, nome: 'Carmelita Duarte' })
    expect(r[1]!.mesmoTelefone).toBeUndefined()
    expect(r[0]!.mesmoTelefoneComCpf).toBeUndefined()
  })

  it('só com os dois CPFs: o mesmo CPF é a repetida, e a linha sem CPF segue a regra dela', () => {
    const r = marcarRepetidas('clientes', [
      linha(2, 'Ana', CPF_C), linha(3, 'Ana B', CPF_C),
      linha(4, 'Bia', undefined, '5567999990002'), linha(5, 'Cida', CPF_D, '5567999990002'),
    ])
    expect(r[1]!.erros).toEqual(['Repetida na planilha (igual à linha 2).'])
    expect(r[1]!.mesmoTelefoneComCpf).toBeUndefined()
    expect(r[3]!.mesmoTelefoneComCpf).toBeUndefined()
    // No contato, um telefone é uma pessoa (D-10): nada muda.
    const c = marcarRepetidas('contatos', [linha(5, 'Carmelita', CPF_C), linha(6, 'Dirce', CPF_D)])
    expect(c[1]!.mesmoTelefoneComCpf).toBeUndefined()
  })

  it('o destino é ficha nova, com a linha do telefone; o botão e as escolhas não mudam', () => {
    const prontas = marcarRepetidas('clientes', [linha(5, 'Carmelita Duarte', CPF_C), linha(6, 'Dirce Duarte', CPF_D)])
    const d = destinoDeCadaLinha({ destino: 'clientes', prontas, cruzados: [], naoCompletar: new Set() })
    expect(d.get(5)).toBe('ficha nova')
    expect(d.get(6)).toBe('ficha nova (o mesmo telefone da linha 5 · Carmelita Duarte)')
    expect(linhasQueJuntamNaPlanilha('clientes', prontas, new Set(), new Set())).toEqual([])
    const escolhas = { prontas, cruzados: [], escolhas: new Map<number, boolean>() }
    expect([...linhasQueNaoJuntam(escolhas)]).toEqual([])
    expect(linhasDeOutroNomeQueJuntam(escolhas)).toEqual([])
  })

  it('a prévia mostra o fato da linha, sem a caixa de juntar', () => {
    const tela = fonte('components/branch/importador-de-contatos.tsx')
    const i = tela.indexOf('data-mesmo-telefone-com-cpf')
    expect(i).toBeGreaterThan(-1)
    const bloco = tela.slice(i, tela.indexOf('</div>', i))
    expect(bloco).toContain('o telefone de outra linha, com outro CPF')
    expect(bloco).toContain('tem o mesmo telefone da linha')
    expect(bloco).not.toContain('checkbox')
  })
})

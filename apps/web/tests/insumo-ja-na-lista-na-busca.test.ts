import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buscaDeInsumo } from '@/lib/estoque/busca-de-insumo'

/**
 * Item 5 da montagem da Clínica Aurora (01/12): no atendimento da Hidratação
 * facial, "Adicionar insumo" → "Máscara" respondia "Nenhum insumo com
 * “Máscara”. O que falta se cadastra em Estoque." — e a "Máscara calmante
 * 500 g" existia, era insumo e já estava na lista do procedimento.
 *
 * A causa: a lista tem uma linha por produto, então a busca tira o que já está
 * nela (de propósito: a dose se ajusta na linha). O acento não era: "Máscara"
 * casa com "Máscara". A mensagem mandava cadastrar o que existe (princípio 3,
 * "o que a tela mostra é o que vale"). A busca diz que ele já está na lista.
 */
const mascara = { id: 'p1', name: 'Máscara calmante 500 g' }
const esfoliante = { id: 'p2', name: 'Esfoliante enzimático 200 ml' }
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

describe('a busca do "Adicionar insumo"', () => {
  it('o que já está na lista não se oferece de novo, e a busca diz que ele está lá', () => {
    const r = buscaDeInsumo([mascara, esfoliante], new Set(['p1']), 'Máscara')
    expect(r.achados).toEqual([])
    expect(r.jaNaLista).toEqual(['Máscara calmante 500 g'])
  })

  it('o que não está na lista se oferece, e nada se diz "já na lista"', () => {
    const r = buscaDeInsumo([mascara, esfoliante], new Set(), 'másc')
    expect(r.achados).toEqual([mascara])
    expect(r.jaNaLista).toEqual([])
  })

  it('o texto que não casa com nada: nem achado, nem "já na lista"', () => {
    const r = buscaDeInsumo([mascara, esfoliante], new Set(['p1']), 'ácido')
    expect(r.achados).toEqual([])
    expect(r.jaNaLista).toEqual([])
  })

  it('a tela diz "já está na lista" antes do "Nenhum insumo com…"', () => {
    const f = fonte('components/branch/appointment-session.tsx')
    const vazio = f.slice(f.indexOf('data-busca-de-insumo-vazia'), f.indexOf("'Todos os insumos já estão na lista.'"))
    expect(vazio).toMatch(/jaNaLista\.length > 0/)
    expect(vazio.indexOf('já está na lista')).toBeGreaterThan(-1)
    expect(vazio.indexOf('já está na lista')).toBeLessThan(vazio.indexOf('Nenhum insumo com'))
  })
})

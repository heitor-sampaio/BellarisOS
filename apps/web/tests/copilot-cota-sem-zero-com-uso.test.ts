import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { percentualDaCota, textoDoPercentualDaCota } from '@estetica-os/nucleo/lib/planos/recursos'
import { descreverUsoDoCopilot } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'

/**
 * Achado 9 da montagem da rede de demonstração (01/12; princípio 3): a aba
 * Assinatura dizia "0% da cota usada" com 239.997 de 30.000.000 tokens
 * (0,8%). O arredondamento para baixo do inteiro mostrava zero com uso real.
 * Abaixo de 10%, uma casa decimal (ainda para baixo: "100%" só esgotada);
 * com uso que nem chega a 0,1%, "menos de 0,1%".
 */
describe('textoDoPercentualDaCota', () => {
  it('com uso real, não diz 0%', () => {
    expect(textoDoPercentualDaCota(239_997, 30_000_000)).toBe('0,7%')
    expect(textoDoPercentualDaCota(10, 30_000_000)).toBe('menos de 0,1%')
  })
  it('sem uso é 0%; abaixo de 10% uma casa, dali em diante o inteiro, sempre para baixo', () => {
    expect(textoDoPercentualDaCota(0, 1000)).toBe('0%')
    expect(textoDoPercentualDaCota(95, 1000)).toBe('9,5%')
    expect(textoDoPercentualDaCota(50, 1000)).toBe('5%')
    expect(textoDoPercentualDaCota(125, 1000)).toBe('12%')
    expect(textoDoPercentualDaCota(996, 1000)).toBe('99%')
    expect(textoDoPercentualDaCota(1000, 1000)).toBe('100%')
    expect(textoDoPercentualDaCota(1500, 1000)).toBe('100%')
  })
  it('a conta é em inteiros: o ponto flutuante não tira um ponto (revisão de 01/12)', () => {
    // (8,7 mi / 30 mi) × 100 dá 28,999…96 em ponto flutuante, e o floor saía 28.
    expect(textoDoPercentualDaCota(8_700_000, 30_000_000)).toBe('29%')
    expect(textoDoPercentualDaCota(57, 100)).toBe('57%')
    // A casa decimal também: (7 / 100) × 1000 / 10 em inteiros.
    expect(textoDoPercentualDaCota(7, 100)).toBe('7%')
    expect(textoDoPercentualDaCota(29, 1000)).toBe('2,9%')
    expect(percentualDaCota(8_700_000, 30_000_000)).toBe(29)
    expect(percentualDaCota(57, 100)).toBe(57)
    expect(percentualDaCota(0, 100)).toBe(0)
    expect(percentualDaCota(100, 100)).toBe(100)
  })
  it('sem cota é null', () => {
    expect(textoDoPercentualDaCota(10, null)).toBeNull()
  })
})

describe('onde a cota aparece', () => {
  it('a tela do sistema ("Copilot este mês: …") usa o mesmo texto', () => {
    expect(descreverUsoDoCopilot({ tokens: 239_997, cota: 30_000_000, percentual: 0 }))
      .toBe('239.997 tokens · 0,7% da cota')
  })
  it('a aba Assinatura não escreve o inteiro arredondado', () => {
    const fonte = readFileSync(join(__dirname, '..', 'components', 'admin', 'settings-assinatura.tsx'), 'utf8')
    expect(fonte).not.toMatch(/\{copilot\.percentual\}% da cota usada/)
    expect(fonte).toMatch(/textoDoPercentualDaCota\(/)
  })
})

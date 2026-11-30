import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LotesVencendo, type LoteNoDashboard } from '@/components/shared/lotes-vencendo'

/**
 * "Lotes vencendo em 30 dias" nos dashboards da unidade e da rede (D5 da 51ª
 * simulação): ES-30 do catálogo — "até três lotes, depois 'e mais N'", como o
 * cartão "Validade em 30 dias" do Estoque (`linhasDaValidade`). O quadro listava
 * até cinco, e o que passava de cinco virava "+N mais".
 */

const AGORA = '2026-11-25T15:00:00Z'
const FUSO = 'America/Sao_Paulo'
const lote = (i: number): LoteNoDashboard => ({
  id: `l${i}`, produto: `Produto ${i}`, numero: `L${i}`, validade: '2026-12-10',
  quantidade: 1, embalagem: 'frasco', href: '#',
})
const quadro = (n: number) => renderToStaticMarkup(createElement(LotesVencendo, {
  agora: AGORA, fuso: FUSO, lotes: Array.from({ length: n }, (_, i) => lote(i + 1)),
}))

describe('o quadro de lotes vencendo do dashboard: até três, depois "e mais N" (D5 da 51ª, ES-30)', () => {
  it('com cinco lotes, mostra três e "e mais 2"', () => {
    const html = quadro(5)
    expect(html).toContain('Produto 1')
    expect(html).toContain('Produto 3')
    expect(html).not.toContain('Produto 4')
    expect(html).not.toContain('Produto 5')
    expect(html).toContain('e mais 2')
  })
  it('o número do cabeçalho segue sendo o total', () => {
    expect(quadro(5)).toMatch(/>5<\/span>/)
  })
  it('com três lotes, mostra os três, sem "e mais"', () => {
    const html = quadro(3)
    expect(html).toContain('Produto 3')
    expect(html).not.toContain('e mais')
  })
  it('com sete, "e mais 4" (não "+N mais")', () => {
    const html = quadro(7)
    expect(html).toContain('e mais 4')
    expect(html).not.toMatch(/\+\d+ mais/)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { montarBarras, geometriaDasBarras } from '@/lib/financeiro/barras'

/**
 * D7 da 45ª simulação (Time E, `/admin`, Financeiro → Resumo): a "Evolução
 * financeira" ficava em branco em todos os recortes com R$ 1.410 no dia
 * (princípio 3). A série estava certa (metrics_series: R$ 1.410 na fatia das
 * 19h) e `montarBarras` a punha no lugar (19h, 28/11); o que sumia era o
 * DESENHO: o gráfico tinha largura fixa (26 px por grupo — 624 px no "Hoje",
 * 780 no mês) e rolava de lado dentro do cartão de ~450 px, a partir do
 * começo. O dia de hoje (o fim da série) ficava fora da vista, e o começo, à
 * vista, vazio. As barras cabem na largura do cartão.
 */
describe('a evolução financeira cabe no cartão', () => {
  const ultimaPonta = (g: ReturnType<typeof geometriaDasBarras>, n: number) =>
    g.x(n - 1) + g.larguraDaBarra * 2 + g.vao

  it('o "Hoje" (24 horas) num cartão de 450 px: a barra das 19h está dentro dele', () => {
    const barras = montarBarras([{ bucket: '2026-11-28T22:00:00+00:00', revenue: 1410, expenses: 0 }],
      'today', '2026-11-28T03:00:00.000Z', new Date('2026-11-29T01:00:00Z'))
    const i = barras.findIndex(b => b.income === 1410)
    expect(i).toBe(19)
    const g = geometriaDasBarras(barras.length, 450)
    expect(g.largura).toBe(450)
    expect(g.x(i) + g.larguraDaBarra).toBeLessThanOrEqual(450)
    expect(ultimaPonta(g, barras.length)).toBeLessThanOrEqual(450)
  })

  it('o mês (30 dias) e os 90 dias cabem, cada grupo com barra visível', () => {
    for (const n of [30, 13, 7, 1]) {
      const g = geometriaDasBarras(n, 450)
      expect(ultimaPonta(g, n), `${n} grupos`).toBeLessThanOrEqual(450)
      expect(g.larguraDaBarra, `${n} grupos`).toBeGreaterThan(0)
    }
  })

  it('o rótulo do eixo não se atropela: no máximo um a cada 28 px', () => {
    const g = geometriaDasBarras(30, 450)
    const mostrados = Array.from({ length: 30 }, (_, i) => i).filter(g.mostraRotulo)
    expect(mostrados.length).toBeLessThanOrEqual(Math.floor(450 / 28))
    // O último (hoje) sempre tem rótulo.
    expect(g.mostraRotulo(29)).toBe(true)
  })

  it('o gráfico mede o cartão e não rola de lado', () => {
    const tela = readFileSync(join(__dirname, '..', 'components', 'shared', 'detalhes-do-periodo.tsx'), 'utf8')
    const grafico = tela.slice(tela.indexOf('function EvolutionChart'), tela.indexOf('// --- Payment Method Donut'))
    expect(grafico).toContain('geometriaDasBarras(')
    expect(grafico).not.toMatch(/overflowX:\s*'auto'/)
  })
})

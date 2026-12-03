import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { KpiCard } from '@/components/admin/admin-financial-view'

/**
 * Simulação da janela de Fernando de Noronha: no Financeiro da rede
 * (`/admin/financeiro?period=today` e `?period=month`), sem receita nem despesa
 * no período anterior, os cartões não diziam nada da comparação. O Financeiro
 * da unidade e o dashboard da rede diziam "sem dados anteriores (ontem até
 * 00:06 · Horário de Fernando de Noronha)".
 *
 * PI-01 (`docs/catalogo/indicadores.md`): o comparativo diz com o que compara,
 * também no Financeiro. PI-02 / §13.1: sem base, "sem dados anteriores".
 */
const texto = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const ROTULO = 'ontem até 00:06 · Horário de Fernando de Noronha'
const cartao = (extra: Record<string, unknown>) =>
  createElement(KpiCard, { label: 'Receita total', value: 'R$ 180,00', icon: null, comparadoCom: ROTULO, ...extra })

describe('PI-01/PI-02: o cartão do Financeiro da rede diz a comparação', () => {
  it('sem base no período anterior (variação nula), diz "sem dados anteriores" com o rótulo', () => {
    expect(texto(cartao({ delta: null }))).toContain(`sem dados anteriores (${ROTULO})`)
  })

  it('no cartão de destaque (rosé) também', () => {
    expect(texto(cartao({ delta: null, brand: true }))).toContain(`sem dados anteriores (${ROTULO})`)
  })

  it('com base, a variação e o rótulo', () => {
    const t = texto(cartao({ delta: { pct: 12, up: true } }))
    expect(t).toContain(`12,0% vs. ${ROTULO}`)
    expect(t).not.toContain('sem dados anteriores')
  })

  it('o cartão que não compara (sem `delta`) não diz nada da comparação', () => {
    const t = texto(cartao({}))
    expect(t).not.toContain('sem dados anteriores')
    expect(t).not.toContain(' vs. ')
  })
})

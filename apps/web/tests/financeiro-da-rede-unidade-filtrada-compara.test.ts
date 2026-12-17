import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  usePathname: () => '/admin/financeiro',
  useSearchParams: () => new URLSearchParams(),
}))

import { AdminFinancialView } from '@/components/admin/admin-financial-view'

/**
 * PI-01 (`docs/catalogo/indicadores.md`): o comparativo diz com o que compara,
 * também no Financeiro. Com uma unidade filtrada (`/admin/financeiro?unidade=X`),
 * os cartões de receita e despesas não comparavam com nada: a página só tinha
 * o anterior da REDE. Agora cada unidade leva o anterior dela (getByBranch do
 * período anterior), e o cartão diz a variação ou "sem dados anteriores (…)".
 */
const texto = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const ROTULO = 'ontem até 10:00'
const CONTA = { lucro: 0, margemPct: null, despesaOperacional: 0, insumoConsumido: 0, taxasDaMaquininha: 0, comissoes: 0 }
const OPERADORA = { aReceber: 0, aReceberBruto: 0, recebido: 0, emAberto: 0, emAbertoBruto: 0, proximo: null }

function tela(unidade: { prevRevenue: number; prevExpenses: number }) {
  const html = texto(createElement(AdminFinancialView, {
    period: 'today', periodLabel: 'Hoje', comparadoCom: ROTULO, fusoDoRecorte: 'America/Sao_Paulo',
    totalRevenue: 300, totalExpenses: 20, totalResult: 280, totalConta: CONTA, totalCommissions: 0,
    totalAReceber: 0, totalAReceberEmAberto: 0, totalAPagar: 0,
    aReceberDaOperadora: { total: OPERADORA, porUnidade: {} }, parcelasDaOperadora: [],
    totalMovimentacoes: 0,
    // A rede tinha base; a unidade filtrada é que diz a dela.
    prevRevenue: 999, prevExpenses: 999,
    branchStats: [
      { id: 'u1', name: 'Centro', slug: 'centro', revenue: 180, expenses: 5, result: 121, conta: CONTA,
        commissions: 0, aReceber: 0, aPagar: 0, txCount: 0, ...unidade },
      { id: 'u2', name: 'Praia', slug: 'praia', revenue: 120, expenses: 15, result: 105, conta: CONTA,
        commissions: 0, aReceber: 0, aPagar: 0, txCount: 0, prevRevenue: 999, prevExpenses: 999 },
    ],
    transactions: [], branchSlugMap: { u1: 'centro', u2: 'praia' },
    branches: [{ id: 'u1', name: 'Centro', slug: 'centro' }, { id: 'u2', name: 'Praia', slug: 'praia' }],
    unidadeInicial: 'u1', aba: 'resumo', comComissoes: false,
  } as Parameters<typeof AdminFinancialView>[0]))
  const cartao = (rotulo: string) => html.slice(html.indexOf(rotulo), html.indexOf(rotulo) + 200)
  return { receita: cartao('Receita bruta da unidade'), despesas: cartao('Despesas pagas da unidade') }
}

describe('PI-01: o Financeiro da rede com uma unidade filtrada compara com o anterior DELA', () => {
  it('sem nada no anterior da unidade, "sem dados anteriores (…)"', () => {
    const { receita, despesas } = tela({ prevRevenue: 0, prevExpenses: 0 })
    expect(receita).toContain(`sem dados anteriores (${ROTULO})`)
    expect(despesas).toContain(`sem dados anteriores (${ROTULO})`)
  })

  it('com o anterior da unidade, a variação sobre ele (não sobre o da rede)', () => {
    const { receita, despesas } = tela({ prevRevenue: 120, prevExpenses: 10 })
    expect(receita).toContain(`50,0% vs. ${ROTULO}`)
    expect(despesas).toContain(`50,0% vs. ${ROTULO}`)
  })
})

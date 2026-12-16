import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  usePathname: () => '/admin/financeiro',
  useSearchParams: () => new URLSearchParams(),
}))

import { AdminFinancialView } from '@/components/admin/admin-financial-view'
import { FinancialHub } from '@/components/branch/financial-hub'
import * as periodo from '@/lib/metrics/period'

/**
 * Conferência 2, Indicadores (PI-05, PI-01). No Financeiro:
 * - o "A pagar" compara o período inteiro com o anterior INTEIRO, e o rótulo
 *   dizia "até 10:00", que é o dos cartões do caixa; no portal da rede ele não
 *   comparava com nada;
 * - o "A receber em aberto", o "A receber da operadora" (saldos) e o ticket
 *   (sem o anterior carregado) diziam "sem dados anteriores", como se a conta
 *   tivesse sido feita e não houvesse nada.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const texto = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(el).replace(/<\/?(p|span|strong|a|svg|path|line|circle|polyline|rect|polygon)[^>]*>/g, ' ')
const cartaoDe = (html: string, chave: string) => {
  const i = html.indexOf(`data-kpi="${chave}"`)
  expect(i, `o cartão ${chave}`).toBeGreaterThan(-1)
  return html.slice(i, i + 1200).split('class="card"')[0]!.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

const DECORRIDO = 'ontem até 10:00'
const INTEIRO = 'ontem'
const EM_ABERTO = { aReceber: 500, aPagar: 300, aReceberVence: 500, aReceberSemVencimento: 0, proximoAReceber: null, proximoAPagar: null }
const OPERADORA = { aReceber: 10, aReceberBruto: 10, recebido: 0, emAberto: 90, emAbertoBruto: 90, proximo: null }
const ESTOQUE = { compraDeEstoque: 0, insumoConsumido: 0, despesaDeComissoes: 0 }
const TOTAIS = { revenueCash: 100, revenuePending: 0, expensesCash: 0, serviceRevenue: 100, appointmentsCompleted: 1, appointmentsCharged: 1 }

describe('o rótulo do anterior inteiro', () => {
  it('diz o período de antes sem o "até" do relógio', () => {
    const f = (periodo as unknown as { rotuloDoAnteriorInteiro?: (p: periodo.ResolvedPeriod, tz: string, agora: Date) => string | null }).rotuloDoAnteriorInteiro
    expect(f, 'rotuloDoAnteriorInteiro').toBeTypeOf('function')
    const agora = new Date('2026-12-16T13:00:00.000Z')
    const de = (k: string) => f!(periodo.resolvePeriod(k, undefined, undefined, agora), 'America/Sao_Paulo', agora)
    expect(de('today')).toBe('ontem')
    expect(de('month')).toBe('01/11 a 30/11')
  })
})

describe('o Financeiro da unidade', () => {
  const hub = () => texto(createElement(FinancialHub, {
    totais: TOTAIS, totaisAnteriores: TOTAIS, composicao: { formas: [], categorias: [], receitas: [], despesas: [] },
    ticketMedio: 100, clientesQuePagaram: 1, estoqueNoResultado: ESTOQUE, estoqueNoResultadoAnterior: ESTOQUE,
    aReceberEmAberto: 500, aReceberDaOperadora: OPERADORA, parcelasDaOperadora: [], branchId: 'u1', branchName: 'Centro', slug: 'centro',
    period: 'today', periodLabel: 'Hoje', comparadoCom: DECORRIDO, comparadoComInteiro: INTEIRO, fusoDoRecorte: 'America/Sao_Paulo',
    periodStart: '2026-12-16T03:00:00.000Z', transactions: [], serie: [], emAberto: EM_ABERTO, emAbertoAnterior: { ...EM_ABERTO, aPagar: 200 },
    commissions: [], canReverse: false, canWrite: false, canPay: false, aba: 'resumo', comComissoes: false,
  } as unknown as Parameters<typeof FinancialHub>[0]))

  it('o A receber e o da operadora são saldos: sem linha de comparação', () => {
    const html = hub()
    expect(cartaoDe(html, 'a-receber')).not.toContain('sem dados anteriores')
    expect(cartaoDe(html, 'a-receber-operadora')).not.toContain('sem dados anteriores')
  })
  it('o ticket médio não diz que falta o anterior', () => {
    const html = hub().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const i = html.indexOf('Ticket médio')
    expect(html.slice(i, i + 120)).not.toContain('sem dados anteriores')
  })
  it('o A pagar diz o anterior inteiro', () => {
    expect(cartaoDe(hub(), 'a-pagar')).toMatch(/50,0% vs ontem(?! até)/)
  })
  it('a página passa o rótulo do anterior inteiro', () => {
    expect(fonte('app/[slug]/financeiro/page.tsx')).toContain('comparadoComInteiro={rotuloDoAnteriorInteiro(periodo, fuso, agora)}')
  })
})

describe('o Financeiro da rede', () => {
  const CONTA = { lucro: 0, margemPct: null, despesaOperacional: 0, insumoConsumido: 0, taxasDaMaquininha: 0, comissoes: 0 }
  const unidade = (id: string, prevAPagar: number) => ({
    id, name: id, slug: id, revenue: 0, expenses: 0, prevRevenue: 0, prevExpenses: 0, result: 0, conta: CONTA,
    commissions: 0, aReceber: 0, aPagar: 150, prevAPagar, txCount: 0,
  })
  const tela = (unidadeInicial: string) => texto(createElement(AdminFinancialView, {
    period: 'today', periodLabel: 'Hoje', comparadoCom: DECORRIDO, comparadoComInteiro: INTEIRO, fusoDoRecorte: 'America/Sao_Paulo',
    totalRevenue: 0, totalExpenses: 0, totalResult: 0, totalConta: CONTA, totalCommissions: 0,
    totalAReceber: 0, totalAReceberEmAberto: 0, totalAPagar: 300, prevAPagar: 200,
    aReceberDaOperadora: { total: OPERADORA, porUnidade: {} }, parcelasDaOperadora: [], totalMovimentacoes: 0, prevRevenue: 0, prevExpenses: 0,
    branchStats: [unidade('u1', 100), unidade('u2', 0)], transactions: [], branchSlugMap: { u1: 'u1', u2: 'u2' },
    branches: [{ id: 'u1', name: 'u1', slug: 'u1' }, { id: 'u2', name: 'u2', slug: 'u2' }],
    unidadeInicial, aba: 'resumo', comComissoes: false,
  } as unknown as Parameters<typeof AdminFinancialView>[0]))

  it('o A pagar compara com o anterior inteiro, o da rede e o da unidade filtrada', () => {
    expect(cartaoDe(tela(''), 'a-pagar')).toMatch(/50,0% vs\. ontem(?! até)/)
    expect(cartaoDe(tela('u1'), 'a-pagar')).toMatch(/50,0% vs\. ontem(?! até)/)
    expect(cartaoDe(tela('u2'), 'a-pagar')).toMatch(/sem dados anteriores \(ontem\)/)
  })
  it('a página lê o anterior até o FIM do período anterior', () => {
    const s = fonte('app/admin/financeiro/page.tsx')
    expect(s).toMatch(/getEmAberto\(\{[^}]*from: prevStart, to: prevFullTo/)
    expect(s).toContain('comparadoComInteiro={rotuloDoAnteriorInteiro(periodo, fuso, agora)}')
  })
})

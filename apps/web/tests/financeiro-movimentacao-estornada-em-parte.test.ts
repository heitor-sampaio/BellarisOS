import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { linhaDaMovimentacao } from '@/lib/financeiro/notas-do-lancamento'

/**
 * R69 (o Heitor, 30/11: "O valor de antes, com o estorno ligado (a
 * proposta)"): nas Movimentações, a venda de crédito de R$ 100 estornada em
 * R$ 30 mostrava a linha da venda com R$ 70 e "Pago R$ 100,00 · R$ 30,00
 * estornados", e mais a linha do estorno de R$ 30 — quem lia descontava duas
 * vezes. A linha da venda mostra o valor de ANTES (R$ 100) com "R$ 30,00
 * estornados em DD/MM", e a linha do estorno (− R$ 30) é a que tira: as
 * linhas somam o que entrou e saiu do caixa. Só a tela muda; nada gravado.
 */
const venda = { type: 'INCOME', amount: 70, is_paid: true, valor_antes_do_estorno: 100 }
const br = (s: string | null) => (s ?? '').replace(/ /g, ' ')

describe('a linha da venda estornada em parte', () => {
  it('o valor de antes, com o estornado e o dia do estorno', () => {
    const l = linhaDaMovimentacao(venda, 0, [{ valor: 30, dia: '30/11' }])
    expect(l.valor).toBe(100)
    expect(br(l.nota)).toBe('R$ 30,00 estornados em 30/11')
  })
  it('dois estornos em dias diferentes: cada um no seu dia; no mesmo dia, somados', () => {
    expect(br(linhaDaMovimentacao(venda, 0, [{ valor: 10, dia: '30/11' }, { valor: 20, dia: '28/11' }]).nota))
      .toBe('R$ 20,00 estornados em 28/11 · R$ 10,00 estornados em 30/11')
    expect(br(linhaDaMovimentacao(venda, 0, [{ valor: 10, dia: '30/11' }, { valor: 20, dia: '30/11' }]).nota))
      .toBe('R$ 30,00 estornados em 30/11')
  })
  it('com a parte que virou crédito interno', () => {
    expect(br(linhaDaMovimentacao(venda, 50, [{ valor: 30, dia: '30/11' }]).nota))
      .toBe('R$ 30,00 estornados em 30/11 · R$ 50,00 em crédito interno')
  })
  it('sem o estorno ligado (os dias não fecham com o estornado): o estornado, sem dia — nunca um dia chutado', () => {
    const l = linhaDaMovimentacao(venda, 0, [])
    expect(l.valor).toBe(100)
    expect(br(l.nota)).toBe('R$ 30,00 estornados')
  })
  it('sem estorno: o valor dele, e a nota da devolução em crédito como era (EX-11)', () => {
    const pago = { type: 'INCOME', amount: 180, is_paid: true }
    expect(linhaDaMovimentacao(pago, 90, [])).toEqual({ valor: 180, nota: expect.stringMatching(/^Pago R\$\s180,00 · R\$\s90,00 em crédito interno$/) })
    expect(linhaDaMovimentacao(pago, 0, [])).toEqual({ valor: 180, nota: null })
  })
  it('o estornado inteiro segue como era', () => {
    expect(linhaDaMovimentacao({ ...venda, notes: 'Estornada' }, 0, [{ valor: 30, dia: '30/11' }])).toEqual({ valor: 70, nota: null })
  })
})

describe('as telas das Movimentações', () => {
  const ler = (c: string) => readFileSync(join(__dirname, '..', c), 'utf8')
  it('os dois Financeiros montam a linha com o dia dos estornos ligados', () => {
    for (const p of ['app/[slug]/financeiro/page.tsx', 'app/admin/financeiro/page.tsx']) {
      expect(ler(p)).toMatch(/estornosDosLancamentos\(/)
      expect(ler(p)).toMatch(/linhaDaMovimentacao\(/)
      expect(ler(p)).toMatch(/valor_na_lista: /)
    }
  })
  it('a lista mostra o valor da linha (o de antes), não o que ficou', () => {
    expect(ler('components/branch/financial-table.tsx')).toMatch(/fmtBRL\(tx\.valor_na_lista \?\? tx\.amount\)/)
    expect(ler('components/admin/admin-financial-view.tsx')).toMatch(/fmtBRL\(t\.valor_na_lista \?\? t\.amount\)/)
  })
})

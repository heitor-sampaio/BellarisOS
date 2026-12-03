import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A revisão da A5 da 66ª (princípio 3; a razão da vendas-financeiro:EX-11,
 * "quem lê não desconta duas vezes"). A parcela recebida em várias formas é
 * uma linha na ficha (`juntarAsFormasDaParcela`), e ficava de fora da A5: com
 * o Pix estornado em parte, a linha somava o que sobrou de cada forma
 * (R$ 180,00 + R$ 100,00) e a linha do estorno (−R$ 120,00) aparecia embaixo,
 * descontando duas vezes. Como na linha de uma forma só (`valorDaLinhaDaFicha`,
 * `linhaDaMovimentacao`), o valor mostrado soma o valor de ANTES do estorno de
 * cada forma, com a nota do estornado. As ações (o estorno e o recibo de cada
 * forma) seguem com o valor que ficou.
 */

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/db', () => ({ lerTodas: async () => [], ler: async () => null }))

const WEB = join(__dirname, '..')
const sp = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ')

const formas = [
  { id: 'pix', forma: 'PIX', vezes: null, valor: 180 },
  { id: 'din', forma: 'CASH', vezes: null, valor: 100 },
]
const lancamentos = {
  pix: { type: 'INCOME', amount: 180, is_paid: true, notes: null, payment_method: 'PIX', valor_antes_do_estorno: 300 },
  din: { type: 'INCOME', amount: 100, is_paid: true, notes: null, payment_method: 'CASH', valor_antes_do_estorno: null },
}

describe('a parcela em várias formas estornada em parte, na ficha, não desconta duas vezes', () => {
  it('o valor soma o de antes de cada forma, com a nota do estornado', async () => {
    const { valorDaParcelaEmFormasNaFicha } = await import('@/lib/clientes/financeiro-da-ficha')
    const l = valorDaParcelaEmFormasNaFicha(formas, lancamentos, {}, { pix: [{ valor: 120, dia: '03/12', quando: '2026-12-03T15:00:00Z' }] })
    expect(l.valorNaLista).toBe(400)
    expect(sp(l.estornoParcial)).toBe('Pix: R$ 120,00 estornados em 03/12')
    // O texto das formas fala o mesmo valor da linha; a ação de cada forma segue com o que ficou.
    expect(l.formasParaOTexto.map(f => f.valor)).toEqual([300, 100])
  })
  it('sem estorno, a soma das formas e nada embaixo', async () => {
    const { valorDaParcelaEmFormasNaFicha } = await import('@/lib/clientes/financeiro-da-ficha')
    const l = valorDaParcelaEmFormasNaFicha(formas, { ...lancamentos, pix: { ...lancamentos.pix, valor_antes_do_estorno: null } }, {}, {})
    expect(l.valorNaLista).toBe(280)
    expect(l.estornoParcial).toBeNull()
    expect(l.formasParaOTexto.map(f => f.valor)).toEqual([180, 100])
  })
  it('a ficha usa a soma de antes também na parcela em formas (não a deixa de fora)', () => {
    const f = readFileSync(join(WEB, 'lib/clientes/financeiro-da-ficha.ts'), 'utf8')
    expect(f).toMatch(/valorDaParcelaEmFormasNaFicha\(/)
    expect(f).not.toMatch(/l\.formasDaParcela \? \{\} :/)
  })
})

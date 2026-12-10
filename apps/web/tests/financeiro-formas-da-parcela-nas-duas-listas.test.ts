import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { juntarAsFormasDaParcela } from '@/lib/financeiro/formas-da-parcela'

/**
 * CR-07: "Nas listas (o Financeiro, a ficha e o plano, na equipe e no app), as
 * formas de uma mesma parcela aparecem numa linha só, com o total e as formas
 * ('Pix R$ 400,00 + Dinheiro R$ 200,00'); o recibo e o estorno continuam por
 * forma ('Estornar (Pix)'), e na planilha cada forma tem a sua linha, marcada
 * '(forma 1 de 2)'."
 *
 * A lista da unidade juntava, mas o valor da linha era o `valor_na_lista` da
 * PRIMEIRA forma (o valor de antes do estorno parcial, R69): "+R$ 50,00" numa
 * parcela de R$ 75,00. O Financeiro da rede nem juntava (duas linhas), e o CSV
 * dele saía sem "(forma 1 de 2)".
 */

const base = {
  type: 'INCOME', is_paid: true, paid_at: '2026-12-10T22:10:00Z', created_at: '2026-12-10T22:00:00Z',
  notes: null, category: 'Pacote', description: 'Drenagem — parcela 1/2', parcela_numero: 1, parcela_total: 2,
}

describe('o valor da linha junta é o total das formas', () => {
  it('soma o valor da lista de cada forma (não fica o da primeira)', () => {
    const [junta, ...resto] = juntarAsFormasDaParcela([
      { ...base, id: 'a', amount: 50, payment_method: 'PIX', valor_na_lista: 50 },
      { ...base, id: 'b', amount: 25, payment_method: 'CASH', valor_na_lista: 25 },
    ])
    expect(resto).toEqual([])
    expect(junta!.amount).toBe(75)
    expect(junta!.valor_na_lista).toBe(75)
  })
  it('sem valor da lista, segue sem (a ficha, o plano, o app)', () => {
    const [junta] = juntarAsFormasDaParcela([
      { ...base, id: 'a', amount: 50, payment_method: 'PIX' },
      { ...base, id: 'b', amount: 25, payment_method: 'CASH' },
    ])
    expect(junta!.amount).toBe(75)
    expect('valor_na_lista' in junta!).toBe(false)
  })
})

describe('o Financeiro da rede: uma linha por parcela, e o CSV marca a forma', () => {
  const rede = readFileSync(path.resolve(__dirname, '../components/admin/admin-financial-view.tsx'), 'utf8')
  it('a lista junta as formas e mostra o texto delas', () => {
    expect(rede).toContain('juntarAsFormasDaParcela(visibleTxs)')
    expect(rede).toContain('formasDaParcelaEmTexto(t.formasDaParcela)')
  })
  it('o recibo e o estorno seguem por forma', () => {
    expect(rede).toMatch(/aria-label=\{`Estornar \(\$\{rotulo\}\)`\}/)
    expect(rede).toMatch(/aria-label=\{`Recibo \(\$\{rotulo\}\)`\}/)
  })
  it('o CSV: uma linha por forma, com "(forma 1 de 2)"', () => {
    expect(rede).toContain('posicaoNaParcela(visibleTxs)')
  })
})

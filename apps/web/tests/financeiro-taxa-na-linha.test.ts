import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDaTaxaDoLancamento } from '@/lib/financeiro/taxa-do-lancamento'

/**
 * A12 da 45ª simulação (Time D, objetivos F2 e F5): a taxa do dia aparecia só
 * como total ("Taxas da maquininha no período"), e quem conferia não achava a
 * de cada recebimento (princípio 3: o que a tela mostra é o que vale na
 * conta). A taxa de cada lançamento — a que ele guardou (MQ-14), do banco
 * (`metrics_caixa_dos_lancamentos`), o débito e o Pix inclusive — vai na
 * própria linha das Movimentações, embaixo do valor. Na linha do estorno, a
 * taxa que volta, com o sinal.
 */
const sp = (s: string | null) => s?.replace(/[  ]/g, ' ') ?? null
const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8')

describe('a taxa de cada lançamento na linha', () => {
  it('com taxa: "Taxa R$ 2,72"; no estorno, com o sinal', () => {
    expect(sp(textoDaTaxaDoLancamento(2.72))).toBe('Taxa R$ 2,72')
    expect(sp(textoDaTaxaDoLancamento(-2.72))).toBe('Taxa −R$ 2,72')
  })
  it('sem taxa (zero, ou o lançamento que não tem: em aberto, crédito interno), nada', () => {
    expect(textoDaTaxaDoLancamento(0)).toBeNull()
    expect(textoDaTaxaDoLancamento(null)).toBeNull()
    expect(textoDaTaxaDoLancamento(undefined)).toBeNull()
  })
  it('as Movimentações da unidade e as da rede mostram a taxa na célula do valor', () => {
    for (const arquivo of ['components/branch/financial-table.tsx', 'components/admin/admin-financial-view.tsx']) {
      const tela = ler(arquivo)
      const valor = tela.slice(tela.indexOf('data-label="Valor"'), tela.indexOf('</td>', tela.indexOf('data-label="Valor"')))
      expect(valor, arquivo).toContain('data-taxa-do-lancamento')
      expect(valor, arquivo).toContain('textoDaTaxaDoLancamento(')
    }
  })
})

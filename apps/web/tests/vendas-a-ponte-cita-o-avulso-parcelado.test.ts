import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A4 da 50ª simulação (VE-03: o parcelado — o cartão em várias vezes, a
 * entrada + parcelas e o crediário — é UMA venda e entra inteiro no dia da
 * primeira parcela paga, de qualquer tipo; princípio 3). A dica do "Total
 * vendido" dizia o pacote, o pré-pago e o plano parcelados, e o atendimento
 * avulso no Crediário, que também entra inteiro, ficava de fora. A dica que já
 * existe fica completa — nenhum texto novo.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('a dica do Total vendido cita o atendimento avulso parcelado', () => {
  it('o atendimento avulso entra na lista do que entra inteiro', () => {
    const t = fonte('components/admin/reports-bi-view.tsx').replace(/\r/g, '').replace(/\s+/g, ' ')
    const ponte = t.slice(t.indexOf('data-ponte-vendas-caixa'), t.indexOf('</span>', t.indexOf('data-ponte-vendas-caixa')))
    expect(ponte).toContain('o atendimento avulso, o pacote, o pré-pago e o plano parcelados entram aqui inteiros, no dia da primeira parcela paga')
  })
})

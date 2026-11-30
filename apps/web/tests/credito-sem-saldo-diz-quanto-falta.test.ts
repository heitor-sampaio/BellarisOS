import { describe, it, expect } from 'vitest'
import { textoDoSaldoDoCredito } from '@/lib/creditos/saldo-na-tela'

/**
 * A5 da 52ª simulação (CI-04 do catálogo de Vendas e financeiro: "Escolhido o
 * crédito interno, a tela de cobrança diz o saldo e quanto sobra depois (ou
 * quanto falta, se não cobre)"; princípio 3): a cliente SEM saldo lia só "A
 * cliente não tem crédito interno", sem o quanto falta.
 */

const br = (s: string | null) => (s ?? '').replace(/ /g, ' ')

describe('A5 da 52ª: sem saldo, o texto diz o saldo e quanto falta', () => {
  it('saldo zero: R$ 0,00 e o valor inteiro que falta', () => {
    const t = textoDoSaldoDoCredito(0, 150)
    expect(t.cobre).toBe(false)
    expect(br(t.texto)).toBe('Crédito interno: R$ 0,00 — não cobre R$ 150,00 (faltam R$ 150,00).')
  })
  it('saldo menor: o saldo, o pagamento e o que falta', () => {
    expect(br(textoDoSaldoDoCredito(100, 150).texto)).toBe('Crédito interno: R$ 100,00 — não cobre R$ 150,00 (faltam R$ 50,00).')
  })
})

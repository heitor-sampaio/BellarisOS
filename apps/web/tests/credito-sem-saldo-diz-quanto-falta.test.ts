import { describe, it, expect } from 'vitest'
import { textoDoSaldoDoCredito } from '@/lib/creditos/saldo-na-tela'

/**
 * A5 da 52ª simulação (CI-04 do catálogo de Vendas e financeiro; princípio 3):
 * a cliente SEM saldo lia só "A cliente não tem crédito interno". Mudou pela
 * R68 (o Heitor, 30/11: "Botão desligado, frase 'Crédito insuficiente'"): sem
 * saldo, ou com saldo menor, a frase é uma só — "Crédito insuficiente" — e o
 * botão de receber fica desligado (`tests/credito-insuficiente-desliga-o-receber.test.ts`).
 */

const br = (s: string | null) => (s ?? '').replace(/ /g, ' ')

describe('A5 da 52ª e R68: sem saldo que cubra, "Crédito insuficiente"', () => {
  it('saldo zero: "Crédito insuficiente"', () => {
    const t = textoDoSaldoDoCredito(0, 150)
    expect(t.cobre).toBe(false)
    expect(br(t.texto)).toBe('Crédito insuficiente')
  })
  it('saldo menor: "Crédito insuficiente"', () => {
    expect(br(textoDoSaldoDoCredito(100, 150).texto)).toBe('Crédito insuficiente')
  })
})

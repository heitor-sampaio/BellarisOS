import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatBRL } from '@estetica-os/utils'
import { rotulosDoReceberDaParcela } from '@/lib/pdv/situacoes'

/**
 * R81 (o Heitor, 03/12: "\"Receber R$ 150,00\" no valor único (a proposta)").
 * No PDV, o A receber de uma vez só (o saldo de um plano, sem parcelas) tinha
 * o botão "Receber esta parcela" e a janela "Receber a parcela". O botão e a
 * janela dizem o valor que falta receber ("Receber R$ 150,00"); a parcela do
 * crediário continua "Receber esta parcela". Só o nome muda.
 */

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')

describe('R81: o nome do receber no PDV', () => {
  it('a parcela do crediário continua "Receber esta parcela" e "Receber a parcela"', () => {
    expect(rotulosDoReceberDaParcela({ valor: 200, pago: 0, numero: 2, total: 3 }))
      .toEqual({ botao: 'Receber esta parcela', janela: 'Receber a parcela' })
  })

  it('o valor único diz o valor, no botão e na janela', () => {
    expect(rotulosDoReceberDaParcela({ valor: 150, pago: 0, numero: null, total: null }))
      .toEqual({ botao: `Receber ${formatBRL(150)}`, janela: `Receber ${formatBRL(150)}` })
  })

  it('com parte paga, o valor é o que falta receber', () => {
    expect(rotulosDoReceberDaParcela({ valor: 100, pago: 50, numero: null, total: null }).botao).toBe(`Receber ${formatBRL(100)}`)
    expect(rotulosDoReceberDaParcela({ valor: 1234.5, numero: null, total: null }).janela).toBe(`Receber ${formatBRL(1234.5)}`)
  })

  it('a tela usa os rótulos, sem o nome fixo da parcela', () => {
    const tela = ler('components/shared/pdv/parcelas-em-aberto.tsx')
    expect(tela).toContain('rotulosDoReceberDaParcela(')
    expect(tela).not.toMatch(/aria-label="Receber esta parcela"/)
    expect(tela).not.toMatch(/>\s*Receber esta parcela\s*</)
    expect(tela).not.toMatch(/rotulo="Receber a parcela"/)
    expect(tela).not.toMatch(/>\s*Receber a parcela\s*</)
  })
})

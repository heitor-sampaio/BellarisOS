import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { vendaPassaAValerEmTexto } from '@/lib/pre-pago/cancelamento'

/**
 * D9 da 49ª simulação (princípio 3, "o que a tela mostra é o que vale na conta"): cancelar a sessão do pré-pago
 * dizia "A venda (R$ 450,00, com o desconto) passa a valer R$ 300,00" também na venda sem desconto (D03, D04, D13).
 * O "com o desconto" só quando a venda teve desconto (`procedure_sales.desconto`).
 */
const sp = (s: string) => s.replace(/\s/g, ' ')

describe('D9 da 49ª: o "com o desconto" do cancelar a sessão', () => {
  it('sem desconto, a venda e o que ela passa a valer', () => {
    expect(sp(vendaPassaAValerEmTexto({ vendido: 450, valorNovo: 300, desconto: 0 }))).toBe('A venda (R$ 450,00) passa a valer R$ 300,00.')
  })
  it('com desconto, "com o desconto"', () => {
    expect(sp(vendaPassaAValerEmTexto({ vendido: 270, valorNovo: 135, desconto: 30 })))
      .toBe('A venda (R$ 270,00, com o desconto) passa a valer R$ 135,00.')
  })
  it('a janela usa o texto, e a prévia traz o desconto da venda', () => {
    const tela = readFileSync(join(__dirname, '..', 'components', 'shared', 'cancelar-unidade-pre-paga.tsx'), 'utf8')
    expect(tela).not.toContain(', com o desconto) passa a valer')
    expect(tela).toContain('vendaPassaAValerEmTexto(previa)')
    expect(readFileSync(join(__dirname, '..', 'actions', 'pre-pago.ts'), 'utf8')).toMatch(/desconto/)
  })
})

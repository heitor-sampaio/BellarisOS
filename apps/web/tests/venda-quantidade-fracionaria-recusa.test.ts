import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as quantidades from '@/lib/vendas/quantidades'
import { recusaDosItensDaVenda, recusaDasSessoesDoPrePago } from '@/lib/vendas/quantidades'

/**
 * PP-02 e PR-04 do catálogo (vendas-financeiro): "só o impossível é recusado — zero, fracionário e acima de 32.767
 * sessões" (o pré-pago) e "quantidade zero, negativa ou fracionária" (o produto). Na Nova venda, 1.5 no campo virava
 * "1 × R$ 200,00" no resumo, o botão seguia ligado e a venda gravava 1 (a tela truncava a quantidade antes de
 * conferir e de mandar). A quantidade da tela é a do campo: o fracionário se recusa ali, e o botão desliga.
 */
const APP = join(__dirname, '..')
const ler = (p: string) => readFileSync(join(APP, p), 'utf8')

describe('PP-02 e PR-04: a quantidade fracionária na Nova venda', () => {
  const doCampo = (quantidades as Record<string, unknown>).quantidadeDoCampo as ((texto: string) => number) | undefined

  it('a quantidade da tela é a do campo, sem truncar', () => {
    expect(doCampo, 'quantidadeDoCampo').toBeTypeOf('function')
    expect(doCampo!('1.5')).toBe(1.5)
    expect(doCampo!('2.7')).toBe(2.7)
    expect(doCampo!('3')).toBe(3)
    expect(doCampo!('')).toBe(0)
    expect(doCampo!('abc')).toBe(0)
  })

  it('o fracionário acima de 1 se recusa no produto e no pré-pago', () => {
    expect(recusaDosItensDaVenda([doCampo!('1.5')])).toBe('Quantidade inválida: um número inteiro, a partir de 1.')
    expect(recusaDosItensDaVenda([2, doCampo!('2.7')])).toBe('Quantidade inválida: um número inteiro, a partir de 1.')
    expect(recusaDasSessoesDoPrePago(doCampo!('1.5'))).toBe('Quantidade inválida: um número inteiro de sessões, a partir de 1.')
  })

  it('a tela não trunca a quantidade do produto nem a do pré-pago', () => {
    const src = ler('components/shared/vender.tsx')
    expect(src).not.toMatch(/Math\.trunc\(Number\(i\.quantidade\)/)
    expect(src).not.toMatch(/Math\.trunc\(Number\(quantidade\)/)
    expect(src).toMatch(/const qtd = quantidadeDoCampo\(i\.quantidade\)/)
    expect(src).toMatch(/const qtd = quantidadeDoCampo\(quantidade\)/)
    // O pré-pago diz a recusa de todo número digitado (0,5 também), não só a partir de 1.
    expect(src).toMatch(/qtd > 0 && recusaDasSessoesDoPrePago\(qtd\)/)
  })

  it('o servidor confere a quantidade como chegou, sem arredondar', () => {
    const prePago = ler('actions/pre-pago.ts')
    expect(prePago).toMatch(/const qtd = Number\(quantidade\)\s+[\s\S]{0,200}recusaDasSessoesDoPrePago\(qtd\)/)
    const produtos = ler('actions/produtos.ts')
    expect(produtos).toMatch(/const qtd = Number\(p\?\.quantidade\)[\s\S]{0,200}recusaDaQuantidadeDoProduto\(qtd\)/)
    expect(prePago).not.toMatch(/Math\.(trunc|floor|round)\(Number\(quantidade\)/)
    expect(produtos).not.toMatch(/Math\.(trunc|floor|round)\(Number\(p\?\.quantidade\)/)
  })
})

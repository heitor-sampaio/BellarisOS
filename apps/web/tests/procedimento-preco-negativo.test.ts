import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { precoDigitado, recusaDoPreco, PRECO_NEGATIVO } from '@/lib/procedimentos/preco-no-campo'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): o preço do procedimento com
 * "-5" descartava o sinal sem avisar e gravava R$ 5,00. Negativo é impossível
 * (princípio 2): a tela recusa com frase curta, sem gravar, e o campo não
 * engole o sinal.
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('o preço negativo do procedimento', () => {
  it('o campo guarda o sinal de menos (não o engole)', () => {
    expect(precoDigitado('-5')).toBe('-5')
    expect(precoDigitado('R$ -1.400,50')).toBe('-1.400,50')
    expect(precoDigitado('180,5a')).toBe('180,5')
    // Só no começo: o menos no meio não é sinal.
    expect(precoDigitado('18-0')).toBe('180')
  })

  it('o negativo é recusado com frase curta; o vazio e o zero, não', () => {
    expect(recusaDoPreco('-5')).toBe(PRECO_NEGATIVO)
    expect(recusaDoPreco('-0,01')).toBe(PRECO_NEGATIVO)
    expect(recusaDoPreco('')).toBeNull()
    expect(recusaDoPreco('0')).toBeNull()
    expect(recusaDoPreco('180,00')).toBeNull()
    expect(PRECO_NEGATIVO).toBe('O preço não pode ser negativo.')
  })

  it('o formulário usa o campo que guarda o sinal, mostra a recusa e não envia', () => {
    const f = fonte('components/admin/procedure-form.tsx')
    expect(f).toMatch(/precoDigitado\(/)
    expect(f).toMatch(/recusaDoPreco\(price\)/)
    expect(f).toMatch(/recusaDoPreco\(b\.price\)|branchPricing\.map\(b => b\.price\)\.some\(v => recusaDoPreco\(v\)\)/)
  })

  it('o servidor recusa com a mesma frase', () => {
    const a = fonte('actions/procedures.ts')
    expect(a).toMatch(/PRECO_NEGATIVO/)
    expect(a).not.toMatch(/price < 0\) return \{ error: 'Preço inválido\.' \}/)
  })
})

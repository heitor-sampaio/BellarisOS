import { describe, it, expect } from 'vitest'
import { faltaDeEstoqueNaVenda } from '@/lib/vendas/falta-de-estoque'

/**
 * A5 da 49ª simulação (princípio 7, o nome certo): "Só há 8 frasco de Sérum hidratante nesta unidade." A embalagem
 * vai ao plural com o número, como no resto do estoque (`medidaNoPlural`: "27 frascos"; as siglas não mudam).
 */
describe('A5 da 49ª: a falta de estoque com a embalagem no plural', () => {
  it('"Só há 8 frascos"; "Só há 1 frasco"', () => {
    expect(faltaDeEstoqueNaVenda([{ nome: 'Sérum hidratante', quantidade: 10, disponivel: 8, unidade: 'frasco' }]))
      .toBe('Só há 8 frascos de Sérum hidratante nesta unidade.')
    expect(faltaDeEstoqueNaVenda([{ nome: 'Sérum hidratante', quantidade: 3, disponivel: 1, unidade: 'frasco' }]))
      .toBe('Só há 1 frasco de Sérum hidratante nesta unidade.')
  })
  it('as siglas ficam como estão', () => {
    expect(faltaDeEstoqueNaVenda([{ nome: 'Sérum', quantidade: 5, disponivel: 3, unidade: 'un' }]))
      .toBe('Só há 3 un de Sérum nesta unidade.')
  })
})

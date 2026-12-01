import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { comOQueNuncaEntrou } from '@/lib/estoque/quadro-do-minimo'
import { itensDoQuadro } from '@/lib/estoque/abaixo-do-minimo'

/**
 * D3 da 54ª simulação (decisão do Claude, 01/12; ES-20, ES-30: o "Sem estoque"
 * do dashboard conta os mesmos produtos que o filtro do Estoque): o produto ativo
 * que nunca entrou na unidade aparece "Sem estoque" no Estoque (a linha que ainda
 * não existe, `linhasNaUnidade`), e o quadro do dashboard o deixava de fora — ele
 * só lia as linhas gravadas de `branch_product_stock`, e só as com mínimo.
 */
const unidade = { id: 'u1', name: 'Centro', slug: 'centro' }
const produto = {
  id: 'p1', name: 'Bioestimulador', is_active: true, unit: 'frasco', consumption_unit: null, units_per_package: null, min_stock: 2,
}

describe('o quadro do mínimo conta o produto que nunca entrou na unidade (D3 da 54ª)', () => {
  it('entra "Sem estoque", com o mínimo do cadastro', () => {
    const itens = itensDoQuadro(comOQueNuncaEntrou([], [produto], [unidade], []))
    expect(itens).toEqual([expect.objectContaining({
      productName: 'Bioestimulador', branchName: 'Centro', branchSlug: 'centro',
      situacao: 'Sem estoque', semEstoque: true, minimo: '2 frascos (do cadastro)',
    })])
  })
  it('a linha gravada vale: nada se inventa por cima', () => {
    expect(comOQueNuncaEntrou([], [produto], [unidade], [{ product_id: 'p1', branch_id: 'u1' }])).toEqual([])
  })
  it('sem mínimo também é "Sem estoque", como no filtro do Estoque; o desativado, não', () => {
    expect(itensDoQuadro(comOQueNuncaEntrou([], [{ ...produto, min_stock: 0 }], [unidade], [])))
      .toEqual([expect.objectContaining({ productName: 'Bioestimulador', situacao: 'Sem estoque', semEstoque: true })])
    expect(comOQueNuncaEntrou([], [{ ...produto, is_active: false }], [unidade], [])).toEqual([])
  })
  it('a linha gravada zerada sem mínimo entra "Sem estoque"; a com saldo e sem mínimo, não', () => {
    const l = (current_stock: number) => ({ product_id: 'p1', branch_id: 'u1', current_stock, min_stock: 0, current_rendimento: null,
      products: { ...produto, min_stock: 0 }, branches: { name: 'Centro', slug: 'centro' } })
    expect(itensDoQuadro([l(0)])).toEqual([expect.objectContaining({ semEstoque: true })])
    expect(itensDoQuadro([l(3)])).toEqual([])
  })
  it('a leitura do dashboard passa pela conta que inclui o que nunca entrou', () => {
    const fonte = readFileSync(path.resolve(__dirname, '../lib/estoque/abaixo-do-minimo.ts'), 'utf8')
    expect(fonte).toMatch(/itensDoQuadro\(comOQueNuncaEntrou\(/)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { linhasDoCritico } from '@/lib/estoque/quadro-do-minimo'
import { itensDoQuadro } from '@/lib/estoque/abaixo-do-minimo'

/**
 * O "Estoque crítico" do dashboard da rede (ES-20: "uma conta de produtos igual
 * no Estoque, nos Relatórios e no dashboard"; ES-30: "uma linha por produto em
 * cada unidade (no mínimo, abaixo dele ou sem estoque, com mínimo cadastrado)"):
 * a mesma lacuna do D3 da 54ª — o produto com mínimo no cadastro que nunca
 * entrou na unidade ficava de fora, porque a lista só lia as linhas gravadas.
 */
const centro = { id: 'u1', name: 'Centro', slug: 'centro' }
const produto = (id: string, min: number) =>
  ({ id, name: `P-${id}`, is_active: true, unit: 'un', consumption_unit: null, units_per_package: null, min_stock: min })
const linha = (id: string, estoque: number, min: number) => ({
  product_id: id, branch_id: 'u1', current_stock: estoque, min_stock: min, current_rendimento: null,
  products: produto(id, min), branches: { name: 'Centro', slug: 'centro' },
})

describe('o "Estoque crítico" da rede conta o que nunca entrou, com mínimo (ES-20, ES-30)', () => {
  it('o produto com mínimo no cadastro que nunca entrou na unidade entra "Sem estoque"', () => {
    const itens = itensDoQuadro(linhasDoCritico([], [produto('a', 2)], [centro]))
    expect(itens).toEqual([expect.objectContaining({ productName: 'P-a', branchName: 'Centro', situacao: 'Sem estoque', minimo: '2 un (do cadastro)' })])
  })
  it('sem mínimo, fica de fora — gravado ou nunca entrado', () => {
    expect(itensDoQuadro(linhasDoCritico([linha('b', 0, 0)], [produto('b', 0), produto('c', 0)], [centro]))).toEqual([])
  })
  it('a linha gravada vale: com mínimo e abaixo, entra; o produto dela não ganha linha inventada', () => {
    const itens = itensDoQuadro(linhasDoCritico([linha('d', 1, 3)], [produto('d', 3)], [centro]))
    expect(itens).toEqual([expect.objectContaining({ productName: 'P-d', situacao: 'Abaixo do mínimo' })])
  })
  it('a página da rede monta a lista por essa conta', () => {
    const p = readFileSync(path.resolve(__dirname, '../app/admin/dashboard/page.tsx'), 'utf8')
    expect(p).toMatch(/const linhasDoEstoqueCritico = itensDoQuadro\(linhasDoCritico\(/)
  })
})

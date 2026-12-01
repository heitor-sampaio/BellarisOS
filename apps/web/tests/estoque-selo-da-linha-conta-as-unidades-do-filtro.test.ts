import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { linhasDaLista, situacoesDaLista } from '@/lib/estoque/linhas-na-unidade'
import { situacaoDoEstoque } from '@/lib/estoque/situacao'

/**
 * A1 da 54ª simulação (ES-20, princípio 3): recortado em Rorainópolis, o filtro
 * "Sem estoque" achava o produto que nunca entrou ali (`linhasNaUnidade`), mas o
 * selo da linha contava as unidades em que ele já entrou (`p.branches`) e não
 * dizia "Sem estoque". O selo, o filtro e o detalhe usam as mesmas linhas.
 */
const linha = (branchId: string, currentStock: number) =>
  ({ branchId, branchName: branchId, branchSlug: branchId, currentStock, minStock: 0, currentRendimento: null, valor: 0 })
const RO = { id: 'ro', name: 'Rorainópolis', slug: 'ro' }
const medidas = { unit: 'un', consumption_unit: null, units_per_package: null }
const sit = (b: ReturnType<typeof linha>) => situacaoDoEstoque({ embalagens: b.currentStock, rendimento: b.currentRendimento, minimo: b.minStock }, medidas)

describe('o selo da linha conta as unidades do filtro (A1 da 54ª)', () => {
  const p = { branches: [linha('bv', 5)], isActive: true, minimoDoCadastro: 0 }
  it('recortado numa unidade em que nunca entrou: "Sem estoque"', () => {
    expect(situacoesDaLista(linhasDaLista(p, RO), sit)).toEqual(['SEM_ESTOQUE'])
  })
  it('sem recorte, as unidades em que entrou', () => {
    expect(situacoesDaLista(linhasDaLista(p, null), sit)).toEqual(['OK'])
  })
  it('sem linha em unidade nenhuma é "Sem estoque", como o cartão conta', () => {
    expect(situacoesDaLista(linhasDaLista({ branches: [] }, null), sit)).toEqual(['SEM_ESTOQUE'])
  })
  it('a tela usa a mesma conta no filtro e no selo', () => {
    const v = readFileSync(path.resolve(__dirname, '../components/admin/admin-stock-view.tsx'), 'utf8')
    expect(v.match(/situacoesDaLista\(linhasDaLista\(p, unidadeDoFiltro\)/g)?.length).toBe(2)
    expect(v).not.toMatch(/const situacoes\s+= p\.branches\.map/)
  })
})

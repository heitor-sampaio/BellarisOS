import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { linhasNaUnidade } from '@/lib/estoque/linhas-na-unidade'
import { contarSituacoes } from '@/lib/estoque/situacao'

/**
 * O Estoque da rede recortado numa unidade (`?unidade=`, "Por unidade") — D6 da
 * 51ª simulação: o cartão dizia "SEM ESTOQUE 5 produtos sem saldo nesta
 * unidade" e a lista dizia "Nenhum produto encontrado"; o portal da unidade
 * lista os 5. A lista lia só os produtos com linha de saldo na unidade, e o que
 * nunca entrou ali ficava de fora — o cartão o conta (D10 da 6ª: "o produto
 * ativo sem NENHUMA linha de saldo na unidade conta"). Princípio 3: o cartão e a
 * lista da mesma tela contam o mesmo.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const GR = { id: 'gr', name: 'Gramado', slug: 'gramado' }
const linha = (branchId: string, currentStock: number, minStock = 0) =>
  ({ branchId, branchName: branchId, branchSlug: branchId, currentStock, minStock, currentRendimento: null, valor: 0 })

describe('a linha do produto na unidade (D6 da 51ª)', () => {
  it('o produto que nunca entrou na unidade aparece nela, sem saldo e com o mínimo do cadastro', () => {
    const p = { branches: [linha('np', 4)], isActive: true, minimoDoCadastro: 3 }
    expect(linhasNaUnidade(p, GR)).toEqual([
      { branchId: 'gr', branchName: 'Gramado', branchSlug: 'gramado', currentStock: 0, minStock: 3, currentRendimento: null, valor: 0 },
    ])
  })
  it('o que tem linha na unidade fica com a dela', () => {
    const p = { branches: [linha('np', 4), linha('gr', 2, 1)], isActive: true, minimoDoCadastro: 3 }
    expect(linhasNaUnidade(p, GR)).toEqual([linha('gr', 2, 1)])
  })
  it('o desativado só aparece onde ainda tem saldo (D1 do levantamento), como no portal da unidade', () => {
    expect(linhasNaUnidade({ branches: [linha('np', 4)], isActive: false }, GR)).toEqual([])
    expect(linhasNaUnidade({ branches: [linha('gr', 0)], isActive: false }, GR)).toEqual([])
    expect(linhasNaUnidade({ branches: [linha('gr', 1)], isActive: false }, GR)).toEqual([linha('gr', 1)])
  })
  it('o cartão "Sem estoque" e a lista contam os mesmos produtos', () => {
    const produtos = Array.from({ length: 5 }, () => ({ branches: [linha('np', 2)], isActive: true, minimoDoCadastro: 0 }))
    const medidas = { unit: 'un', consumption_unit: null, units_per_package: null }
    const linhas = produtos.flatMap(p => linhasNaUnidade(p, GR))
    expect(linhas).toHaveLength(5)
    const { semEstoque } = contarSituacoes(produtos.map(p => ({
      saldos: linhasNaUnidade(p, GR).map(b => ({ embalagens: b.currentStock, rendimento: b.currentRendimento, minimo: b.minStock })),
      medidas,
    })))
    expect(semEstoque).toBe(5)
  })
})

describe('a tela usa a mesma linha na lista e no cartão (D6 da 51ª)', () => {
  it('a lista do Estoque não tira da unidade o produto sem linha de saldo nela', () => {
    const v = fonte('components/admin/admin-stock-view.tsx')
    expect(v).not.toMatch(/if \(!p\.branches\.some\(b => b\.branchId === branchId\)\) return false/)
    expect(v).not.toMatch(/const bList = branchId \? p\.branches\.filter\(b => b\.branchId === branchId\)/)
    expect(v).toMatch(/linhasNaUnidade\(/)
  })
  it('o cartão do Estoque da rede recortado conta pelas mesmas linhas', () => {
    expect(fonte('app/admin/estoque/page.tsx')).toMatch(/linhasNaUnidade\(p, unidade\)/)
  })
})

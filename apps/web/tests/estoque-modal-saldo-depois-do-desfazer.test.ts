import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { produtoAoVivo } from '@/lib/estoque/produto-aberto'

/**
 * A1 da 69ª (princípio 3: o que a tela mostra é o que vale): depois do
 * "Desfazer perda" no Histórico, a aba "Estoque mínimo" do MESMO modal, ainda
 * aberto, dizia o saldo de antes ("Atual: 1 cx fechado + 1 aberto com 9 un");
 * reaberto, o novo ("Atual: 2 cx"). O desfazer recarrega a página
 * (`router.refresh()`), mas o modal mostrava o produto guardado no clique que o
 * abriu, não o da lista recarregada.
 *
 * O modal lê o produto da lista ATUAL pelo id: toda gravação que recarrega a
 * página (o desfazer da entrada, do ajuste e da perda) chega ao saldo dele.
 */
type P = { id: string; saldo: number }

describe('A1 da 69ª: o modal do estoque mostra o saldo da lista recarregada', () => {
  it('o produto aberto vem da lista atual, pelo id', () => {
    const aberto: P = { id: 'a', saldo: 1 }
    const recarregada: P[] = [{ id: 'b', saldo: 5 }, { id: 'a', saldo: 2 }]
    expect(produtoAoVivo(recarregada, aberto)).toEqual({ id: 'a', saldo: 2 })
  })

  it('fora da lista (o filtro o tirou), fica o que estava aberto', () => {
    const aberto: P = { id: 'a', saldo: 1 }
    expect(produtoAoVivo([{ id: 'b', saldo: 5 }], aberto)).toBe(aberto)
  })

  it('nada aberto, nada', () => {
    expect(produtoAoVivo<P>([{ id: 'b', saldo: 5 }], null)).toBeNull()
  })

  it('a tela do estoque abre o modal de movimento com o produto da lista atual', () => {
    const tela = readFileSync(join(__dirname, '..', 'components/admin/admin-stock-view.tsx'), 'utf8')
    const modal = tela.slice(tela.indexOf('{managing && ('), tela.indexOf('{managing && (') + 400)
    expect(modal).toMatch(/product=\{produtoAoVivo\(products, managing\)!?\}/)
  })
})

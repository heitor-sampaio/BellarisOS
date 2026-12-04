/**
 * O produto de um modal aberto sobre a lista do estoque (A1 da 69ª, princípio
 * 3): o da lista ATUAL, pelo id. O modal guarda o produto do clique que o
 * abriu; o desfazer no Histórico recarrega a página, e o saldo do modal ainda
 * aberto tem de ser o recarregado. Fora da lista (um filtro o tirou), fica o
 * que estava aberto.
 */
export function produtoAoVivo<T extends { id: string }>(lista: readonly T[], aberto: T | null): T | null {
  if (!aberto) return null
  return lista.find(p => p.id === aberto.id) ?? aberto
}

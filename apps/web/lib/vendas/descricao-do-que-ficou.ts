/**
 * A descrição da venda de produto pelo que ficou com a cliente (D10 da 47ª;
 * vendas:PR-08, a venda "passa a valer o vendido menos o devolvido … em tudo o
 * que a usa"): "1× Sérum + 1× Máscara" depois de voltar o Hidratante e uma
 * Máscara. A gravada (`product_sales.descricao`, só no kit) não muda — é o
 * retrato do vendido; sem devolução, vale ela. A mesma conta do banco
 * (`public.descricao_que_ficou`, nas Vendas).
 */
export function descricaoDoQueFicou(
  gravada: string | null,
  itens: readonly { produto: string; quantidade: number; devolvidas: number }[],
): string | null {
  if (gravada == null || !itens.some(i => i.devolvidas > 0)) return gravada
  const ficou = itens.filter(i => i.quantidade - i.devolvidas > 0).map(i => `${i.quantidade - i.devolvidas}× ${i.produto}`)
  return ficou.length ? ficou.join(' + ') : gravada
}

/** A linha de saldo de um produto numa unidade, como as telas do Estoque a desenham. */
export type LinhaDeSaldo = {
  branchId:          string
  branchName:        string
  branchSlug:        string
  currentStock:      number
  minStock:          number
  currentRendimento: number | null
  valor?:            number
}

const temSaldo = (b: LinhaDeSaldo) => b.currentStock > 0 || (b.currentRendimento ?? 0) > 0

/**
 * As linhas de saldo do produto numa unidade da tela (D6 da 51ª simulação;
 * princípio 3: o cartão e a lista da mesma tela contam o mesmo). O Estoque da
 * rede recortado numa unidade (`?unidade=`, "Por unidade") listava só os
 * produtos com linha em `branch_product_stock` nela, e o cartão "Sem estoque"
 * contava também o que nunca entrou ali (D10 da 6ª) — "SEM ESTOQUE 5" sobre
 * "Nenhum produto encontrado". O portal da unidade já listava os cinco.
 *
 * - A linha que existe vale como está.
 * - Sem linha, o produto ativo aparece sem saldo, com o mínimo do cadastro (é o
 *   que a linha herda quando nasce, `trg_bps_minimo_do_produto`; D11 da 12ª).
 * - O desativado só aparece onde ainda tem saldo (D1 do levantamento), como no
 *   portal da unidade (`comSaldoAqui`).
 */
export function linhasNaUnidade<L extends LinhaDeSaldo>(
  p: { branches: L[]; isActive?: boolean; minimoDoCadastro?: number | null },
  u: { id: string; name: string; slug: string },
): L[] {
  const dela = p.branches.filter(b => b.branchId === u.id)
  if (p.isActive === false) return dela.some(temSaldo) ? dela : []
  if (dela.length) return dela
  // A linha que ainda não existe no banco: os mesmos campos, todos sem saldo.
  const vazia: LinhaDeSaldo = {
    branchId: u.id, branchName: u.name, branchSlug: u.slug,
    currentStock: 0, minStock: p.minimoDoCadastro ?? 0, currentRendimento: null, valor: 0,
  }
  return [vazia as L]
}

/**
 * As linhas que a lista do Estoque conta e mostra para o produto (A1 da 54ª
 * simulação, ES-20, princípio 3): recortada numa unidade, as dela
 * (`linhasNaUnidade`, com a que ainda não existe); sem recorte, as gravadas. O
 * filtro, o selo da linha e o detalhe usam estas — o selo contava `p.branches`
 * e não dizia "Sem estoque" do produto que o filtro achava.
 */
export function linhasDaLista<L extends LinhaDeSaldo>(
  p: { branches: L[]; isActive?: boolean; minimoDoCadastro?: number | null },
  u: { id: string; name: string; slug: string } | null,
): L[] {
  return u ? linhasNaUnidade(p, u) : p.branches
}

/** As situações dessas linhas; sem linha nenhuma, "Sem estoque" (como o cartão conta, D10 da 6ª). */
export function situacoesDaLista<L, S extends string>(linhas: L[], situacao: (l: L) => S): Array<S | 'SEM_ESTOQUE'> {
  return linhas.length ? linhas.map(situacao) : ['SEM_ESTOQUE']
}

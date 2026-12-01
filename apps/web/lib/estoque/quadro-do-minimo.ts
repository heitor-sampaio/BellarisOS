/**
 * As linhas do quadro "Estoque no mínimo ou abaixo" do dashboard, com o produto
 * que NUNCA entrou na unidade (D3 da 54ª simulação, decisão do Claude, 01/12;
 * ES-20/ES-30: o "Sem estoque" do dashboard conta os mesmos produtos que o
 * filtro do Estoque): sem a linha em `branch_product_stock`, o produto ativo
 * sumia do quadro, e o Estoque o mostrava "Sem estoque" (a linha que ainda não
 * existe, `linhasNaUnidade`). Aqui ela entra igual: saldo zero, o mínimo do
 * cadastro.
 */
type Num = number | string

export type ProdutoDoQuadro = {
  name: string; is_active: boolean; unit: string; consumption_unit: string | null; units_per_package: Num | null; min_stock: Num | null
}
export type LinhaDoQuadro = {
  product_id: string; current_stock: Num; min_stock: Num; current_rendimento: Num | null; branch_id: string
  products: ProdutoDoQuadro | null
  branches: { name: string; slug: string } | null
}

/**
 * `linhas`: as do banco. `produtos`: os ativos da rede. `existentes`: os pares
 * produto × unidade que já têm linha (a gravada vale como está).
 */
export function comOQueNuncaEntrou(
  linhas: LinhaDoQuadro[],
  produtos: Array<ProdutoDoQuadro & { id: string }>,
  unidades: Array<{ id: string; name: string; slug: string }>,
  existentes: Array<{ product_id: string; branch_id: string }>,
): LinhaDoQuadro[] {
  const tem = new Set(existentes.map(e => `${e.product_id}|${e.branch_id}`))
  for (const l of linhas) tem.add(`${l.product_id}|${l.branch_id}`)
  const virtuais: LinhaDoQuadro[] = []
  for (const u of unidades) {
    for (const p of produtos) {
      if (!p.is_active || tem.has(`${p.id}|${u.id}`)) continue
      const { id, ...produto } = p
      virtuais.push({
        product_id: id, branch_id: u.id, current_stock: 0, current_rendimento: null, min_stock: Number(p.min_stock ?? 0),
        products: produto, branches: { name: u.name, slug: u.slug },
      })
    }
  }
  // Zerados primeiro, como a leitura (o saldo em ordem crescente).
  return [...virtuais, ...linhas]
}

/**
 * As linhas do "Estoque crítico" do dashboard da REDE (ES-30: "uma linha por
 * produto em cada unidade (no mínimo, abaixo dele ou sem estoque, com mínimo
 * cadastrado)"; a lacuna do D3 da 54ª): só as com mínimo (o do cadastro conta),
 * e o produto com mínimo no cadastro que nunca entrou na unidade entra sem saldo.
 * `linhas`: TODAS as gravadas do recorte (a gravada, com ou sem mínimo, vale).
 */
export function linhasDoCritico(
  linhas: LinhaDoQuadro[],
  produtos: Array<ProdutoDoQuadro & { id: string }>,
  unidades: Array<{ id: string; name: string; slug: string }>,
): LinhaDoQuadro[] {
  const comMinimo = (m: Num | null | undefined) => Number(m ?? 0) > 0
  return comOQueNuncaEntrou(linhas.filter(l => comMinimo(l.min_stock)), produtos.filter(p => comMinimo(p.min_stock)), unidades, linhas)
}

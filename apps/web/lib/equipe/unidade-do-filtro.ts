/**
 * A unidade do filtro da Equipe da rede (D3 da 53ª; CLAUDE.md §6: o drill-down
 * da rede é `?unidade=<id|slug>`). O `?branch=<id>` do filtro da tela segue
 * valendo e vence; sem ele, a unidade da URL — id ou endereço, entre as da rede
 * (`unidadesParaLer`) e ao alcance de quem vê. A que não é da rede, ou fora do
 * alcance, não recorta nada (como em Tratamentos, A9 da 52ª). Puro.
 */
export function unidadeDoFiltroDaEquipe(
  url: { branch?: string; unidade?: string },
  unidades: { id: string; slug?: string | null }[],
  alcanca: (id: string) => boolean,
): string {
  if (url.branch) return url.branch
  if (!url.unidade) return ''
  const pedida = unidades.find(b => b.id === url.unidade || b.slug === url.unidade)
  return pedida && alcanca(pedida.id) ? pedida.id : ''
}

/**
 * MC-03 (D3 da 56ª): as Minhas comissões de quem tem comissão em mais de uma
 * unidade somam todas elas, e a tela diz "nas 2 unidades" — como o destaque do
 * dashboard da unidade. Com uma unidade escolhida no filtro, os totais são os
 * dela, e nada se diz. Fora da vista pessoal (o Financeiro em Ver), cada cartão
 * já é de uma pessoa numa unidade. Puro: roda no navegador.
 */
export function nasUnidadesDasMinhas(p: {
  soAsProprias: boolean
  /** As unidades que a tela soma (as das Minhas comissões). */
  unidades?: readonly { id: string }[]
  /** A unidade escolhida no filtro (vazio = "Todas as unidades"). */
  unidadeAtual?: string
}): string {
  if (!p.soAsProprias) return ''
  if (p.unidadeAtual && p.unidades?.some(u => u.id === p.unidadeAtual)) return ''
  const n = p.unidades?.length ?? 0
  return n > 1 ? `nas ${n} unidades` : ''
}

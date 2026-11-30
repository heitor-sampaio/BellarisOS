/**
 * O título do Financeiro da rede (e das Comissões dentro dele): com uma unidade
 * filtrada, diz a unidade — "Financeiro — Lichia São João del-Rei" (A3 da 50ª;
 * princípio 3; decisão do Claude, 29/11, pela DB-04, em que o título do
 * dashboard da rede recortado é a unidade). Na rede de uma unidade (D-19),
 * "Financeiro"; a rede inteira, "Financeiro da Rede".
 */
export function tituloDoFinanceiroDaRede(o: { umaUnidade: boolean; unidade: string | null }): string {
  if (o.unidade) return `Financeiro — ${o.unidade}`
  return o.umaUnidade ? 'Financeiro' : 'Financeiro da Rede'
}

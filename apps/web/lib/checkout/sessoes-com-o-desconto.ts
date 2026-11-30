import { ratear } from '@/lib/vendas/desconto'

/**
 * As sessões do "Receber o plano" com o desconto da tela (D6 da 52ª; DP-07 do
 * catálogo de Vendas e financeiro, princípio 3): o checkout parte do preço de
 * TABELA (D2 da 25ª), e listava cada sessão a ele — 200 e 350 na tela, 180 e
 * 315 no banco, no contrato e no app. O preço de cada sessão é o mesmo rateio
 * que `plano_aplicar_desconto` grava: o líquido repartido pelos PROCEDIMENTOS,
 * em centavos, pelo maior resto, na ordem das sessões e dos procedimentos (o
 * desempate na primeira — decisão do Claude 11 da 52ª); a sessão soma os dela.
 *
 * Puro: roda no navegador, a cada mudança do desconto.
 */
export function sessoesComODesconto<P extends { price: number }, S extends { procedures: P[] }>(
  sessoes: S[], liquido: number,
): (S & { totalPrice: number; procedures: P[] })[] {
  const precos = sessoes.flatMap(s => s.procedures.map(p => p.price))
  const rateio = ratear(precos, liquido)
  let i = 0
  return sessoes.map(s => {
    const procedures = s.procedures.map(p => ({ ...p, price: rateio[i++] ?? p.price }))
    const totalPrice = Math.round(procedures.reduce((t, p) => t + Math.round(p.price * 100), 0)) / 100
    return { ...s, procedures, totalPrice }
  })
}

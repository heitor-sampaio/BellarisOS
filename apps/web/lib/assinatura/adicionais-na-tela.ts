/**
 * Quais adicionais a aba Assinatura mostra. Fora do app: o contratado e o que
 * o plano oferece (com o preço, para contratar). No app, só o que a rede já
 * tem: a oferta com preço seria uma venda dentro do app (o Heitor, 2026-12-03:
 * "pelo app, não dá pra contrar adicional e nem mudar plano, apenas pela
 * versão desktop"; mostrar só o contratado é decisão do Claude).
 */
export function adicionaisNaTela<T extends { precoCentavos: number | null; quantidade: number }>(adicionais: T[], noApp: boolean): T[] {
  return adicionais.filter(a => a.quantidade > 0 || (!noApp && a.precoCentavos != null))
}

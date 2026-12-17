/**
 * O tipo com que a "Nova venda" abre (o Heitor, 17/12, fora da lista:
 * "Corrigir"): nenhum, para a pessoa escolher — abria sempre em
 * "Procedimento pré-pago", mesmo para vender produto. Com um tipo só à venda
 * (o crédito interno, que existe sempre), não há o que escolher.
 */
export function abaInicialDaVenda<K extends string>(abas: readonly K[]): K | null {
  return abas.length === 1 ? abas[0]! : null
}

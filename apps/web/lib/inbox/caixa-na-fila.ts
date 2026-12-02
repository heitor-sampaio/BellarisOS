/**
 * A linha da fila do inbox diz a caixa quando a REDE tem mais de uma
 * (crm-inbox:IN-09). É ela que distingue as duas conversas da mesma pessoa no
 * WhatsApp; com uma caixa só, repetir o mesmo nome em toda linha seria ruído.
 *
 * Conta as caixas ATIVAS da rede (`numerosDaRede`), não as conversas
 * carregadas: com as 30 primeiras todas de uma caixa, o nome sumia numa rede
 * com duas (A6 da 58ª). As carregadas ainda contam quando trazem duas caixas
 * (a removida segue com o nome nas conversas dela). Puro.
 */
export function mostraACaixaNaFila(
  numerosDaRede: readonly { id: string }[] | null | undefined,
  rotulosCarregados: readonly (string | null | undefined)[],
): boolean {
  if ((numerosDaRede?.length ?? 0) > 1) return true
  return new Set(rotulosCarregados.filter(Boolean)).size > 1
}

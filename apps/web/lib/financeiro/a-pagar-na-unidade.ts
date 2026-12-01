import { emAbertoSemVencimento } from '@/lib/financeiro/vencimentos'

/**
 * O lançamento que o app mostra como "A pagar na unidade" (D7 da 54ª; AC-01):
 * a receita do ATENDIMENTO em aberto, sem vencimento e não estornada — a
 * comanda fechada em "A receber" sem data. É a mesma dívida do atendimento
 * concluído sem lançamento (`atendimentos_a_receber`), que já dizia "A pagar
 * na unidade". O a receber sem data que não é de atendimento segue "Sem
 * vencimento" (A4 da 36ª). Decisão do Claude, 01/12, pela AC-01 e pelo princípio 3.
 */
export function lancamentoAPagarNaUnidade(l: {
  pago: boolean
  vencimento: string | null | undefined
  estornado?: boolean
  atendimentoId: string | null | undefined
  tipo: string
  categoria: string | null
}): boolean {
  if (l.tipo !== 'INCOME' || l.categoria === 'Estorno' || !l.atendimentoId) return false
  return emAbertoSemVencimento({ pago: l.pago, vencimento: l.vencimento, estornado: l.estornado })
}

/**
 * A mesma dívida uma vez só: o lançamento "A pagar na unidade" de um atendimento
 * que já está na lista do "a receber" (`atendimentos_a_receber`, que mostra o
 * atendimento com o que falta) sai da lista. Acontece com o a receber sem nota do
 * "Concluir" antigo, que não cobre o atendimento ali (54ª, a revisão do D7).
 */
export function semADividaRepetida<T extends { aPagarNaUnidade?: boolean; atendimentoId?: string | null }>(
  linhas: T[], atendimentosDoAReceber: Iterable<string>,
): T[] {
  const ja = new Set(atendimentosDoAReceber)
  return linhas.filter(l => !(l.aPagarNaUnidade && l.atendimentoId && ja.has(l.atendimentoId)))
}

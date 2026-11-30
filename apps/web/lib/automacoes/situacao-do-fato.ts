import { ROTULO_DO_STATUS } from '@/lib/agenda/rotulo-do-status'
import { situacaoDoPlano } from '@/lib/plano-de-tratamento/situacao'

/**
 * A situação que o fato carrega (`dados.status`), pelo nome que o sistema dá
 * a ela (A1 da 52ª; princípio 7): "O que já aconteceu" dizia "COMPLETED". O
 * fato de plano fala do plano ("Fechado", "Proposto" — `situacaoDoPlano`); os
 * outros, do agendamento ("Concluído", "Não compareceu" — a agenda). O código
 * que nenhum dos dois conhece passa como está.
 */
export function situacaoDoFato(nomeDoEvento: string, status: string): string {
  if (nomeDoEvento.startsWith('plano.')) return situacaoDoPlano(status).label
  return (ROTULO_DO_STATUS as Record<string, string>)[status] ?? status
}

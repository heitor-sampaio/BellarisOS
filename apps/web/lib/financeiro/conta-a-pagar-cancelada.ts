/**
 * A conta a pagar PENDENTE se cancela (o Heitor, 28/11, à R50: "“Cancelar” na
 * conta pendente, e lançar as partes"): quem paga só uma parte cancela a conta,
 * com o motivo, e lança as partes como contas novas.
 *
 * Cancelar é MARCA, nunca apagar (CLAUDE.md §14): o estado de "a receber/a
 * pagar que caiu sem dinheiro" já existe — `notes = 'Estornada'` num
 * lançamento NÃO pago, com o motivo em `estorno_motivo` (é como o cancelamento
 * do pacote, do plano e da venda de produto a receber derrubam o que não foi
 * pago). Todo número que lê o a pagar já o tira (`metrics_a_pagar`,
 * `metrics_a_pagar_em_aberto`, `metrics_em_aberto`, `metrics_core`,
 * `metrics_by_branch`, `metrics_fluxo_de_caixa_liquido`), e o que conta saída
 * lê só o pago (`metrics_movimentos_pagos`). Nada novo no banco (decisão do
 * Claude, 28/11).
 */

export const RECUSA_SEM_MOTIVO = 'Diga o motivo do cancelamento.'
export const RECUSA_DA_PAGA = 'A conta paga não se cancela: estorne o pagamento.'
export const RECUSA_JA_CANCELADA = 'Esta conta já foi cancelada.'
export const RECUSA_SO_A_PAGAR = 'Só a conta a pagar se cancela aqui.'

export interface ContaParaCancelar {
  type: string | null
  is_paid: boolean | null
  notes: string | null
  category?: string | null
}

/** Nulo quando a conta se cancela; senão, a recusa curta. */
export function recusaDoCancelarAConta(c: ContaParaCancelar, motivo: string | null | undefined): string | null {
  if (c.type !== 'EXPENSE' || (c.category ?? '') === 'Estorno') return RECUSA_SO_A_PAGAR
  if ((c.notes ?? '') === 'Estornada') return RECUSA_JA_CANCELADA
  if (c.is_paid) return RECUSA_DA_PAGA
  if (!(motivo ?? '').trim()) return RECUSA_SEM_MOTIVO
  return null
}

/**
 * O lançamento que caiu SEM pagamento (A7 da 46ª; vendas-financeiro:DP-10): a conta a pagar cancelada e o a
 * receber que caiu — a parcela do pacote ou do plano cancelado, a venda a receber desfeita. Estorno é de dinheiro
 * que entrou: a tela diz "Cancelada", não "Estornada". A marca gravada é a de sempre.
 */
export function caiuSemPagamento(c: Pick<ContaParaCancelar, 'is_paid' | 'notes'>): boolean {
  return !c.is_paid && (c.notes ?? '') === 'Estornada'
}

/** A conta a pagar cancelada (a despesa que caiu sem pagamento): a lista diz "Cancelada", não "Estornada". */
export function contaCancelada(c: ContaParaCancelar): boolean {
  return c.type === 'EXPENSE' && !c.is_paid && (c.notes ?? '') === 'Estornada'
}

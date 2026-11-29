/**
 * A bandeira do cartão informada (ou trocada) DEPOIS do pagamento (o Heitor,
 * 28/11, à R49: "Informa depois, nas Movimentações (a proposta)"): a linha do
 * recebimento no cartão, nas Movimentações, ganha o campo "Bandeira" para quem
 * tem o Financeiro em Gerenciar, enquanto a operadora não pagou nenhuma parcela.
 *
 * A conta é do banco: `trg_recebiveis_do_cartao` refaz o prazo e a taxa das
 * parcelas da operadora, `trg_taxa_do_lancamento` a taxa retratada e
 * `trg_comissoes_do_pagamento` a comissão. Aqui mora só a régua de QUANDO vale —
 * a mesma do gatilho: a parcela recebida, antecipada, vencida, cancelada ou
 * estornada é a operadora que já pagou (ou tomou de volta).
 *
 * O débito (e o crédito de antes do recebível do 1x) não tem parcela da
 * operadora: a bandeira se informa, e a taxa retratada se refaz (decisão do
 * Claude, 28/11, princípio 2: não é impossível).
 */

export const RECUSA_SEM_CARTAO = 'Só o recebimento no cartão tem bandeira.'
export const RECUSA_DA_OPERADORA_JA_PAGOU = 'A operadora já pagou parte deste recebimento: a bandeira não muda mais.'

export interface RecebimentoParaABandeira {
  type: string | null
  is_paid: boolean | null
  notes: string | null
  category: string | null
  payment_method: string | null
}

export interface ParcelaDaOperadoraParaABandeira {
  recebida_em: string | null
  cancelada_em: string | null
  estornada_em: string | null
  vencimento: string | null
}

/** É o recebimento pago no cartão, vivo (nem estornado, nem o estorno). */
export function ehRecebimentoNoCartao(l: RecebimentoParaABandeira): boolean {
  return l.type === 'INCOME' && !!l.is_paid
    && (l.payment_method === 'CREDIT_CARD' || l.payment_method === 'DEBIT_CARD')
    && (l.notes ?? '') !== 'Estornada' && (l.category ?? '') !== 'Estorno'
}

/** A operadora já pagou (ou tomou de volta) esta parcela — a régua do gatilho. */
export function parcelaJaPaga(p: ParcelaDaOperadoraParaABandeira, agora: Date): boolean {
  if (p.recebida_em || p.cancelada_em || p.estornada_em) return true
  return !!p.vencimento && new Date(p.vencimento).getTime() <= agora.getTime()
}

/** Nulo quando a bandeira se informa; senão, a recusa curta. */
export function recusaDaBandeiraDepois(
  l: RecebimentoParaABandeira, parcelas: readonly ParcelaDaOperadoraParaABandeira[], agora: Date,
): string | null {
  if (!ehRecebimentoNoCartao(l)) return RECUSA_SEM_CARTAO
  if (parcelas.some(p => parcelaJaPaga(p, agora))) return RECUSA_DA_OPERADORA_JA_PAGOU
  return null
}

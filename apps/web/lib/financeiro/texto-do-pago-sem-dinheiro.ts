import { formatBRL } from '@estetica-os/utils'

/**
 * "Pago com o voucher “Limpeza grátis”: R$ 180,00" (ou "Pago com pontos: R$ 180,00") — o texto do pago com a
 * fidelidade, o mesmo na linha do lançamento (`pagosComFidelidade`) e no PDV (A8 da 46ª). Puro: roda no navegador.
 *
 * D3 da 49ª (PD-03, "à parte"): o voucher e os pontos no mesmo pagamento saem cada um com o seu valor —
 * "Pago com o voucher “X”: R$ 20,00 · Pago com pontos: R$ 30,00". `desconto` é o todo (`loyalty_discount`, os
 * dois juntos), e `pontos` a parte dos pontos (o resgate do pagamento); o voucher é o resto.
 */
export function textoDoPagoSemDinheiro(desconto: number, voucher: string | null, pontos?: number | null): string {
  if (!voucher) return `Pago com pontos: ${formatBRL(desconto)}`
  const dosPontos = Math.round(Number(pontos ?? 0) * 100) / 100
  if (!(dosPontos > 0) || dosPontos >= desconto) return `Pago com o voucher “${voucher}”: ${formatBRL(desconto)}`
  const doVoucher = Math.round((desconto - dosPontos) * 100) / 100
  return `Pago com o voucher “${voucher}”: ${formatBRL(doVoucher)} · Pago com pontos: ${formatBRL(dosPontos)}`
}

/**
 * O valor do resgate de pontos, como o banco o grava no pagamento (`loyalty_transactions`, RESGATE: "Desconto no
 * pagamento: R$ 30,00" — `confirmar_pagamento_do_atendimento`, `fidelidade_na_venda`). Fora desse jeito, nulo.
 */
export function valorDoResgateNaDescricao(descricao: string | null | undefined): number | null {
  const m = /R\$\s*(\d+(?:\.\d{3})*),(\d{2})\s*$/.exec(descricao ?? '')
  return m?.[1] && m[2] ? Number(`${m[1].replace(/\./g, '')}.${m[2]}`) : null
}

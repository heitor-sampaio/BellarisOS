import { formatBRL } from '@estetica-os/utils'

/**
 * "Pago com o voucher “Limpeza grátis”: R$ 180,00" (ou "Pago com pontos: R$ 180,00") — o texto do pago com a
 * fidelidade, o mesmo na linha do lançamento (`pagosComFidelidade`) e no PDV (A8 da 46ª). Puro: roda no navegador.
 */
export function textoDoPagoSemDinheiro(desconto: number, voucher: string | null): string {
  return voucher ? `Pago com o voucher “${voucher}”: ${formatBRL(desconto)}` : `Pago com pontos: ${formatBRL(desconto)}`
}

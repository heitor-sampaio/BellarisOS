import { formatBRL } from '@estetica-os/utils'

/**
 * A taxa de um lançamento na linha das Movimentações (A12 da 45ª, princípio
 * 3): "Taxa R$ 2,72" embaixo do valor — a que o lançamento guardou (MQ-14),
 * do banco (`metrics_caixa_dos_lancamentos`): o cartão, o débito e o Pix com
 * taxa. Na linha do estorno, a taxa que volta, com o sinal ("Taxa −R$ 2,72").
 * Sem taxa (zero, em aberto, crédito interno), nada. Puro.
 */
export function textoDaTaxaDoLancamento(taxa: number | null | undefined): string | null {
  if (taxa == null || !Number.isFinite(taxa) || taxa === 0) return null
  return `Taxa ${taxa < 0 ? '−' : ''}${formatBRL(Math.abs(taxa))}`
}

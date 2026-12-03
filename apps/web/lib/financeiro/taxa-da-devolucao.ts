import { textoDaTaxaDoEstorno, type TaxaDoEstorno } from '@/lib/financeiro/reabertura-do-estorno'
import type { ComoEstornar, DestinoDaDevolucao } from '@/lib/pacotes/cancelamento'

/**
 * A taxa nas janelas de cancelar (pacote, plano, sessão do pré-pago) e de
 * "Devolver parte da venda" (extensão da D5 da 67ª; vendas-financeiro EX-05:
 * "a janela do estorno, do cancelamento e da devolução … avisa … que a taxa da
 * maquininha daquele pagamento sai da conta"; MQ-08). Essas janelas devolvem o
 * pago além do usado: por estorno, pagamento a pagamento, do mais novo ao mais
 * antigo (os inteiros e um em parte, como `private.cancelamento_dinheiro` e
 * `produto_devolver_itens` fazem), ou por crédito interno, que não devolve
 * dinheiro nenhum e não fala de taxa. Puro.
 */

/** Um pagamento da venda, na ordem do estorno (o mais novo primeiro). */
export interface PagamentoDaDevolucao { valor: number; taxa: TaxaDoEstorno }

/** Um pagamento que o estorno pega e que tem taxa. `emParte`: o que volta só em parte. */
export interface PagamentoTocado { taxa: Exclude<TaxaDoEstorno, null>; emParte: boolean }

/**
 * A taxa do pagamento, pela régua da janela do estorno (`comissaoETaxaDoEstorno`):
 * o cartão tem a da maquininha; o Pix, a gravada nele (o retrato) e, sem ela, a
 * do Pix da rede. O resto (dinheiro, crédito interno) não tem.
 */
export function taxaDoPagamento(p: { metodo: string | null; retrato: number | null }, pixDaRede: number): TaxaDoEstorno {
  if (p.metodo === 'CREDIT_CARD' || p.metodo === 'DEBIT_CARD') return 'CARTAO'
  if (p.metodo === 'PIX') return (p.retrato != null ? p.retrato : pixDaRede) > 0 ? 'PIX' : null
  return null
}

/** Os pagamentos com taxa que o estorno de `devolver` pega: os inteiros e o pego em parte. */
export function pagamentosTocados(pagos: readonly PagamentoDaDevolucao[], devolver: number): PagamentoTocado[] {
  const tocados: PagamentoTocado[] = []
  let resto = Math.round(devolver * 100)
  for (const p of pagos) {
    if (resto <= 0) break
    const valor = Math.round(p.valor * 100)
    if (valor <= 0) continue
    const emParte = valor > resto
    if (p.taxa) tocados.push({ taxa: p.taxa, emParte })
    resto = emParte ? 0 : resto - valor
  }
  return tocados
}

const daTaxa = (t: Exclude<TaxaDoEstorno, null>) => (t === 'CARTAO' ? 'da maquininha' : 'do Pix')

/**
 * A frase: no estorno, por tipo de taxa, "deste pagamento" no que volta inteiro
 * e "da parte que volta" no estorno parcial (`textoDaTaxaDoEstorno`); com mais
 * de um pagamento, "destes pagamentos" ou, com o pego em parte junto, "do que
 * volta" (a taxa sai na proporção do que volta). No crédito interno, ou antes de
 * escolher como devolver, nada: nenhum dinheiro volta.
 */
export function textoDaTaxaDaDevolucao(
  tocados: readonly PagamentoTocado[], destino: DestinoDaDevolucao | null, como: ComoEstornar | null,
): string | null {
  if (destino !== 'ESTORNO') return null
  const frases: string[] = []
  for (const taxa of ['PIX', 'CARTAO'] as const) {
    const deste = tocados.filter(t => t.taxa === taxa)
    if (!deste.length) continue
    const comParte = deste.some(t => t.emParte && como === 'PARCIAL')
    const frase = deste.length === 1 ? textoDaTaxaDoEstorno(taxa, comParte)
      : comParte ? `A taxa ${daTaxa(taxa)} do que volta sai da conta.`
      : `A taxa ${daTaxa(taxa)} destes pagamentos sai da conta.`
    if (frase) frases.push(frase)
  }
  return frases.length ? frases.join(' ') : null
}

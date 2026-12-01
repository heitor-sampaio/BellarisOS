import type { PagamentoDoPlano } from '@/lib/checkout/pagamento'
import type { EstadoDaParte } from '@/lib/checkout/varias-formas'

/** O pagamento combinado como os campos do Receber do plano o mostram. */
export interface PagamentoDoPlanoNaTela {
  formaPgto:     'AVISTA' | 'PARCELADO' | 'A_RECEBER'
  paymentMethod: string
  vezesCartao:   number
  /** A entrada do crediário, como se digita ("100,00"); fora dele, vazia. */
  entrada:       string
  /** As parcelas do crediário (só nele). */
  parcelas?:     number
  /** AAAA-MM-DD: o 1º vencimento do crediário, ou o do a receber (só quando o combinado o diz). */
  primeiroVenc?: string
  /** As outras formas do à vista dividido (D1 da 18ª). */
  outras:        EstadoDaParte[]
}

const comVirgula = (v: number) => v.toFixed(2).replace('.', ',')

/**
 * O pagamento assinado no contrato do plano, de volta nos campos da tela: ao
 * abrir o Receber com o contrato assinado (A36 da 9ª) e no "Manter o pagamento
 * combinado" da pergunta da DG-03 (A5 da 54ª: a pergunta fechava, e o seletor
 * ficava na forma nova). A maquininha e a bandeira não são do combinado (MQ-15):
 * ficam como estão. `dia` lê o AAAA-MM-DD de uma data gravada.
 */
export function pagamentoDoPlanoNaTela(p: PagamentoDoPlano | null, dia: (iso: string) => string): PagamentoDoPlanoNaTela {
  const vazio = { paymentMethod: '', vezesCartao: 1, entrada: '', outras: [] as EstadoDaParte[] }
  if (!p) return { formaPgto: 'AVISTA', ...vazio }
  if (p.forma === 'AVISTA') {
    return {
      ...vazio, formaPgto: 'AVISTA', paymentMethod: p.metodo, vezesCartao: p.vezes ?? 1,
      outras: (p.outras ?? []).map(o => ({ metodo: o.metodo, valor: comVirgula(o.valor), vezes: Number(o.vezes) || 1, bandeira: '', maquininha: '' })),
    }
  }
  if (p.forma === 'PARCELADO') {
    return {
      ...vazio, formaPgto: 'PARCELADO', paymentMethod: p.metodo ?? '', vezesCartao: p.vezes ?? 1,
      entrada: p.entrada > 0 ? comVirgula(p.entrada) : '', parcelas: p.parcelas, primeiroVenc: dia(p.primeiroVencimento),
    }
  }
  return { ...vazio, formaPgto: 'A_RECEBER', paymentMethod: p.metodo ?? '', ...(p.vencimento ? { primeiroVenc: dia(p.vencimento) } : {}) }
}

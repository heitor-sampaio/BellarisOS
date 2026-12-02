import { formatBRL } from '@estetica-os/utils'
import { lerParcelasQueCaem, lerParcial, type PagamentoEmParte, type ParcelaQueCai } from '@/lib/pacotes/cancelamento'
import type { PontosDaDevolucaoNaTela } from '@/lib/produtos/devolucao'

/**
 * A conta do CANCELAMENTO DE UMA UNIDADE do pré-pago (D1 da 6ª simulação, o
 * fluxo do pacote): quem faz a conta é o banco
 * (`procedimento_cancelar_unidade_devolvendo`, com `p_simular` para a janela
 * mostrá-la antes; sem ele, a mesma função grava). Aqui só o formato que a
 * janela lê.
 */
export interface PreviaDoCancelamentoDaUnidade {
  procedimento: string
  /** O número da unidade ("unidade 2"). */
  unidade:      number
  quantidade:   number
  precoUnidade: number
  /** O vendido (com o desconto) e o que a venda passa a valer sem esta unidade. */
  vendido:      number
  valorNovo:    number
  /** D9 da 49ª: o desconto da venda (`procedure_sales.desconto`); zero, a janela não diz "com o desconto". */
  desconto:     number
  pago:         number
  aReceber:     number
  parcelas:     ParcelaQueCai[]
  /** O a receber que cai antes de devolver qualquer coisa. */
  cai:          number
  /** A devolução que a versão de antes já tinha registrado (despesa a pagar). */
  devolvidoAntes: number
  /** O pago além do que a venda vale: volta como estorno ou crédito. */
  devolver:     number
  fidelidade:   boolean
  parcial:      PagamentoEmParte | null
  /**
   * ES-02 (D1 da 61ª): o texto dos pontos que saem no estorno, com o saldo de antes e de depois, por jeito de
   * estornar (`pontosDaDevolucaoDoConjunto` com a venda). Nulo sem fidelidade ou sem nada a devolver.
   */
  pontosDaDevolucao?: PontosDaDevolucaoNaTela | null
}

const num = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100

export function lerPreviaDaUnidade(j: Record<string, unknown>): PreviaDoCancelamentoDaUnidade {
  return {
    procedimento:   String(j.procedimento ?? 'Procedimento'),
    unidade:        Number(j.unidade ?? 0),
    quantidade:     Number(j.quantidade ?? 0),
    precoUnidade:   num(j.preco_unidade),
    vendido:        num(j.vendido),
    valorNovo:      num(j.valor_novo),
    desconto:       num(j.desconto),
    pago:           num(j.pago),
    aReceber:       num(j.a_receber),
    parcelas:       lerParcelasQueCaem(j.parcelas),
    cai:            num(j.cai),
    devolvidoAntes: num(j.devolvido_antes),
    devolver:       num(j.devolver),
    fidelidade:     j.fidelidade === true,
    parcial:        lerParcial(j.parcial),
  }
}

/**
 * "A venda (R$ 450,00) passa a valer R$ 300,00." — com "com o desconto" só quando a venda teve desconto (D9 da 49ª;
 * princípio 3: era fixo, também na venda sem desconto).
 */
export function vendaPassaAValerEmTexto(p: Pick<PreviaDoCancelamentoDaUnidade, 'vendido' | 'valorNovo' | 'desconto'>): string {
  return `A venda (${formatBRL(p.vendido)}${p.desconto > 0 ? ', com o desconto' : ''}) passa a valer ${formatBRL(p.valorNovo)}.`
}

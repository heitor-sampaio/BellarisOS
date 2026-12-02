import { pontosDaDevolucao, textoDosPontosDaDevolucao } from '@/lib/fidelidade/pontos-da-devolucao'

/**
 * ES-02 no estorno da venda de crédito interno (D1 da 60ª: a janela não dizia os pontos que saem nem o saldo,
 * e a da devolução de atendimento diz). A regra não muda: é a conta de `credito_estornar_venda`. O crédito
 * pontuou na venda, pelo dinheiro pago (o bônus nunca pontuou); o pagamento que o banco estorna é um só.
 * - Volta tudo o que foi pago: `estornar_transacao` (saem os pontos que ele deu, voltam os usados nele; o
 *   prêmio e o voucher, como no estorno inteiro: `doInteiro`, o texto de `textoDosPontosDoEstorno`).
 * - Volta uma parte, estorno parcial: saem round(pontos × volta ÷ pago).
 * - Volta uma parte, "estornar inteiro e lançar o usado de novo": saem os dele, e o usado, lançado de novo,
 *   pontua floor(usado × pontos por real) (o primeiro ramo de `fidelidade_pontos_do_pagamento`).
 * Os pontos do pagamento e o saldo vêm do banco (`fidelidade_pontos_do_estorno`); aqui só a proporção, como
 * na devolução de parte (`pontosDaDevolucao`), e o texto. Puro: roda no navegador.
 */
export interface PontosDaVendaDeCredito {
  ligada:  boolean
  cliente: string
  /** O saldo de pontos dela hoje. */
  saldo:   number
  /** Os pontos que o pagamento da venda deu (o GANHO). */
  ganhos:  number
  /** Os pontos usados nele (o RESGATE): voltam no estorno inteiro. */
  usados:  number
  /** O do lançamento novo do usado (o crédito pontua por real pago em qualquer modo); nulo, desligada. */
  pontosPorReal: number | null
  /** O que o estorno inteiro do pagamento diz do prêmio de indicação e do voucher usado nele. */
  doInteiro: string | null
  /**
   * O mesmo, no "estornar inteiro e lançar o usado de novo" (revisão da 60ª): o banco estorna o prêmio com o
   * pagamento e o recria no lançamento do usado, que vira o pagamento que vale — o prêmio "sai e volta".
   */
  doInteiroComRelancamento?: string | null
}

export function textosDosPontosDoEstornoDoCredito(
  p: PontosDaVendaDeCredito | null, conta: { pago: number; volta: number },
): Record<'PARCIAL' | 'INTEIRO', string | null> {
  if (!p || !p.ligada) return { PARCIAL: null, INTEIRO: null }
  const contas = pontosDaDevolucao([{
    id: 'venda', valor: conta.pago, pagoEm: null, criadoEm: '', ganhos: p.ganhos, usados: p.usados,
  }], conta.volta, p.pontosPorReal)
  const texto = (modo: 'PARCIAL' | 'INTEIRO') => {
    const c = contas[modo]
    const partes = [
      textoDosPontosDaDevolucao({ ligada: true, cliente: p.cliente, saldo: p.saldo, conta: c }),
      c.inteiros.length ? (modo === 'INTEIRO' && conta.volta < conta.pago ? (p.doInteiroComRelancamento ?? p.doInteiro) : p.doInteiro) : null,
    ].filter((t): t is string => !!t)
    return partes.length ? partes.join(' ') : null
  }
  return { PARCIAL: texto('PARCIAL'), INTEIRO: texto('INTEIRO') }
}

/**
 * O texto que a janela mostra: com o pagamento pego em parte, o do jeito escolhido (nada antes da escolha);
 * sem ele, volta tudo, e os dois jeitos são o mesmo.
 */
export function textoDosPontosDoEstornoDoCredito(
  p: PontosDaVendaDeCredito | null, conta: { pago: number; volta: number; parcial: unknown },
  comoEstornar: 'PARCIAL' | 'INTEIRO' | null,
): string | null {
  if (!(conta.volta > 0)) return null
  const textos = textosDosPontosDoEstornoDoCredito(p, conta)
  if (conta.parcial) return comoEstornar ? textos[comoEstornar] : null
  return textos.PARCIAL
}

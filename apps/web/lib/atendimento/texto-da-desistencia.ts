/**
 * O texto da desistência no meio do atendimento (AT-20). A3 da 73ª (princípio
 * 3): o "registre aqui" só a quem tem o campo da intercorrência (o Prontuário
 * em Gerenciar); a quem não tem, a janela diz o que vale, sem pedir o que ela
 * não oferece. Puro.
 */
export function textoDaDesistencia(registraClinico: boolean): string {
  return registraClinico
    ? 'O atendimento já começou. Se algo aconteceu ou algum insumo já foi aplicado, registre aqui — vai junto com o cancelamento (sem comissão nem cobrança).'
    : 'O atendimento já começou: o cancelamento vai sem comissão nem cobrança.'
}

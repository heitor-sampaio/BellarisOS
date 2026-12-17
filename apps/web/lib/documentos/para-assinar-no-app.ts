/**
 * O cartão "documentos para assinar" do Início do app (A7 da 63ª; documentos
 * DC-04, princípio 3; decisão do Claude, 02/12). A frase era fixa — "Leia e
 * assine pelo celular, antes do seu atendimento." — e saía com o atendimento
 * já concluído. O "antes do seu atendimento" só vale com um atendimento por vir
 * ligado a um documento a assinar (o do agendamento, uma sessão do plano ou do
 * pacote dele); sem ele, a frase não fala em atendimento.
 */

/** O atendimento por vir: o que ainda não começou (o iniciado já passou do "antes"). */
export const STATUS_ANTES_DO_ATENDIMENTO = ['SCHEDULED', 'CONFIRMED', 'ARRIVED'] as const

/**
 * O que espera a assinatura dela no app: o cartão do Início e a seção "Para
 * assinar" de Documentos contam os mesmos, inclusive o de "faltam dados" (o
 * Heitor, 17/12, fora da lista: "Corrigir" — o cartão não o contava).
 */
export const STATUS_PARA_ASSINAR_NO_APP = ['A_GERAR', 'INCOMPLETO', 'PENDENTE'] as const

export function textoDoParaAssinarNoApp(p: { quantos: number; antesDeUmAtendimento: boolean }): { titulo: string; linha: string } {
  return {
    titulo: p.quantos === 1 ? '1 documento para assinar' : `${p.quantos.toLocaleString('pt-BR')} documentos para assinar`,
    linha:  p.antesDeUmAtendimento ? 'Leia e assine pelo celular, antes do seu atendimento.' : 'Leia e assine pelo celular.',
  }
}

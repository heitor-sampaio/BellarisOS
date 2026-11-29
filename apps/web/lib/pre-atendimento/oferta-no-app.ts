import { fichaDeSaudeVencida } from '@/lib/pre-atendimento/validade'

/**
 * Por qual agendamento a ficha se abre no app (D6 da 48ª; decisão do Claude,
 * 29/11, pelo princípio 3): o DELA, agendado ou confirmado, com o horário por
 * vir — "o próximo agendamento, que tem de ser DELA e estar marcado". É UMA
 * regra: a busca do Início e da página da ficha (`agendamentoDaFichaDeSaude`)
 * lê estes status, e `abrirMinhaFichaDeSaude` confere por ela. O Início
 * oferecia pelo agendamento do cartão, que inclui o "Na clínica" e o "Em
 * atendimento" (`STATUS_DO_PROXIMO`), e a action recusava: "Agendamento não
 * encontrado.".
 */
export const STATUS_QUE_ABREM_A_FICHA = ['SCHEDULED', 'CONFIRMED'] as const

export function abreAFichaPeloAgendamento(
  a: { status: string; scheduled_at: string } | null, agora: Date = new Date(),
): boolean {
  return !!a && (STATUS_QUE_ABREM_A_FICHA as readonly string[]).includes(a.status)
    && new Date(a.scheduled_at).getTime() > agora.getTime()
}

/**
 * O app oferece a ficha de saúde à cliente (15ª A33 = 16ª A11): com o envio
 * automático desligado (o padrão — princípio 6), o pendente nunca nascia, e a
 * cliente com atendimento marcado não tinha onde responder. Com atendimento
 * futuro e sem ficha válida (nunca respondida, ou vencida pela validade da
 * rede), o Início oferece "Responda a sua ficha de saúde"; o pendente nasce
 * no clique DELA (`pre_atendimento_abrir_manual`), não sozinho.
 *
 * Devolve o agendamento por onde a ficha se abre, ou null.
 */
export function ofereceAFichaNoApp(o: {
  /** Já há um pendente (o Início mostra o dele). */
  pendente: boolean
  proximoAgendamentoId: string | null
  /** A rede tem a ficha de saúde ativa. */
  temFichaAtiva: boolean
  /** A última resposta com conteúdo (a ficha gravada vazia não conta). */
  ultimaResposta: string | null
  validadeMeses: number
  /**
   * D7 da 35ª (FI-07, PT-12): as respostas gravadas não cobrem uma obrigatória
   * da ficha ATUAL (`obrigatoriasNovasQueFaltam`, a conta do Finalizar) — a
   * ficha está pendente mesmo dentro da validade.
   */
  faltaObrigatoria?: boolean
  agora?: Date
}): string | null {
  if (o.pendente || !o.proximoAgendamentoId || !o.temFichaAtiva) return null
  if (o.faltaObrigatoria) return o.proximoAgendamentoId
  if (o.ultimaResposta && !fichaDeSaudeVencida(o.ultimaResposta, o.validadeMeses, o.agora)) return null
  return o.proximoAgendamentoId
}

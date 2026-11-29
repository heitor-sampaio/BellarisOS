import { partsInTZ } from '@/lib/datetime'
import { fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'

/** O outro atendimento que bate com o horário (`conflitosDoHorario`, lib/appointments/core). */
export interface ConflitoNoTexto {
  inicio: Date; fim: Date
  unidadeId: string; unidade: string
  /** O fuso da unidade do outro atendimento (FU-02). Sem ele, o do agendamento. */
  fuso?: string | null
}

const hora = (d: Date, fuso?: string) => { const p = partsInTZ(d, fuso); return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` }

/**
 * "das 10:00 às 11:00" — o trecho do aviso de choque da janela de agendar e de
 * remarcar (J-30, A28 da 7ª), com a unidade quando o outro atendimento é de
 * OUTRA (A30). A hora é a do relógio da unidade do outro atendimento, e, num
 * relógio diferente do agendamento, o trecho diz qual (D3 da 47ª; FU-02,
 * princípio 3 — decisão do Claude, 29/11). Puro.
 */
export function trechoDoConflito(ch: ConflitoNoTexto, unidadeDoAgendamento: string, fusoDoAgendamento: string): string {
  const outra = ch.unidadeId !== unidadeDoAgendamento
  const fuso = outra && ch.fuso ? fusoValido(ch.fuso) : fusoValido(fusoDoAgendamento)
  const relogio = fuso !== fusoValido(fusoDoAgendamento) ? ` (${nomeDoFuso(fuso)})` : ''
  return `das ${hora(ch.inicio, fuso)} às ${hora(ch.fim, fuso)}${relogio}${outra && ch.unidade ? `, na unidade ${ch.unidade}` : ''}`
}

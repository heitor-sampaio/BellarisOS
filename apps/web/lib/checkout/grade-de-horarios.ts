import { intervalosDoDia, diaDaSemana, slotsDoDia, type Horario } from '@/lib/agenda/horario'
import { dayKeyTZ, partsInTZ } from '@/lib/datetime'

export interface HorarioDaGrade { hora: string; doProfissional: boolean }

/**
 * A grade de horários do passo de agendamento do checkout do plano (D8 da
 * simulação de 2026-10-29).
 *
 * Era FIXA, das 08:00 às 20:00, para qualquer unidade e profissional: oferecia
 * 12:00 e 12:30 na pausa da unidade e cortava a noite inteira de quem abre até
 * 23:30. Agora cobre a janela da UNIDADE naquele dia (`intervalosDoDia`, de 30
 * em 30 min, cada período sem atravessar a pausa) e marca os horários em que a
 * PROFISSIONAL atende (unidade ∩ dela). A grade da tela oferece só os
 * marcados (`components/shared/grade-de-horarios.tsx`; R15, o Heitor, 26/11:
 * "quem está fora do horário também some das listas (o encaixe só pelo campo
 * de horário)"): o encaixe fora do horário dela, e o que fica fora da própria
 * unidade (madrugada, dia fechado), vão pelo "Outro horário" da tela.
 *
 * `duracao` (D1 da 39ª; AG-07 e AG-10, princípio 3): o horário de quem atende
 * só marca o início em que o atendimento INTEIRO cabe — o fim não atravessa o
 * almoço, a pausa dela nem o fechamento (o último início é o fim da janela
 * menos a duração). É a conta do app da cliente (`computeAvailableSlots`,
 * `slotsDoDia(intervalos, duração)`). A janela da unidade segue de 30 em 30.
 *
 * Os horários dela entram TODOS, mesmo fora da meia hora da unidade (D1 da
 * 55ª; AG-02, AG-10): a pausa das 09:45 às 10:45 faz os dela recomeçarem em
 * 10:45, 11:15…, como no app, e a grade os guardava só quando coincidiam com
 * os da unidade (11:00, 11:30…) — depois da pausa, nenhum.
 *
 * Puro: roda no navegador, com os horários que a action devolve.
 */
export function gradeDoCheckout(
  unidade: Horario | null, profissional: Horario | null, data: string, aPartirDe: string | null = null, duracao = 30,
): HorarioDaGrade[] {
  const dia = diaDaSemana(data)
  const daUnidade = slotsDoDia(intervalosDoDia(unidade, null, dia), 30)
  const dela = new Set(slotsDoDia(intervalosDoDia(unidade, profissional, dia), duracao > 0 ? duracao : 30))
  return [...new Set([...daUnidade, ...dela])].sort()
    .filter(hora => !aPartirDe || hora >= aPartirDe)
    .map(hora => ({ hora, doProfissional: dela.has(hora) }))
}

/**
 * Hoje (no fuso da unidade — F62; sem ele, o de Brasília), o horário de AGORA ("14:05"): a grade não oferece
 * o que já passou (A24 da 6ª simulação: de madrugada, numa unidade 24 h, a
 * sessão do pacote oferecia 00:00–04:00). Noutro dia, nulo.
 */
export function aPartirDeAgora(data: string, agora: Date, fuso?: string): string | null {
  if (dayKeyTZ(agora, fuso) !== data) return null
  const p = partsInTZ(agora, fuso)
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

/**
 * O dia é ANTERIOR a hoje, no fuso da unidade (D1 da 53ª; AG-06, "Não se
 * agenda no passado", e AG-07, a lista deixa de fora o horário que passou):
 * a grade dele fica vazia, sem o encaixe. O `aPartirDeAgora` só limita hoje.
 */
export function diaQueJaPassou(data: string, agora: Date, fuso?: string): boolean {
  return data < dayKeyTZ(agora, fuso)
}

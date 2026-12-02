import type { AgendamentoNaGrade } from '@/lib/agenda/desenho'
import { agendamentosNoDia } from '@/lib/agenda/trecho-do-agendamento'

/**
 * As colunas de quem tem agendamento na unidade e não atende mais nela (AG-68:
 * "a coluna aparece no dia do agendamento"), recortadas ao período MOSTRADO —
 * o dia, ou os 7 da semana. O servidor manda a janela de três meses (a tela
 * troca de dia sem nova leitura); a coluna da desativada aparecia em todo dia
 * dessa janela (D3 da 60ª). Pela mesma régua do cartão (`agendamentosNoDia`):
 * o que atravessa a meia-noite traz a coluna no dia seguinte, e o cancelado à
 * vista, só no dia dele. Os dias e os eventos no relógio da grade ("de parede").
 */
export function colunasDeQuemNaoAtendeNoPeriodo<P extends { id: string }>(
  colunas: readonly P[],
  eventos: readonly (AgendamentoNaGrade & { professionalId: string })[],
  dias: readonly Date[],
): P[] {
  if (!colunas.length) return []
  const comAgendamento = new Set<string>()
  for (const d of dias) for (const { ev } of agendamentosNoDia(eventos, d)) comAgendamento.add(ev.professionalId)
  return colunas.filter(c => comAgendamento.has(c.id))
}

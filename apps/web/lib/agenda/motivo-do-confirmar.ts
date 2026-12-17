/**
 * O motivo ao lado do "Confirmar" desligado nas janelas de agendar e de
 * remarcar (a regra do botão desligado com o motivo; PV-16):
 * - o choque com outro atendimento (R06, o Heitor, 26/11, na página de
 *   perguntas: "Desliga o botão, e os três testes conferem o botão desligado");
 * - o horário bloqueado, da pessoa que atende ou da sala (R07, o Heitor, 26/11,
 *   no chat: "r07 se ta bloqueado não dá pra marcar");
 * - no remarcar, o horário novo que já passou (o Heitor, 25/11);
 * - no agendar, a sala JÁ escolhida que ficou ocupada quando o horário mudou
 *   (R13, o Heitor, 26/11: "Só mostra os horarios, salas e pessoas que estão
 *   livres" — a lista não a oferece mais, e a escolhida fica com o aviso;
 *   decisão do Claude, 26/11);
 * - no remarcar, a sala do agendamento ocupada no horário novo (AG-11: o aviso
 *   de sala está na tela antes de gravar; no remarcar a sala não se escolhe, e
 *   o que resta é outro horário — decisão do Claude, 28/11).
 * O detalhe fica no aviso junto do campo; aqui, só o porquê. O encaixe fora do
 * horário não desliga nada: é permitido. Nulo: o botão segue ligado.
 */
export function motivoDoConfirmarDesligado(o: { choque?: boolean; bloqueio?: boolean; passou?: boolean; salaOcupada?: boolean; salaDoAgendamento?: boolean }): string | null {
  if (o.passou) return 'Escolha outro horário: este já passou.'
  if (o.choque) return 'Escolha outro horário: este bate com outro atendimento.'
  if (o.bloqueio) return 'Escolha outro horário: este está bloqueado.'
  if (o.salaOcupada) return 'Escolha outra sala ou outro horário: esta sala está ocupada.'
  if (o.salaDoAgendamento) return 'Escolha outro horário: a sala do agendamento está ocupada.'
  return null
}

/**
 * O "Confirmar novo horário" sem horário novo, ou no mesmo horário de agora: o
 * botão desligava sem dizer por quê (o Heitor, 17/12, fora da lista:
 * "Corrigir"). `novo` e `atual` no formato do campo (`AAAA-MM-DDTHH:MM`).
 */
export function motivoDoNovoHorarioDesligado(o: { novo: string; atual: string }): string | null {
  if (!o.novo) return 'Escolha o novo horário.'
  if (o.novo === o.atual) return 'Escolha um horário diferente do atual.'
  return null
}

/**
 * O "Confirmar cancelamento" sem o motivo escrito (o motivo é obrigatório e
 * vai no aviso à cliente): o botão desligava sem dizer por quê (o Heitor,
 * 17/12, fora da lista: "Corrigir"). A mesma frase do cancelar do voucher.
 */
export function motivoDoCancelarDesligado(motivo: string): string | null {
  return motivo.trim() ? null : 'Escreva o motivo para confirmar.'
}

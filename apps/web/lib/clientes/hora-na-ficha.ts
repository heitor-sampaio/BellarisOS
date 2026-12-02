import { formatarNoFuso, diaRelativo } from '@/lib/formatar-no-fuso'
import { fusoValido } from '@/lib/unidades/fuso'
import { relogioSeOutro } from '@/lib/unidades/hora-da-unidade'

/**
 * A hora de um agendamento na ficha da cliente (D3 da 30ª simulação;
 * indicadores:FU-02, "todo dia e toda hora de uma unidade saem no fuso dela").
 * A ficha é da REDE e mostra agendamentos de várias unidades: cada um sai no
 * relógio da unidade DELE e, quando não é o da tela, diz qual é — a regra da
 * agenda e do dashboard (`relogioSeOutro`, 26ª simulação). Sem o fuso da
 * unidade (dado antigo), o da tela. Puro: roda no servidor e no navegador.
 */
export function quandoNaFicha(
  instante: string, fusoDoAgendamento: string | null | undefined, fusoDaTela: string, padrao: string,
): string {
  const fuso = fusoDoAgendamento ? fusoValido(fusoDoAgendamento) : fusoDaTela
  const relogio = relogioSeOutro(fuso, fusoDaTela)
  return `${formatarNoFuso(instante, padrao, fuso)}${relogio ? ` (${relogio})` : ''}`
}

/**
 * O relógio de um evento da "Linha do tempo" (A1 da 61ª; FU-04): a linha só
 * mostra a hora em "Hoje" e "Ontem" (no dia da unidade do evento); com ela à
 * mostra e o evento noutro relógio que o da tela, o nome dele ("horário de
 * Cuiabá"). O relógio da tela, o cabeçalho diz. Sem hora ou sem o fuso do
 * evento, nulo.
 */
export function relogioDaLinhaDoTempo(
  instante: string, fusoDoEvento: string | null | undefined, fusoDaTela: string, agora: Date = new Date(),
): string | null {
  if (!fusoDoEvento) return null
  if (!diaRelativo(instante, fusoValido(fusoDoEvento), agora)) return null
  return relogioSeOutro(fusoDoEvento, fusoDaTela)
}

/** Só o dia (o histórico), no dia da unidade do agendamento — sem o relógio. */
export function diaNaFicha(instante: string, fuso: string, padrao: string): string {
  return formatarNoFuso(instante, padrao, fusoValido(fuso))
}

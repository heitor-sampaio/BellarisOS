import { instanteNoFuso } from '@/lib/datetime'

/**
 * O relógio do agendar pelo card do CRM (A3 da 65ª e a revisão dela; FU-02 e
 * FU-04). Os horários livres vêm no relógio da UNIDADE escolhida
 * (`computeAvailableSlots`); no portal da rede com unidades em fusos
 * diferentes, a tela está em Brasília. Puro: roda no navegador e no teste.
 */

/** Hoje (AAAA-MM-DD) no relógio dado: a data em que a janela abre. */
export function hojeNoFuso(fuso: string, agora: Date = new Date()): string {
  return agora.toLocaleDateString('en-CA', { timeZone: fuso })
}

/**
 * O instante (ISO) da hora escolhida: a hora da parede da unidade, no relógio
 * dela. Antes de o fuso da unidade chegar, o da tela.
 */
export function instanteDoAgendarPeloCard(p: { date: string; slot: string; fusoDaUnidade: string | null; fusoDaTela: string }): string {
  return instanteNoFuso(p.date, p.slot, p.fusoDaUnidade ?? p.fusoDaTela).toISOString()
}

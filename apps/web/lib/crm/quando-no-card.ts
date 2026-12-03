import { fusoValido } from '@/lib/unidades/fuso'
import { comORelogio, relogioSeOutro } from '@/lib/unidades/hora-da-unidade'

/**
 * O "Agendado 06/11 10:30" do card do CRM (A18 da 7ª), no relógio da unidade
 * do agendamento e, quando ele não é o da tela, com o nome dele: "03/12 03:30
 * (horário de Manaus)" (revisão da A3 da 65ª; FU-02, FU-04 e a hora de outra
 * unidade, D3 da 26ª, `horaNaUnidadeDele`). No relógio da tela, só a hora: a
 * nota da tela diz o resto. Sem a unidade, o relógio da tela. Puro.
 */
export function quandoNoCard(iso: string, fusoDele: string | null | undefined, fusoDaTela: string): string {
  const fuso = fusoValido(fusoDele ?? fusoDaTela)
  const d = new Date(iso)
  const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: fuso })
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso })
  return comORelogio({ hora: `${dia} ${hora}`, relogio: relogioSeOutro(fuso, fusoDaTela) })
}

/** O relógio do agendamento é o da tela? Então a tela diz a nota dela. */
export function noRelogioDaTela(fusoDele: string | null | undefined, fusoDaTela: string): boolean {
  return relogioSeOutro(fusoDele ?? fusoDaTela, fusoDaTela) === null
}

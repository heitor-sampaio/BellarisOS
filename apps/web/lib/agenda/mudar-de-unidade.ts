/**
 * Os textos do "Mudar de unidade" da janela do agendamento (A6 da 57ª; AG-40,
 * FU-02, princípio 3). O instante fica; quando o relógio da unidade nova é
 * outro, a tela diz a hora nele, junto do nome dela ("16:00 em Mutamba
 * Morrinhos"), sem nota que explique fusos; fora de Brasília, a hora chega
 * do servidor com o nome do relógio ("07:00 (horário de Rio Branco)", A3 da
 * 66ª, FU-04). Com o mesmo relógio, como era.
 * Puro: roda no navegador.
 */

/** O que fica dito sob as escolhas: a hora na unidade nova, ou que o horário fica. */
export function textoDoHorarioAoMudar(nome: string, horaNova: string | null): string {
  return horaNova
    ? `Fica às ${horaNova} em ${nome}. Para mudar o horário, use o Remarcar.`
    : 'O horário fica o mesmo; para mudar o horário, use o Remarcar.'
}

/** Para onde vai: "as 16:00 em Mutamba Morrinhos" (com o dia, quando muda), ou só o nome. */
export function destinoDaMudanca(nome: string, horaNova: string | null): string {
  return horaNova ? `as ${horaNova} em ${nome}` : nome
}

/** A pergunta antes de mudar. */
export function perguntaDaMudanca({ de, nome, horaNova, quem }: {
  de: string | null; nome: string; horaNova: string | null; quem: string
}): string {
  return `Mudar o agendamento${de ? ` de ${de}` : ''} para ${destinoDaMudanca(nome, horaNova)}, com ${quem}? A cliente é avisada da unidade nova.`
}

/**
 * O "Mudar de unidade" só aparece quando há para onde mudar (A6 da 65ª;
 * AG-40, "das que alcança"; princípio 7): outra unidade ATIVA ao alcance de
 * quem abre, que não a do agendamento. `aoAlcance` é a mesma lista que a
 * janela oferece (`unidadesAtivasAoAlcance`).
 */
export function haParaOndeMudar(aoAlcance: readonly string[], unidadeDoAgendamento: string | null | undefined): boolean {
  return aoAlcance.some(id => id !== unidadeDoAgendamento)
}

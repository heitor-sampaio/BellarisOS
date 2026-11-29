/** Quem realiza o procedimento na unidade do horário novo (`quemRealizaNoRemarcar`); `atual` é a do agendamento. */
export interface PessoaDoRemarcar { id: string; nome: string; atual: boolean }

/**
 * O "Com quem?" do remarcar do app (A59, 22ª A42): se a mesma profissional
 * segue no horário novo, se o app oferece os chips "Só com X" / "Sem
 * preferência" e as outras pessoas da lista — tudo da unidade ESCOLHIDA para o
 * horário novo (decisão do Claude, 29/11, pela AG-50 e pela AG-52). Puro.
 */
export function comQuemNoRemarcar(a: {
  /** O horário novo é noutra unidade (A15). */
  outraUnidade: boolean
  /** Da página: a profissional do agendamento atende na unidade escolhida (`atende_em`). */
  comAMesmaNaUnidade: boolean
  /** Da página: mais de uma pessoa realiza o procedimento na unidade DO AGENDAMENTO. */
  ofereceSemPreferencia: boolean
  /** Quem realiza na unidade escolhida; nulo enquanto a lista não chega. */
  pessoas: readonly PessoaDoRemarcar[] | null
}): { comAMesma: boolean; ofereceComQuem: boolean; outras: PessoaDoRemarcar[] } {
  // Noutra unidade, a da lista: a atual segue se REALIZA lá (D12 da 47ª; AG-50 e
  // AG-52), e os chips aparecem com mais alguém para escolher. Na unidade do
  // agendamento, a página já disse (A59).
  const comAMesma = !a.outraUnidade || (a.pessoas ? a.pessoas.some(x => x.atual) : a.comAMesmaNaUnidade)
  const maisDeUma = a.outraUnidade ? (a.pessoas?.length ?? 0) > 1 : a.ofereceSemPreferencia
  return {
    comAMesma,
    ofereceComQuem: comAMesma && maisDeUma,
    outras: (a.pessoas ?? []).filter(x => !x.atual),
  }
}

/**
 * O aviso de quem fica com o horário novo noutra unidade, quando a de hoje não
 * segue: ela atende lá e não realiza o procedimento, ou não atende lá
 * (princípio 7: a mensagem curta e certa — decisão do Claude, 29/11). Puro.
 */
export function avisoDeQuemFicaNoRemarcar(a: {
  profissional: string | null; procedimento: string | null; unidade: string | null
  /** Ela atende na unidade escolhida (`atende_em`). */
  atendeLa: boolean
}): string {
  if (!a.profissional) return 'O horário novo fica com quem estiver livre lá.'
  const onde = a.unidade ? `em ${a.unidade}` : 'nesta unidade'
  const motivo = a.atendeLa
    ? `não realiza ${a.procedimento ?? 'este procedimento'} ${onde}`
    : `não atende ${onde}`
  return `${a.profissional} ${motivo}: o horário novo fica com quem estiver livre lá.`
}

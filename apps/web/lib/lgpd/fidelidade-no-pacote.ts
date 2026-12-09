/**
 * D5 da 74ª (fidelidade:PG-02; crm-inbox:LG-11; decisão do Claude): a conta de pontos no pacote da LGPD.
 * Com o programa desligado, a conta sem nenhum lançamento é só o registro que o sistema abriu ao
 * cadastrar: não há ponto nenhum dela a entregar, e o PDF dizia "Saldo de pontos: 0" numa rede sem
 * fidelidade. Fica de fora do JSON e do PDF. Com lançamento (o programa já foi ligado), os pontos são
 * dela e vão, ligado ou não.
 */
export function contaDePontosNoPacote<C extends { loyalty_transactions?: unknown[] | null }>(
  conta: C | null, programaLigado: boolean,
): C | null {
  if (!conta) return null
  if (programaLigado) return conta
  return (conta.loyalty_transactions ?? []).length > 0 ? conta : null
}

/**
 * D1 da 75ª (fidelidade:PG-02; crm-inbox:LG-11; decisão do Claude): a seção "Programa de fidelidade" do
 * pacote (PDF e JSON). Com o programa desligado e sem conta que teve lançamento (`contaDePontosNoPacote`
 * já tirou a vazia), a seção não vai: o PDF dizia "Sem conta de fidelidade." numa rede sem fidelidade.
 */
export function secaoDeFidelidadeNoPacote(conta: object | null, programaLigado: boolean): boolean {
  return programaLigado || conta != null
}

/** D1 da 75ª: o que o pacote traz, nas palavras do cartão do app — os pontos só com o programa ligado. */
export function oQueOPacoteTrazNoApp(programaLigado: boolean): { dica: string; jaPode: string } {
  return programaLigado
    ? { dica: 'cadastro, agendamentos, atendimentos, pagamentos e pontos', jaPode: 'o cadastro, os agendamentos, os pagamentos e os pontos' }
    : { dica: 'cadastro, agendamentos, atendimentos e pagamentos', jaPode: 'o cadastro, os agendamentos e os pagamentos' }
}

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

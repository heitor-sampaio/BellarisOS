/**
 * O e-mail que vai à ficha que nasce da oportunidade (A9 da 51ª; princípio 3:
 * o dado que a rede já deu não some no caminho). O e-mail é da PESSOA
 * (`contacts.email`); o card tem a sua cópia (`leads.email`, crm-inbox.md
 * §9.2.1). Vale a regra do "Cadastrar como cliente" do inbox (A16 da 5ª): o da
 * pessoa e, sem ele, o do card. Sem nenhum, nulo.
 */
export function emailParaAFicha(daPessoa: string | null | undefined, daCopia: string | null | undefined): string | null {
  const limpo = (v: string | null | undefined) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null)
  return limpo(daPessoa) ?? limpo(daCopia)
}

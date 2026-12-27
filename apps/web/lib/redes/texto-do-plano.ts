/**
 * Como a tela da CLÍNICA fala do plano dela (J-7, 2026-10-30): a rede em
 * teste aparecia como "PLANO —" na aba Geral, e a Assinatura dizia "Todas as
 * funcionalidades, sem limite" — mas o Copilot NÃO libera sem plano, fora do teste
 * (`copilotNoPlano`, lib/copilot/disponivel.ts: ele custa por uso). Sem plano,
 * todo o resto está liberado (`ctx.plano` nulo = tudo, lib/auth.ts).
 */

/** O nome do plano na aba Geral: o do plano, "Teste grátis" ou "Sem plano definido". */
export function nomeDoPlanoNaTela(planName: string | null, planStatus: string | null): string {
  if (planName) return planName
  return planStatus === 'trial' ? 'Teste grátis' : 'Sem plano definido'
}

/**
 * O que a rede SEM plano tem (Configurações → Assinatura). No app, sem o "ele
 * entra com um plano que o inclua" (o Heitor, 2026-12-03: "pelo app, não dá
 * pra contrar adicional e nem mudar plano, apenas pela versão desktop").
 */
/** Como o Copilot entra, no aviso do Copilot fora do plano. */
export const COMO_O_COPILOT_ENTRA = 'Ele entra com um plano que o inclua, ou como adicional, se o plano oferecer.'

export function oQueSemPlanoLibera(planStatus: string | null, noApp = false): string {
  // O teste grátis tem o Copilot (o Heitor, 27/12: "o teste gratis é pra liberar o copilot tb").
  if (planStatus === 'trial') return 'Teste grátis: tudo liberado, inclusive o Copilot.'
  return noApp
    ? 'Todas as funcionalidades, sem limite, menos o Copilot.'
    : 'Todas as funcionalidades, sem limite, menos o Copilot: ele entra com um plano que o inclua.'
}

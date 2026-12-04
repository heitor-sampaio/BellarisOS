/**
 * Como a tela da CLÍNICA fala do plano dela (J-7, 2026-10-30): a rede em
 * teste aparecia como "PLANO —" na aba Geral, e a Assinatura dizia "Todas as
 * funcionalidades, sem limite" — mas o Copilot NÃO libera sem plano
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
/**
 * Como o Copilot entra, no aviso do Copilot fora do plano (A2 da 68ª,
 * princípio 3). No teste grátis, só com um plano: a Assinatura do teste não
 * oferece adicional (os adicionais são do plano), e diz o mesmo
 * (`oQueSemPlanoLibera`).
 */
export function comoOCopilotEntra(emTeste: boolean): string {
  return emTeste
    ? 'Ele entra com um plano que o inclua.'
    : 'Ele entra com um plano que o inclua, ou como adicional, se o plano oferecer.'
}

export function oQueSemPlanoLibera(planStatus: string | null, noApp = false): string {
  if (noApp) return planStatus === 'trial' ? 'Teste grátis: tudo, menos o Copilot.' : 'Todas as funcionalidades, sem limite, menos o Copilot.'
  return planStatus === 'trial'
    ? 'Teste grátis: tudo, menos o Copilot. Ele entra com um plano que o inclua.'
    : 'Todas as funcionalidades, sem limite, menos o Copilot: ele entra com um plano que o inclua.'
}

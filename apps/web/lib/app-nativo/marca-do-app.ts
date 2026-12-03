/**
 * A marca que a casca Capacitor (`apps/native`, `appendUserAgent`) põe no FIM
 * do user-agent do WebView. Serve para o servidor saber que o pedido vem do
 * app (o Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem
 * mudar plano, apenas pela versão desktop"). Procura-se com `includes`, nunca
 * por igualdade: o resto do user-agent é o do WebView.
 *
 * Pura, sem import de servidor: a tela também a usa (`lib/app-nativo/no-app.ts`).
 */
export const MARCA_DO_APP = 'BellarisOSApp'

export function ehUserAgentDoApp(userAgent: string | null | undefined): boolean {
  return !!userAgent && userAgent.includes(MARCA_DO_APP)
}

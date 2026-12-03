import 'server-only'
import { headers } from 'next/headers'
import { ehUserAgentDoApp } from '@/lib/app-nativo/marca-do-app'

/**
 * Este pedido vem do app (Android)? Lê o user-agent do pedido e procura a
 * marca `BellarisOSApp`. A versão do app que já está na Play não a manda: a
 * tela confere também o Capacitor (`useNoApp`), e a action só recusa o que
 * chega com a marca.
 */
export async function pedidoVemDoApp(): Promise<boolean> {
  return ehUserAgentDoApp((await headers()).get('user-agent'))
}

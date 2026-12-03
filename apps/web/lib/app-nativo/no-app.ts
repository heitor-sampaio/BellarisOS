import { useSyncExternalStore } from 'react'
import { ehUserAgentDoApp } from '@/lib/app-nativo/marca-do-app'

/**
 * A tela está dentro do app (a casca Capacitor)? O servidor diz pelo
 * user-agent (`pedidoVemDoApp`); no navegador, confere de novo a marca e o
 * `Capacitor.isNativePlatform()`, porque a versão que já está na Play não manda
 * a marca. O `window.Capacitor` a casca injeta antes da página carregar.
 */
function noAppPeloNavegador(): boolean {
  if (typeof window === 'undefined') return false
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return !!capacitor?.isNativePlatform?.() || ehUserAgentDoApp(navigator.userAgent)
}

const semAssinatura = () => () => {}

export function useNoApp(doServidor: boolean): boolean {
  const doNavegador = useSyncExternalStore(semAssinatura, noAppPeloNavegador, () => false)
  return doServidor || doNavegador
}

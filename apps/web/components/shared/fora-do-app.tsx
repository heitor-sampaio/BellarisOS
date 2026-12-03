'use client'

import type { ReactNode } from 'react'
import { useNoApp } from '@/lib/app-nativo/no-app'

/**
 * O que só aparece FORA do app: contratar, mudar de plano, onde se paga (o
 * Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar
 * plano, apenas pela versão desktop"; "No app, os links de pagar somem").
 * Para tela do servidor, que não tem hook. `senao` é o que o app mostra no lugar.
 */
export function ForaDoApp({ noApp, children, senao = null }: { noApp: boolean; children: ReactNode; senao?: ReactNode }) {
  return useNoApp(noApp) ? <>{senao}</> : <>{children}</>
}

'use client'
import { createContext, useContext, type ReactNode } from 'react'

/**
 * As unidades ATIVAS ao alcance de quem abre a tela (A6 da 65ª; AG-40): os
 * layouts dos dois portais leem `unidadesAtivasAoAlcance` no servidor e as põem
 * aqui, e o "Mudar de unidade" da janela do agendamento só aparece quando há
 * outra (`haParaOndeMudar`). Fora dos portais (sem o provedor), nenhuma.
 */
const UnidadesAoAlcance = createContext<readonly string[]>([])

export function UnidadesAoAlcanceProvider({ ids, children }: { ids: readonly string[]; children: ReactNode }) {
  return <UnidadesAoAlcance.Provider value={ids}>{children}</UnidadesAoAlcance.Provider>
}

export function useUnidadesAoAlcance(): readonly string[] {
  return useContext(UnidadesAoAlcance)
}

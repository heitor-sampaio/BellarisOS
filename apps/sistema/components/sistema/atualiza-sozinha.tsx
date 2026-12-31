'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Relê a página de tempos em tempos, só com a aba à vista. */
export function AtualizaSozinha({ segundos }: { segundos: number }) {
  const router = useRouter()
  useEffect(() => {
    const relogio = setInterval(() => { if (document.visibilityState === 'visible') router.refresh() }, segundos * 1000)
    return () => clearInterval(relogio)
  }, [router, segundos])
  return null
}

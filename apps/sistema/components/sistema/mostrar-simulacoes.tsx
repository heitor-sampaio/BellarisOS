'use client'

import { useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { rotaComParams } from '@estetica-os/nucleo/lib/query-params'

/** Liga e desliga as redes de simulação na lista (`?sim=1`), sem mexer nos outros filtros. */
export function MostrarSimulacoes() {
  const pathname = usePathname()
  const params = useSearchParams()
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const ligado = params.get('sim') === '1'
  const destino = rotaComParams(pathname, params, { sim: ligado ? null : '1' })
  return (
    <Link href={destino} className="filtro-toggle" aria-pressed={ligado} aria-busy={pendente || undefined} scroll={false}
      onNavigate={e => { e.preventDefault(); iniciar(() => router.push(destino, { scroll: false })) }}>
      {pendente && <Loader2 size={13} className="animate-spin" aria-hidden />}
      Mostrar simulações
    </Link>
  )
}

'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { rotaComParams } from '@estetica-os/nucleo/lib/query-params'

/** Liga e desliga as redes de simulação na lista (`?sim=1`), sem mexer nos outros filtros. */
export function MostrarSimulacoes() {
  const pathname = usePathname()
  const params = useSearchParams()
  const ligado = params.get('sim') === '1'
  return (
    <Link href={rotaComParams(pathname, params, { sim: ligado ? null : '1' })} className="filtro-toggle" aria-pressed={ligado} scroll={false}>
      Mostrar simulações
    </Link>
  )
}

import type { NextRequest } from 'next/server'
import { origemPublica } from '@/lib/origem'

/**
 * O pedido que AGE pela sessão (POST) vem da própria página: os hosts
 * *.bellarisos.com são o mesmo SITE, e o cookie lax iria junto de um deles.
 */
export function origemConfere(req: NextRequest): boolean {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return false
  const origem = req.headers.get('origin')
  return !!origem && origem === origemPublica(req)
}

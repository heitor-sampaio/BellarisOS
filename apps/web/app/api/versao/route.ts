import { NextResponse } from 'next/server'
import { versaoDoServidor } from '@/lib/versao/do-servidor'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** A versão no ar, para o aviso de versão nova. Pública: o Next já a põe em toda página. */
export function GET() {
  return NextResponse.json({ versao: versaoDoServidor() }, { headers: { 'cache-control': 'no-store' } })
}

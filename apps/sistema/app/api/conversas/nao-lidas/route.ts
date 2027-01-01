import { NextResponse } from 'next/server'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { conversasNaoLidas } from '@/lib/conversas/ler'

/** O número do menu, relido quando o sinal das Conversas toca. */
export async function GET() {
  await getPlatformContext({ verSistema: true })
  return NextResponse.json({ naoLidas: await conversasNaoLidas() })
}

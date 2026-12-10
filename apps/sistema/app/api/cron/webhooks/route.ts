import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { enviarPendentes } from '@/lib/webhooks/enviar'
import { mensagemDoErro } from '@estetica-os/nucleo/lib/db'

/**
 * O envio dos webhooks do sistema (desenho de 2026-12-09): manda o que está na
 * fila e tenta de novo o que falhou. A primeira tentativa sai do `after()` do
 * webhook do Asaas; este cron é a rede de segurança e as novas tentativas.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization') ?? ''
  const secret = process.env.CRON_SECRET
  if (!secret || !iguais(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const { enviados, falhas } = await enviarPendentes()
    return NextResponse.json({ ok: true, enviados, falhas })
  } catch (e) {
    console.error('[cron/webhooks]', mensagemDoErro(e))
    return NextResponse.json({ error: mensagemDoErro(e) }, { status: 500 })
  }
}

/** Compara em tempo constante: o tempo da recusa não diz quanto do segredo bateu. */
function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

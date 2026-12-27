import { NextRequest, NextResponse } from 'next/server'
import { enviarEmailsDoTeste } from '@/lib/emails-do-teste/enviar'

/**
 * Os e-mails do teste grátis, de hora em hora: o da vez de cada rede, a partir
 * das 9h de Brasília, e o que falhou na hora anterior. A falha de um envio fica
 * na janela da rede, no Sistema, e não derruba o cron.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    return NextResponse.json({ ok: true, ...await enviarEmailsDoTeste() })
  } catch (e) {
    console.error('[cron/emails-do-teste]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Não deu para ler a fila.' }, { status: 500 })
  }
}

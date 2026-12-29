import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

/** Apaga o registro de uso de mais de 12 meses (`uso_do_sistema`): a tela olha até 90 dias. */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const DIAS = 365

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const limite = new Date(Date.now() - DIAS * 86_400_000).toISOString().slice(0, 10)
  const { count, error } = await createAdminClient().from('uso_do_sistema').delete({ count: 'exact' }).lt('dia', limite)
  if (error) {
    console.error('[cron/uso-retencao]', error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, apagadas: count ?? 0 })
}

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import { redeEstaBloqueada } from '@/lib/redes/bloqueio'
import { conferirSaude } from '@/lib/whatsapp/saude'
import { avisarGasto } from '@/lib/whatsapp/gasto'

/**
 * A saúde de cada número oficial e o gasto do mês, de hora em hora (o Heitor, 28/12/2026). Fica de fora
 * o número desligado ou removido e a rede bloqueada. `?rede=` recorta uma rede (os testes passam a
 * [e2e]; o cron, nenhuma).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 300
const JUNTOS = 8

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || (req.headers.get('authorization') ?? '') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const admin = createAdminClient()
    const pedida = req.nextUrl.searchParams.get('rede')
    const rede = pedida && /^[0-9a-f-]{36}$/i.test(pedida) ? pedida : null
    const [numeros, limites] = await Promise.all([
      lerTodas<{ id: string; tenant_id: string }>((de, ate) => {
        const q = admin.from('whatsapp_numbers').select('id, tenant_id').eq('provider', 'official').eq('is_active', true).is('removido_em', null)
        return (rede ? q.eq('tenant_id', rede) : q).order('id').range(de, ate)
      }, 'listar os números oficiais'),
      lerTodas<{ tenant_id: string }>((de, ate) => {
        const q = admin.from('whatsapp_gasto_limites').select('tenant_id')
        return (rede ? q.eq('tenant_id', rede) : q).order('tenant_id').range(de, ate)
      }, 'listar os limites de gasto'),
    ])
    const bloqueadas = new Set<string>()
    for (const t of new Set([...numeros, ...limites].map(x => x.tenant_id))) if (await redeEstaBloqueada(t)) bloqueadas.add(t)

    let falhas = 0
    // Um que falha não segura os outros.
    const cada = async <T extends { tenant_id: string }>(itens: T[], fazer: (item: T) => Promise<unknown>) => {
      const fila = itens.filter(i => !bloqueadas.has(i.tenant_id))
      for (let i = 0; i < fila.length; i += JUNTOS) {
        for (const r of await Promise.allSettled(fila.slice(i, i + JUNTOS).map(fazer))) {
          if (r.status === 'rejected') { falhas += 1; console.error('[cron whatsapp-saude]', (r.reason as Error).message) }
        }
      }
      return fila.length
    }
    const conferidos = await cada(numeros, n => conferirSaude(n.id))
    const comLimite = await cada(limites, l => avisarGasto(l.tenant_id))
    return NextResponse.json({ ok: falhas === 0, conferidos, comLimite, falhas }, { status: falhas ? 500 : 200 })
  } catch (e) {
    console.error('[cron whatsapp-saude]', (e as Error).message)
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

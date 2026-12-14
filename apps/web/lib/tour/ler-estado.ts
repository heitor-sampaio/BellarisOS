import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import type { EstadoDoTour } from './estado'

/** O estado do tour da pessoa, lido na hora pelo servidor (não passa pelo cache do membro). */
export async function lerEstadoDoTour(internalUserId: string): Promise<{ estado: EstadoDoTour; parada: string | null }> {
  const linha = await ler(createAdminClient()
    .from('users')
    .select('tour_estado, tour_parada')
    .eq('id', internalUserId)
    .maybeSingle(), 'ler o tour da pessoa')
  const l = linha as { tour_estado?: EstadoDoTour; tour_parada?: string | null } | null
  return { estado: l?.tour_estado ?? 'concluido', parada: l?.tour_parada ?? null }
}

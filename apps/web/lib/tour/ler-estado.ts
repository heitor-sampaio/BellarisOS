import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { EstadoDoTour } from './estado'

/**
 * O estado do tour da pessoa, lido na hora pelo servidor (não passa pelo cache
 * do membro), na linha dela e da rede dela. É acessório, como o sino: a falha
 * da leitura não derruba o portal; vale "concluído" (o tour não abre sozinho).
 */
export async function lerEstadoDoTour(internalUserId: string, tenantId: string): Promise<{ estado: EstadoDoTour; parada: string | null }> {
  const { data, error } = await createAdminClient()
    .from('users')
    .select('tour_estado, tour_parada')
    .eq('id', internalUserId)
    .eq('tenant_id', tenantId)
    .maybeSingle()
  if (error) console.error('[tour] ler o estado:', error.message)
  const l = data as { tour_estado?: EstadoDoTour; tour_parada?: string | null } | null
  return { estado: l?.tour_estado ?? 'concluido', parada: l?.tour_parada ?? null }
}

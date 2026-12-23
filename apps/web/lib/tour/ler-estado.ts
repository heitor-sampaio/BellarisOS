import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { EstadoDoTour } from './estado'

/**
 * O estado do tour da pessoa, lido na hora pelo servidor (não passa pelo cache
 * do membro), na linha dela e da rede dela. É acessório, como o sino: a falha
 * da leitura não derruba o portal; vale "concluído" (o tour não abre sozinho).
 */
export async function lerEstadoDoTour(internalUserId: string, tenantId: string): Promise<{ estado: EstadoDoTour; parada: string | null; novidadesDesde?: string }> {
  const { data, error } = await createAdminClient()
    .from('users')
    .select('tour_estado, tour_parada, created_at, novidades_vistas_ate')
    .eq('id', internalUserId)
    .eq('tenant_id', tenantId)
    .maybeSingle()
  if (error) console.error('[tour] ler o estado:', error.message)
  const l = data as { tour_estado?: EstadoDoTour; tour_parada?: string | null; created_at?: string; novidades_vistas_ate?: string | null } | null
  // As novidades valem desde a última que ela viu, ou desde o dia em que entrou. Sem a leitura, nenhuma.
  const novidadesDesde = [l?.created_at?.slice(0, 10), l?.novidades_vistas_ate].filter((d): d is string => !!d).sort().at(-1)
  return { estado: l?.tour_estado ?? 'concluido', parada: l?.tour_parada ?? null, novidadesDesde }
}

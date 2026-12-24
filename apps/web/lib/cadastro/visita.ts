import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ehVisita = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

/** Liga a visita à rede que nasceu. É medição: falhar não atrapalha o cadastro. */
export async function visitaConcluida(id: unknown, tenantId: string): Promise<void> {
  if (!ehVisita(id)) return
  try {
    const { error } = await createAdminClient().rpc('cadastro_visita_concluida', { p_id: id, p_tenant: tenantId })
    if (error) console.error('[cadastro] visita concluída:', error.message)
  } catch (e) { console.error('[cadastro] visita concluída:', (e as Error).message) }
}

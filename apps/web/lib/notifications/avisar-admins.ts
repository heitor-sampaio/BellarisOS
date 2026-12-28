import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { adminsDaRede } from '@/lib/equipe/admin-da-rede'
import { notifyUser } from '@/lib/notifications/notify'

/** No sino e no celular das Admins da rede que estão ativas. */
export async function avisarAdminsDaRede(tenantId: string, aviso: { type: string; title: string; body: string; data: Record<string, string> }): Promise<void> {
  const admin = createAdminClient()
  const quem = await ler(admin.from('users').select('id').eq('tenant_id', tenantId).eq('is_active', true)
    .in('id', [...await adminsDaRede(admin, tenantId)]), 'listar as Admins da rede') as { id: string }[] | null
  await Promise.allSettled((quem ?? []).map(u => notifyUser(admin, u.id, aviso)))
}

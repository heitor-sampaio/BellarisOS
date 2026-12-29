import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { tentar } from '@/lib/db'

/**
 * Anota que a pessoa abriu a funcionalidade hoje (docs/regras/plataforma.md, "O
 * uso das funcionalidades"). Uma linha por dia; a falha fica só no log. Sem a
 * pessoa, é o portal da cliente.
 */
export async function registrarUso(tenantId: string, userId: string | null, chave: string): Promise<void> {
  await tentar(createAdminClient().from('uso_do_sistema')
    .upsert({ tenant_id: tenantId, user_id: userId, chave }, { onConflict: 'tenant_id,user_id,chave,dia', ignoreDuplicates: true }),
    'anotar o uso')
}

import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { emSessaoDeSuporte } from '@/lib/suporte/sessao'
import { cargoEhAdminDaRede } from '@/lib/equipe/admin-da-rede'
import { ler } from '@/lib/db'

/**
 * Na troca de senha, o "Excluir minha conta" da EQUIPE (R86, o Heitor,
 * 2026-12-03): só para o membro ativo da sessão, fora da sessão de suporte.
 * `ultimaAdmin` troca o botão pela linha do caminho (a última Admin ativa da
 * rede não exclui). Nulo: não mostra nada (cliente, sem sessão, suporte).
 */
export async function exclusaoDaEquipe(): Promise<{ ultimaAdmin: boolean } | null> {
  try {
    const { data } = await (await createClient()).auth.getClaims()
    const claims = data?.claims
    if (!claims?.sub) return null
    const meta = (claims.app_metadata ?? {}) as { role?: string; tenant_id?: string | null; plataforma?: string }
    if (meta.plataforma || meta.role === 'CLIENT' || !meta.tenant_id) return null
    if (await emSessaoDeSuporte()) return null

    const admin = createAdminClient()
    const membro = await ler(admin.from('users').select('id, tenant_id, role_id, is_active')
      .eq('auth_id', claims.sub).maybeSingle(), 'achar o membro da sessão') as
      { id: string; tenant_id: string; role_id: string | null; is_active: boolean } | null
    if (!membro?.is_active) return null
    if (!(await cargoEhAdminDaRede(admin, membro.tenant_id, membro.role_id))) return { ultimaAdmin: false }
    const outras = await ler(admin.from('users').select('id')
      .eq('tenant_id', membro.tenant_id).eq('role_id', membro.role_id!).eq('is_active', true).neq('id', membro.id)
      .limit(1), 'contar as Admins da rede') as { id: string }[] | null
    return { ultimaAdmin: (outras ?? []).length === 0 }
  } catch {
    return null
  }
}

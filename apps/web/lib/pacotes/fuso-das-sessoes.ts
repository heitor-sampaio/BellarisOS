import 'server-only'
import { ler } from '@/lib/db'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { PreviaDoCancelamento } from '@/lib/pacotes/cancelamento'

/**
 * D2 da 71ª (FU-02, FU-04; PA-12): a prévia do cancelamento (pacote e plano)
 * leva o fuso da unidade de cada sessão já agendada, e a janela escreve a hora
 * no relógio dela. A conta continua do banco; aqui só o relógio, com o filtro
 * da rede.
 */
export async function comOFusoDasSessoes<P extends Pick<PreviaDoCancelamento, 'agendamentos'>>(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, previa: P,
): Promise<P> {
  const ids = previa.agendamentos.map(a => a.id)
  if (ids.length === 0) return previa
  const lidos = await ler(admin.from('appointments').select('id, branches!inner(tenant_id, fuso)')
    .eq('branches.tenant_id', tenantId).in('id', ids), 'ler o relógio das sessões agendadas') as
    { id: string; branches: { fuso: string | null } | null }[] | null
  const fusoDe = new Map((lidos ?? []).map(l => [l.id, l.branches?.fuso ?? null]))
  return { ...previa, agendamentos: previa.agendamentos.map(a => ({ ...a, fuso: fusoDe.get(a.id) ?? null })) }
}

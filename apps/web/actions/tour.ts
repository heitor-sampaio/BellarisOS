'use server'

import { z } from 'zod'
import { getTenantContext } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar } from '@/lib/db'

/**
 * Grava o estado do tour da própria pessoa (o Heitor, 14/12). Só ela, só da
 * equipe, e nunca na sessão de suporte: quem está ali é o atendente, e o tour
 * é de quem usa a conta. A sessão não grava (CLAUDE.md §4): o servidor grava
 * pelo cliente de serviço, na linha da pessoa e da rede dela.
 */
const entrada = z.object({
  estado: z.enum(['em_andamento', 'concluido', 'pulado']),
  parada: z.string().max(40).nullable(),
})

export async function gravarTour(
  estado: 'em_andamento' | 'concluido' | 'pulado',
  parada: string | null,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  if (ctx.isClient || !ctx.internalUserId || !ctx.tenantId) return { error: 'O tour é da equipe.' }
  if (ctx.suporte) return { error: 'Na sessão de suporte o tour não grava.' }
  const v = entrada.safeParse({ estado, parada })
  if (!v.success) return { error: 'Estado do tour inválido.' }
  await gravar(createAdminClient()
    .from('users')
    .update({ tour_estado: v.data.estado, tour_parada: v.data.parada })
    .eq('id', ctx.internalUserId)
    .eq('tenant_id', ctx.tenantId)
    .select('id'), 'gravar o tour')
  return {}
}

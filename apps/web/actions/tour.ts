'use server'

import { z } from 'zod'
import { getTenantContext } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ultimaNovidade } from '@/lib/tour/novidades'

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
  // Devolve { error } em vez de lançar (CLAUDE.md §14): o fim do setup chama e segue ao painel.
  const { data, error } = await createAdminClient()
    .from('users')
    .update({
      tour_estado: v.data.estado, tour_parada: v.data.parada,
      // O tour de hoje já traz as novidades de hoje.
      ...(v.data.estado === 'em_andamento' ? {} : { novidades_vistas_ate: ultimaNovidade() }),
    })
    .eq('id', ctx.internalUserId)
    .eq('tenant_id', ctx.tenantId)
    .select('id')
  if (error) { console.error('[tour] gravar:', error.message); return { error: 'Não deu para guardar onde você parou no tour.' } }
  if (!data?.length) return { error: 'Não deu para guardar onde você parou no tour.' }
  return {}
}

/**
 * O tour só abre sozinho depois de o servidor trocar o "não visto" por "em
 * andamento" (uma vez só): o estado que o layout passou pode ser velho (o
 * layout do outro portal vindo de um prefetch, ou duas abas abertas).
 */
export async function reivindicarTour(): Promise<{ abrir: boolean }> {
  const ctx = await getTenantContext()
  if (ctx.isClient || !ctx.internalUserId || !ctx.tenantId || ctx.suporte) return { abrir: false }
  const { data, error } = await createAdminClient()
    .from('users')
    .update({ tour_estado: 'em_andamento', tour_parada: 'boas-vindas' })
    .eq('id', ctx.internalUserId)
    .eq('tenant_id', ctx.tenantId)
    .eq('tour_estado', 'nao_visto')
    .select('id')
  if (error) { console.error('[tour] reivindicar:', error.message); return { abrir: false } }
  return { abrir: !!data?.length }
}

/**
 * As novidades aparecem uma vez por pessoa: só abre depois de o servidor marcar
 * a última como vista (o mesmo cuidado do `reivindicarTour`, com o layout velho
 * e as duas abas).
 */
export async function reivindicarNovidades(): Promise<{ abrir: boolean }> {
  const ctx = await getTenantContext()
  if (ctx.isClient || !ctx.internalUserId || !ctx.tenantId || ctx.suporte) return { abrir: false }
  const ultima = ultimaNovidade()
  const { data, error } = await createAdminClient()
    .from('users')
    .update({ novidades_vistas_ate: ultima })
    .eq('id', ctx.internalUserId)
    .eq('tenant_id', ctx.tenantId)
    .or(`novidades_vistas_ate.is.null,novidades_vistas_ate.lt.${ultima}`)
    .select('id')
  if (error) { console.error('[tour] reivindicar as novidades:', error.message); return { abrir: false } }
  return { abrir: !!data?.length }
}

import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'

type Admin = ReturnType<typeof createAdminClient>

const LOTE = 100

/**
 * Importar de novo não duplica a oportunidade (IM-06): das pessoas dadas, as
 * que já têm uma oportunidade numa etapa ABERTA do funil da etapa escolhida.
 * É a conta da importação (`processar.ts`) e a da prévia
 * (`cruzamentoDaImportacao`), num lugar só, para a prévia dizer o que o
 * resultado faz (IM-12; A10 da 51ª, decisão do Claude, 30/11).
 */
export async function contatosComOportunidadeAberta(
  admin: Admin, tenantId: string, contatoIds: string[], etapaId: string,
): Promise<Set<string>> {
  const ids = [...new Set(contatoIds.filter(Boolean))]
  if (!ids.length) return new Set()
  const abertas = await etapasAbertasDoFunil(admin, tenantId, etapaId)
  if (!abertas.length) return new Set()
  const com = new Set<string>()
  for (let i = 0; i < ids.length; i += LOTE) {
    const lote = ids.slice(i, i + LOTE)
    const linhas = await lerTodas<{ contato_id: string }>((de, ate) => admin.from('leads').select('contato_id')
      .eq('tenant_id', tenantId).in('contato_id', lote).in('crm_stage_id', abertas)
      .order('id').range(de, ate), 'conferir a oportunidade aberta')
    for (const l of linhas) if (l.contato_id) com.add(l.contato_id)
  }
  return com
}

/** As etapas ABERTAS (sem desfecho) do funil da etapa — da rede. */
export async function etapasAbertasDoFunil(admin: Admin, tenantId: string, etapaId: string): Promise<string[]> {
  const etapa = await ler(admin.from('crm_stages').select('funnel_id')
    .eq('id', etapaId).eq('tenant_id', tenantId).maybeSingle(), 'buscar a etapa') as { funnel_id: string } | null
  if (!etapa) return []
  const doFunil = await ler(admin.from('crm_stages').select('id, outcome')
    .eq('funnel_id', etapa.funnel_id), 'ler as etapas do funil') as { id: string; outcome: string | null }[] | null
  return (doFunil ?? []).filter(e => !e.outcome || e.outcome === 'OPEN').map(e => e.id)
}

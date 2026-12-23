'use server'

import { assertClient, can, getTenantContext, temRecurso } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { ehUuid } from '@/lib/id-da-rota'
import { gravarPreferencia, lerPreferencia, type Preferencia, type SituacaoDaPreferencia } from '@/lib/campanhas/preferencia'

/** "Campanhas por WhatsApp" na ficha e no portal (o consentimento: proposta aprovada pelo Heitor em 23/12). */
const valida = (s: unknown): s is SituacaoDaPreferencia => s === 'ACEITOU' || s === 'SAIU'

async function telefoneDaFicha(tenantId: string | null, clientId: string) {
  let q = createAdminClient().from('clients').select('tenant_id, phone, name').eq('id', clientId)
  if (tenantId) q = q.eq('tenant_id', tenantId)
  return await ler(q.maybeSingle(), 'buscar o telefone da ficha') as { tenant_id: string; phone: string | null; name: string } | null
}

/** Nulo: a rede não tem campanhas no plano, ou a pessoa não vê a ficha. */
export async function preferenciaDaFicha(clientId: string): Promise<{ preferencia: Preferencia | null; temTelefone: boolean } | null> {
  const ctx = await getTenantContext()
  if (!can(ctx, 'clients', 'VIEW') || !temRecurso(ctx, 'campanhas') || !ehUuid(clientId)) return null
  const ficha = await telefoneDaFicha(ctx.tenantId!, clientId)
  return ficha ? { preferencia: await lerPreferencia(ctx.tenantId!, ficha.phone), temTelefone: !!ficha.phone } : null
}

/** O cadastro só pergunta com campanhas no plano. */
export async function perguntaDasCampanhas(): Promise<boolean> {
  const ctx = await getTenantContext()
  return can(ctx, 'clients', 'MANAGE') && temRecurso(ctx, 'campanhas')
}

export async function definirPreferencia(clientId: string, situacao: SituacaoDaPreferencia): Promise<{ error?: string; preferencia?: Preferencia | null }> {
  const ctx = await getTenantContext()
  if (!can(ctx, 'clients', 'MANAGE')) return { error: 'Só quem tem Clientes em Gerenciar muda isto.' }
  if (!valida(situacao)) return { error: 'Escolha se recebe ou não.' }
  const ficha = ehUuid(clientId) ? await telefoneDaFicha(ctx.tenantId!, clientId) : null
  if (!ficha) return { error: 'Cliente não encontrado.' }
  if (!ficha.phone) return { error: 'A ficha não tem telefone.' }
  await gravarPreferencia({ tenantId: ctx.tenantId!, telefone: ficha.phone, situacao, origem: 'ficha', clientId, por: { id: ctx.internalUserId ?? null, nome: ctx.userName || 'Equipe' } })
  return { preferencia: await lerPreferencia(ctx.tenantId!, ficha.phone) }
}

/** A própria cliente, pela ficha da rede do endereço. */
export async function definirMinhaPreferencia(aceita: boolean): Promise<{ error?: string; preferencia?: Preferencia | null }> {
  const ctx = await getTenantContext()
  assertClient(ctx)
  const ficha = ctx.clientId ? await telefoneDaFicha(null, ctx.clientId) : null
  if (!ficha?.phone) return { error: 'Informe o seu telefone primeiro.' }
  await gravarPreferencia({ tenantId: ficha.tenant_id, telefone: ficha.phone, situacao: aceita === true ? 'ACEITOU' : 'SAIU', origem: 'portal', clientId: ctx.clientId, por: { id: null, nome: ficha.name } })
  return { preferencia: await lerPreferencia(ficha.tenant_id, ficha.phone) }
}

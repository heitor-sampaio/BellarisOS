'use server'

import { getTenantContext, assertPermission, can } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { LEAD_EVENT_COLS, type LeadEvent } from '@/lib/lead-events'
import { conversaAoAlcance } from '@/lib/inbox/alcance'
import { fatosDaClienteNaLinhaDoTempo, juntarNaLinhaDoTempo, type LinhaDoFato } from '@/lib/crm/fatos-da-cliente'

/**
 * Linha do tempo de um card, do mais recente para o mais antigo.
 *
 * Só leitura — o gravador vive em `lib/lead-events.ts`, fora de `actions/`,
 * porque export de arquivo `'use server'` é endpoint público.
 */
export async function getLeadEvents(leadId: string): Promise<LeadEvent[]> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'crm', 'VIEW')

  const admin = createAdminClient()

  // A oportunidade tem de ser da rede: o id vem do navegador.
  const { data: lead, error: erroLead } = await admin
    .from('leads')
    .select('id, client_id, created_at')
    .eq('id', leadId)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle()

  if (erroLead) throw new Error(`Falha ao carregar a oportunidade: ${erroLead.message}`)
  if (!lead) return []

  const { data, error } = await admin
    .from('lead_events')
    .select(LEAD_EVENT_COLS)
    .eq('lead_id', leadId)
    .eq('tenant_id', ctx.tenantId!)
    .order('created_at', { ascending: false })
    .limit(200)

  if (error) throw new Error(`Falha ao carregar o histórico: ${error.message}`)
  const doCard = (data ?? []) as LeadEvent[]
  if (!lead.client_id) return doCard

  // D4 da 48ª (OP-01): o que a cliente ligada fez desde que a oportunidade
  // nasceu. A agenda, a quem tem a Agenda ou os Clientes em Ver; a compra, a
  // quem vê o card. Falhou a leitura: o histórico do card segue sozinho.
  const { data: linhas, error: erroFatos } = await admin.rpc('crm_fatos_da_cliente', {
    p_tenant: ctx.tenantId!, p_cliente: lead.client_id, p_desde: lead.created_at,
  })
  if (erroFatos) { console.error('[getLeadEvents] fatos da cliente:', erroFatos.message); return doCard }
  const fatos = fatosDaClienteNaLinhaDoTempo((linhas ?? []) as LinhaDoFato[], {
    veAgenda: can(ctx, 'agenda', 'VIEW') || can(ctx, 'clients', 'VIEW'),
  })
  return juntarNaLinhaDoTempo(doCard, fatos)
}

/**
 * Histórico comercial de um CLIENTE: os eventos das oportunidades dele.
 *
 * Fica ao lado do histórico de atendimento (agendamentos, pagamentos) na ficha,
 * e responde outra pergunta: o que foi negociado com esta pessoa, ganho ou
 * perdido. Uma pessoa vira cliente e continua recebendo propostas — reativação
 * é isso — então a ficha precisa mostrar as duas histórias.
 */
export async function getClientEvents(clientId: string): Promise<LeadEvent[]> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'clients', 'VIEW')

  const admin = createAdminClient()

  const { data: leads, error: erroLeads } = await admin
    .from('leads')
    .select('id')
    .eq('tenant_id', ctx.tenantId!)
    .eq('client_id', clientId)
  if (erroLeads) throw new Error(`Falha ao carregar as oportunidades: ${erroLeads.message}`)

  const ids = (leads ?? []).map(l => l.id as string)
  if (ids.length === 0) return []

  const { data, error } = await admin
    .from('lead_events')
    .select(LEAD_EVENT_COLS)
    .in('lead_id', ids)
    .eq('tenant_id', ctx.tenantId!)
    .order('created_at', { ascending: false })
    .limit(200)

  if (error) throw new Error(`Falha ao carregar o histórico: ${error.message}`)
  return (data ?? []) as LeadEvent[]
}

/**
 * Histórico do CONTATO: os eventos de todas as oportunidades dele, juntos.
 *
 * Antes o painel mostrava a linha do tempo de uma oportunidade só — o que
 * bastava quando havia uma por pessoa. Com várias, criar a segunda parecia não
 * ter acontecido: o evento existia, mas na linha do tempo da oportunidade que
 * não estava à vista.
 *
 * Cada evento carrega o funil de onde veio, senão "Etapa alterada" duas vezes
 * seguidas, de oportunidades diferentes, vira um histórico que confunde mais do
 * que informa.
 */
export async function getContactEvents(conversationId: string): Promise<LeadEvent[]> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'crm', 'VIEW')

  const admin = createAdminClient()

  // A conversa inteira fora do alcance (as caixas do cargo) não tem
  // histórico para quem pede — a mesma regra que tranca abrir as mensagens.
  if (!(await conversaAoAlcance(admin, ctx, conversationId))) return []

  // O histórico é da PESSOA: as oportunidades de todas as threads dela, não só
  // as que nasceram nesta. Senão, na thread da unidade que assumiu, o histórico
  // do que o marketing fez antes some — o handoff de novo (§9.2.1).
  const { data: conv, error: erroConv } = await admin
    .from('conversations')
    .select('contato_id')
    .eq('id', conversationId)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle()
  if (erroConv) throw new Error(`Falha ao carregar o contato: ${erroConv.message}`)
  const contatoId = (conv as { contato_id: string | null } | null)?.contato_id
  if (!contatoId) return []

  const { data: leads, error: erroLeads } = await admin
    .from('leads')
    .select('id, crm_stage_id')
    .eq('tenant_id', ctx.tenantId!)
    .eq('contato_id', contatoId)
  if (erroLeads) throw new Error(`Falha ao carregar as oportunidades: ${erroLeads.message}`)

  const ids = (leads ?? []).map(l => l.id as string)
  if (ids.length === 0) return []

  const { data, error } = await admin
    .from('lead_events')
    .select(LEAD_EVENT_COLS)
    .in('lead_id', ids)
    .eq('tenant_id', ctx.tenantId!)
    .order('created_at', { ascending: false })
    .limit(200)

  if (error) throw new Error(`Falha ao carregar o histórico: ${error.message}`)
  return (data ?? []) as LeadEvent[]
}

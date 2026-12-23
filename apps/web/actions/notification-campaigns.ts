'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { dispatchCampaignInline } from '@/lib/notifications/disparo-de-campanha'
import { alcanceDoPublico, lerPublicoGravado, publicoDaCampanha } from '@/lib/publicos/ler'
import { TODAS_AS_CLIENTES, type Publico } from '@/lib/publicos/tipos'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { instanteDaCampanha } from '@/lib/notifications/hora-da-campanha'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { recusaDoTipoDaCampanha, type TipoDeCampanha } from '@/lib/notifications/tipo-da-campanha'
import { canaisDaCampanha, canaisEscolhidos, contasPorCanal, type ContaDoCanal } from '@/lib/campanhas/canais'
import { campanhasComEnvioAberto, limparConfig, recusaDoWhatsappNaRede, rodadaViva } from '@/lib/campanhas/rodada'
import { enviadasPorWhatsapp } from '@/lib/metrics/campanhas'
import { rodarNumero } from '@/lib/campanhas/motor'
import type { ConfigDoWhatsapp } from '@/lib/campanhas/tipos'

// -- Types --------------------------------------------------------------

export type CampaignStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED'
/** MK1 (2026-11-14): Imediata ou Agendada — lib/notifications/tipo-da-campanha. */
export type CampaignType   = TipoDeCampanha
/** A agendada de todo ano numa data; a campanha não tem outro gatilho (MK1). */
export type TriggerType    = 'ANNUAL_DATE'

/**
 * As regras que a campanha guardava nela mesma até 18/12. Hoje ela aponta para
 * um público (`publico_id`); isto só se lê na campanha que ainda não tem um
 * (`publicoDaCampanha`, lib/publicos/ler.ts).
 */
export type RegrasAntigas = Record<string, unknown>

/** O público como estava no último envio: editar o público não muda o que já saiu. */
export type PublicoEnviado = Publico & { nome: string | null; enviado_em: string }

export type NotificationCampaign = {
  id:                string
  tenant_id:         string
  name:              string
  description:       string | null
  status:            CampaignStatus
  type:              CampaignType
  title:             string
  body:              string
  notification_type: string
  scheduled_at:      string | null
  trigger_type:      TriggerType | null
  trigger_config:    Record<string, unknown> | null
  audience_rules:    RegrasAntigas
  /** Nulo = todas as clientes ativas. */
  publico_id:        string | null
  publico_enviado:   PublicoEnviado | null
  channels:          string[]
  /** Nulo = não sai por WhatsApp. */
  whatsapp:          ConfigDoWhatsapp | null
  total_sent:        number
  total_read:        number
  created_by:        string | null
  created_at:        string
  updated_at:        string
  last_run_at:       string | null
}

/** A campanha na lista: os dois canais somados, e se há envio por WhatsApp aberto. */
export type CampanhaNaLista = NotificationCampaign & { contas: ContaDoCanal[]; envio_aberto: boolean }

export type CreateCampaignInput = {
  name:              string
  description?:      string
  type:              CampaignType
  title:             string
  body:              string
  notification_type: string
  scheduled_at?:     string
  trigger_type?:     TriggerType
  trigger_config?:   Record<string, unknown>
  /** O público salvo; nulo (ou ausente) = todas as clientes ativas. */
  publico_id?:       string | null
  audience_rules?:   RegrasAntigas
  channels?:         string[]
  whatsapp?:         ConfigDoWhatsapp | null
}

// -- List ---------------------------------------------------------------

export async function listCampaigns(): Promise<{
  campaigns: CampanhaNaLista[]
  totalSent: Record<ContaDoCanal['canal'], number>
  activeCount: number
}> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'marketing', 'VIEW')

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('notification_campaigns')
    .select('*')
    .eq('tenant_id', ctx.tenantId!)
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)

  const [doWhatsapp, abertas] = await Promise.all([enviadasPorWhatsapp(ctx.tenantId!), campanhasComEnvioAberto(ctx.tenantId!)])
  const campaigns = ((data ?? []) as NotificationCampaign[]).map(c => ({
    ...c,
    contas:       contasPorCanal(c.channels, { enviadas: c.total_sent, lidas: c.total_read }, doWhatsapp.get(c.id)),
    envio_aberto: abertas.has(c.id),
  }))
  const total = (canal: ContaDoCanal['canal']) => campaigns.reduce((s, c) => s + (c.contas.find(x => x.canal === canal)?.enviadas ?? 0), 0)
  const totalSent = { celular: total('celular'), whatsapp: total('whatsapp') }
  const activeCount = campaigns.filter(c => c.status === 'ACTIVE').length

  return { campaigns, totalSent, activeCount }
}

// -- Get one ------------------------------------------------------------

export async function getCampaign(id: string): Promise<{
  campaign: NotificationCampaign
  dispatches: { client_name: string; sent_at: string; status: string }[]
}> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'marketing', 'VIEW')

  const admin = createAdminClient()
  const [{ data: camp, error }, dispatches] = await Promise.all([
    admin.from('notification_campaigns').select('*').eq('id', id).eq('tenant_id', ctx.tenantId!).single(),
    ler(admin
      .from('campaign_dispatches')
      .select('sent_at, status, client_id, clients(name)')
      .eq('campaign_id', id)
      .order('sent_at', { ascending: false })
      .limit(20), 'carregar os disparos da campanha'),
  ])

  if (error || !camp) throw new Error('Campanha não encontrada')

  return {
    campaign: camp as NotificationCampaign,
    dispatches: ((dispatches ?? []) as unknown as { sent_at: string; status: string; clients: { name?: string } | null }[]).map(d => ({
      client_name: d.clients?.name ?? '—',
      sent_at:     d.sent_at,
      status:      d.status,
    })),
  }
}

/**
 * O público que a campanha pode apontar: da rede e não arquivado. A que já usa
 * um público arquivado segue com ele (`atual`).
 */
async function recusaDoPublicoEscolhido(tenantId: string, input: Partial<CreateCampaignInput>, atual: string | null): Promise<string | null> {
  // A aba aberta antes dos públicos (18/12) ainda manda as regras soltas: ignorá-las mandaria a todas.
  if (Object.keys(input.audience_rules ?? {}).length) return 'O público da campanha mudou de lugar. Recarregue a página.'
  const id = input.publico_id
  if (id === undefined || id === null || id === atual) return null
  const publico = await publicoDaRede(tenantId, id)
  if (!publico) return PUBLICO_NAO_ENCONTRADO
  return publico.arquivado_em ? 'Este público está arquivado. Escolha outro.' : null
}

/** Os canais e o WhatsApp como a campanha fica; `null` no erro = pode gravar. */
async function recusaDosCanais(tenantId: string, channels: unknown, whatsapp: ConfigDoWhatsapp | null | undefined): Promise<string | null> {
  const canais = canaisEscolhidos(channels)
  if (!canais.length) return 'Escolha ao menos um canal.'
  return canais.includes('whatsapp') ? recusaDoWhatsappNaRede(tenantId, whatsapp) : null
}

/** O aviso no celular tem título e mensagem; sem ele, a campanha guarda o nome no título. */
function textoDoAviso(channels: readonly string[], nome: string, title: string, body: string): { title: string; body: string } | { error: string } {
  if (!channels.includes('in_app')) return { title: nome.trim(), body: '' }
  if (!title?.trim() || !body?.trim()) return { error: 'Escreva o título e a mensagem do aviso no celular.' }
  return { title: title.trim(), body: body.trim() }
}

const PUBLICO_NAO_ENCONTRADO = 'Público não encontrado.'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const publicoDaRede = async (tenantId: string, id: unknown) =>
  typeof id === 'string' && UUID.test(id) ? lerPublicoGravado(tenantId, id) : null

// -- Create -------------------------------------------------------------

export async function createCampaign(
  input: CreateCampaignInput,
): Promise<{ id: string } | { error: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  // A campanha é da clínica toda (H7): quem tem unidade fixa não muda.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')
  // MK1: Imediata ou Agendada (numa data e hora, ou todo ano numa data). O
  // gatilho de cada cliente é um modelo nas Automações.
  const doTipo = recusaDoTipoDaCampanha(input)
  if (doTipo) return { error: doTipo }

  const doPublico = await recusaDoPublicoEscolhido(ctx.tenantId!, input, null)
  if (doPublico) return { error: doPublico }
  const channels = canaisEscolhidos(input.channels ?? ['in_app'])
  const dosCanais = await recusaDosCanais(ctx.tenantId!, channels, input.whatsapp)
  if (dosCanais) return { error: dosCanais }
  const aviso = textoDoAviso(channels, input.name, input.title, input.body)
  if ('error' in aviso) return aviso

  // F64 (D4): a hora digitada é a do relógio da REDE — ia crua e o banco a lia como UTC.
  let agendada: string | null = null
  if (input.scheduled_at) {
    agendada = instanteDaCampanha(input.scheduled_at, await fusoDaRede(ctx.tenantId))
    if (!agendada) return { error: 'Data e hora do disparo inválidas.' }
  }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('notification_campaigns')
    .insert({
      tenant_id:         ctx.tenantId!,
      created_by:        ctx.userId,
      status:            'DRAFT',
      channels,
      whatsapp:          channels.includes('whatsapp') ? limparConfig(input.whatsapp!) : null,
      name:              input.name.trim(),
      description:       input.description?.trim() ?? null,
      type:              input.type,
      ...aviso,
      notification_type: input.notification_type,
      scheduled_at:      agendada,
      trigger_type:      input.trigger_type ?? null,
      trigger_config:    input.trigger_config ?? null,
      publico_id:        input.publico_id ?? null,
      audience_rules:    {},
    })
    .select('id')
    .single()

  if (error || !data) return { error: error?.message ?? 'Erro ao criar campanha' }
  revalidatePath('/admin/notificacoes')
  return { id: data.id }
}

// -- Update -------------------------------------------------------------

export async function updateCampaign(
  id: string,
  input: Partial<CreateCampaignInput>,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  // A campanha é da clínica toda (H7): quem tem unidade fixa não muda.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')

  const admin = createAdminClient()

  // Só rascunho ou pausada. `maybeSingle`: id que não existe é "não
  // encontrado", não exceção dentro de `ler` (erro 500).
  const existing = await ler(admin
    .from('notification_campaigns')
    .select('status, tenant_id, type, scheduled_at, trigger_type, trigger_config, publico_id, channels, whatsapp, name, title, body')
    .eq('id', id)
    .maybeSingle(), 'buscar a campanha')

  if (!existing || existing.tenant_id !== ctx.tenantId!) return { error: 'Não encontrado' }
  if (!['DRAFT', 'PAUSED'].includes(existing.status))
    return { error: 'Apenas campanhas em rascunho ou pausadas podem ser editadas' }
  if (await rodadaViva(ctx.tenantId!, id)) return { error: 'Esta campanha tem um envio aberto. Troque o que precisar ao continuar o envio.' }
  // MK1: a campanha como fica depois da edição (o tipo não muda).
  const doTipo = recusaDoTipoDaCampanha({
    type:           existing.type as string,
    scheduled_at:   input.scheduled_at !== undefined ? input.scheduled_at : (input.trigger_type ? null : existing.scheduled_at as string | null),
    trigger_type:   input.trigger_type !== undefined ? input.trigger_type : (input.scheduled_at ? null : existing.trigger_type as string | null),
    trigger_config: input.trigger_config !== undefined ? input.trigger_config : existing.trigger_config as Record<string, unknown> | null,
  })
  if (doTipo) return { error: doTipo }

  const doPublico = await recusaDoPublicoEscolhido(ctx.tenantId!, input, existing.publico_id as string | null)
  if (doPublico) return { error: doPublico }
  const channels = canaisEscolhidos(input.channels ?? existing.channels)
  const whatsapp = input.whatsapp !== undefined ? input.whatsapp : existing.whatsapp as ConfigDoWhatsapp | null
  if (input.channels !== undefined || input.whatsapp !== undefined) {
    const dosCanais = await recusaDosCanais(ctx.tenantId!, channels, whatsapp)
    if (dosCanais) return { error: dosCanais }
  }
  const aviso = textoDoAviso(channels, input.name ?? existing.name, input.title ?? existing.title, input.body ?? existing.body)
  if ('error' in aviso) return aviso

  // F64 (D4): a hora digitada é a do relógio da REDE (a mesma conta do criar).
  let agendada: string | null | undefined = input.scheduled_at
  if (input.scheduled_at) {
    agendada = instanteDaCampanha(input.scheduled_at, await fusoDaRede(ctx.tenantId))
    if (!agendada) return { error: 'Data e hora do disparo inválidas.' }
  }

  const { error } = await admin
    .from('notification_campaigns')
    .update({
      ...(input.name              !== undefined && { name: input.name.trim() }),
      ...(input.description       !== undefined && { description: input.description?.trim() ?? null }),
      ...aviso,
      ...(input.notification_type !== undefined && { notification_type: input.notification_type }),
      // A agendada é numa data e hora OU todo ano: escolher uma limpa a outra.
      ...(input.scheduled_at      !== undefined && { scheduled_at: agendada || null }),
      ...(input.scheduled_at && input.trigger_type === undefined && { trigger_type: null, trigger_config: null }),
      ...(input.trigger_type      !== undefined && { trigger_type: input.trigger_type }),
      ...(input.trigger_type && input.scheduled_at === undefined && { scheduled_at: null }),
      ...(input.trigger_config    !== undefined && { trigger_config: input.trigger_config }),
      // Escolher o público (ou "todas") tira as regras que a campanha guardava.
      ...(input.publico_id        !== undefined && { publico_id: input.publico_id, audience_rules: {} }),
      ...((input.channels !== undefined || input.whatsapp !== undefined) && { channels, whatsapp: channels.includes('whatsapp') ? limparConfig(whatsapp!) : null }),
    })
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)

  if (error) return { error: error.message }
  revalidatePath('/admin/notificacoes')
  revalidatePath(`/admin/notificacoes/${id}`)
  return {}
}

// -- Status transitions --------------------------------------------------

export async function activateCampaign(id: string): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  // A campanha é da clínica toda (H7): quem tem unidade fixa não muda.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')
  // No modo suporte nada sai para o paciente (decisão do Heitor).
  const travado = bloqueioDoSuporte(ctx, 'disparar campanha')
  if (travado) return { error: travado }

  const admin = createAdminClient()
  const camp = await ler(admin
    .from('notification_campaigns')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)
    .single(), 'buscar a campanha')

  if (!camp) return { error: 'Campanha não encontrada' }
  if (!['DRAFT', 'PAUSED'].includes(camp.status)) return { error: 'Campanha já está ativa ou arquivada' }
  // MK1: só a Imediata e a Agendada (a data já guardada) se ativam.
  const doTipo = recusaDoTipoDaCampanha(camp as { type: string; scheduled_at: string | null; trigger_type: string | null; trigger_config: Record<string, unknown> | null })
  if (doTipo) return { error: doTipo }

  const porWhatsapp = canaisDaCampanha(camp.channels as string[]).whatsapp
  if (porWhatsapp) {
    // Confere de novo: o número pode ter saído, e o template, sido reprovado, desde que ela foi escrita.
    const recusa = await recusaDoWhatsappNaRede(ctx.tenantId!, camp.whatsapp as ConfigDoWhatsapp | null)
    if (recusa) return { error: recusa }
  }

  if (camp.type === 'IMMEDIATE') {
    // Reivindica antes de disparar: o segundo clique (ou a segunda aba) não acha a campanha parada.
    const minha = await ler(admin.from('notification_campaigns')
      .update({ status: 'ACTIVE' }).eq('id', id).eq('status', camp.status).select('id'), 'reivindicar a campanha')
    if (!minha?.length) return { error: 'Campanha já está ativa ou arquivada' }
    const result = await dispatchCampaignInline(camp as NotificationCampaign, ctx.tenantId!)
    if (result.error) {
      await gravar(admin.from('notification_campaigns').update({ status: camp.status }).eq('id', id), 'devolver a campanha ao rascunho')
      return { error: result.error }
    }

    await gravar(admin
      .from('notification_campaigns')
      // Com o WhatsApp na fila, quem termina a campanha é o envio.
      .update({ ...(!result.naFila && { status: 'COMPLETED' }), last_run_at: new Date().toISOString(), total_sent: result.sent, ...(result.publico && { publico_enviado: result.publico }) })
      .eq('id', id), 'salvar a campanha')
    if (result.naFila) after(() => rodarNumero((camp.whatsapp as ConfigDoWhatsapp).numeroId))
  } else {
    await gravar(admin
      .from('notification_campaigns')
      .update({ status: 'ACTIVE' })
      .eq('id', id), 'salvar a campanha')
  }

  revalidatePath('/admin/notificacoes')
  revalidatePath(`/admin/notificacoes/${id}`)
  return {}
}

export async function pauseCampaign(id: string): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  // A campanha é da clínica toda (H7): quem tem unidade fixa não muda.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')

  const admin = createAdminClient()
  // A de uma vez que já está saindo se pausa pelo envio: a de todo ano, pelos dois.
  if (await rodadaViva(ctx.tenantId!, id)) {
    const camp = await ler(admin.from('notification_campaigns').select('trigger_type').eq('id', id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a campanha')
    if (!camp?.trigger_type) return { error: 'O envio já começou. Pause o envio.' }
  }
  const { error } = await admin
    .from('notification_campaigns')
    .update({ status: 'PAUSED' })
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)
    .eq('status', 'ACTIVE')

  if (error) return { error: error.message }
  revalidatePath('/admin/notificacoes')
  revalidatePath(`/admin/notificacoes/${id}`)
  return {}
}

export async function archiveCampaign(id: string): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  // A campanha é da clínica toda (H7): quem tem unidade fixa não muda.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')

  if (await rodadaViva(ctx.tenantId!, id)) return { error: 'Cancele o envio antes de arquivar a campanha.' }

  const admin = createAdminClient()
  const { error } = await admin
    .from('notification_campaigns')
    .update({ status: 'ARCHIVED' })
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)

  if (error) return { error: error.message }
  revalidatePath('/admin/notificacoes')
  return {}
}

export async function deleteCampaign(id: string): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  // A campanha é da clínica toda (H7): quem tem unidade fixa não muda.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')

  const admin = createAdminClient()

  // Only DRAFT or ARCHIVED campaigns can be deleted
  const campaign = await ler(admin
    .from('notification_campaigns')
    .select('status')
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)
    .single(), 'buscar a campanha')

  if (!campaign) return { error: 'Campanha não encontrada' }
  if (!['DRAFT', 'ARCHIVED'].includes(campaign.status)) {
    return { error: 'Apenas campanhas em rascunho ou arquivadas podem ser removidas' }
  }
  if (await rodadaViva(ctx.tenantId!, id)) return { error: 'Cancele o envio antes de excluir a campanha.' }

  const { error } = await admin
    .from('notification_campaigns')
    .delete()
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)

  if (error) return { error: error.message }
  redirect('/admin/notificacoes')
}

// -- Clientes específicas (A37 da 15ª) ------------------------------------

/**
 * A busca das "Clientes específicas" do público: por nome, telefone ou CPF
 * (a regra única da busca de cliente, `buscar_clientes`), na rede de quem pede.
 */
export async function buscarClientesParaCampanha(termo: string): Promise<{ id: string; nome: string; telefone: string }[]> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'MANAGE')
  const busca = typeof termo === 'string' ? termo.trim().slice(0, 80) : ''
  if (busca.length < 2) return []
  const { data, error } = await createAdminClient().rpc('buscar_clientes', { p_tenant: ctx.tenantId!, p_termo: busca, p_limite: 8 })
  if (error) return []
  return ((data ?? []) as { id: string; name: string; phone: string | null }[])
    .map(c => ({ id: c.id, nome: c.name, telefone: c.phone ?? '' }))
}

// -- Audience preview ---------------------------------------------------

/**
 * Quantas clientes a campanha alcança e quantas RECEBEM (a campanha é aviso no
 * celular, D-3), contadas no banco pela mesma conta do disparo. Nulo = todas.
 */
export async function previewAudienceCount(
  publicoId: string | null,
): Promise<{ count: number; comAparelho: number } | { error: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'marketing', 'VIEW') // só conta (PU-07, revisão de 24/11)
  if (publicoId === null) return alcanceDoPublico(ctx.tenantId!, TODAS_AS_CLIENTES)
  const publico = await publicoDaRede(ctx.tenantId!, publicoId)
  if (!publico) return { error: PUBLICO_NAO_ENCONTRADO }
  return alcanceDoPublico(ctx.tenantId!, { juncao: publico.juncao, regras: publico.regras })
}

/** O mesmo, pelo público da própria campanha: a que ainda guarda regras de antes de 18/12 não tem um salvo. */
export async function previewDaCampanha(campanhaId: string): Promise<{ count: number; comAparelho: number } | { error: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'marketing', 'VIEW')
  const camp = UUID.test(campanhaId) ? await ler(createAdminClient().from('notification_campaigns')
    .select('tenant_id, publico_id, audience_rules').eq('id', campanhaId).eq('tenant_id', ctx.tenantId!)
    .maybeSingle<{ tenant_id: string; publico_id: string | null; audience_rules: unknown }>(), 'ler a campanha') : null
  if (!camp) return { error: 'Campanha não encontrada.' }
  return alcanceDoPublico(ctx.tenantId!, (await publicoDaCampanha(camp)).publico)
}

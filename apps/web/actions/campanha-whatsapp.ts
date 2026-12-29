'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, assertRecurso, can } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { limparConfig, lerRodada, recusaDoWhatsappNaRede, type Rodada } from '@/lib/campanhas/rodada'
import { falhasParaReenviar } from '@/lib/campanhas/reenvio'
import { FILTROS, lerDestinatarios, type FiltroDosDestinatarios, type PaginaDeDestinatarios } from '@/lib/campanhas/destinatarios'
import { conferirSaudeSemParar } from '@/lib/whatsapp/saude'
import { rodarNumero } from '@/lib/campanhas/motor'
import { revisar, type RevisaoDoWhatsapp } from '@/lib/campanhas/revisao'
import { guardarImagemDaRede } from '@/lib/inbox/imagem'
import { lerPublicoGravado, publicoDaCampanha } from '@/lib/publicos/ler'
import { TODAS_AS_CLIENTES, type Publico } from '@/lib/publicos/tipos'
import type { ConfigDoWhatsapp } from '@/lib/campanhas/tipos'

/**
 * Os comandos do envio por WhatsApp (o Heitor, 23/12: "Gostei das opcoes de
 * controle"). Quem pode é quem dispara: a Admin da rede. A sessão de suporte só
 * pausa, porque pausar é o que não manda nada a ninguém.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function abrir(rodadaId: string, oQue: string | null): Promise<{ rodada: Rodada } | { error: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')
  const travado = oQue ? bloqueioDoSuporte(ctx, oQue) : null
  if (travado) return { error: travado }
  const rodada = typeof rodadaId === 'string' && UUID.test(rodadaId) ? await lerRodada(ctx.tenantId!, rodadaId) : null
  return rodada ? { rodada } : { error: 'Envio não encontrado.' }
}

function revalidar(r: Rodada) {
  revalidatePath('/admin/notificacoes')
  revalidatePath(`/admin/notificacoes/${r.campanha_id}`)
}

export async function pausarEnvio(rodadaId: string): Promise<{ error?: string }> {
  const a = await abrir(rodadaId, null)
  if ('error' in a) return a
  const pausou = await ler(createAdminClient().from('campanha_rodadas')
    .update({ situacao: 'PAUSADA', motivo: null, pausada_por_sistema: false, espera_ate: null, espera_motivo: null })
    .eq('id', a.rodada.id).in('situacao', ['NA_FILA', 'ENVIANDO']).select('id'), 'pausar o envio') as { id: string }[] | null
  revalidar(a.rodada)
  return pausou?.length ? {} : { error: 'Este envio não está em andamento.' }
}

/** Continua com quem falta. `config`: o número, a mensagem e o ritmo trocados na pausa; quem recebe não muda. */
export async function continuarEnvio(rodadaId: string, config?: ConfigDoWhatsapp): Promise<{ error?: string }> {
  const a = await abrir(rodadaId, 'continuar o envio da campanha')
  if ('error' in a) return a
  const r = a.rodada
  if (r.situacao !== 'PAUSADA') return { error: 'Este envio não está pausado.' }
  const nova = config ? { ...config, quemRecebe: r.config.quemRecebe } : r.config
  const recusa = await recusaDoWhatsappNaRede(r.tenant_id, nova)
  if (recusa) return { error: recusa }
  const limpa = limparConfig(nova)
  // O que a pessoa acabou de resolver na Meta não pode pausar de novo pela leitura de antes.
  await conferirSaudeSemParar(limpa.numeroId)
  // A conta das falhas seguidas recomeça.
  await gravar(createAdminClient().from('campanha_destinatarios').update({ do_numero: false }).eq('rodada_id', r.id).eq('do_numero', true), 'recomeçar a conta das falhas')
  const voltou = await ler(createAdminClient().from('campanha_rodadas')
    .update({ situacao: 'NA_FILA', motivo: null, pausada_por_sistema: false, continuada_em: new Date().toISOString(), falhas_seguidas: 0, espera_ate: null, espera_motivo: null, config: limpa, numero_id: limpa.numeroId })
    .eq('id', r.id).eq('situacao', 'PAUSADA').select('id'), 'continuar o envio') as { id: string }[] | null
  if (!voltou?.length) return { error: 'Este envio não está pausado.' }
  after(() => rodarNumero(limpa.numeroId))
  revalidar(r)
  return {}
}

/** Definitivo: quem faltava não recebe mais por esta campanha. */
export async function cancelarEnvio(rodadaId: string): Promise<{ error?: string }> {
  const a = await abrir(rodadaId, 'cancelar o envio da campanha')
  if ('error' in a) return a
  const cancelou = await ler(createAdminClient().rpc('campanha_cancelar', { p_tenant: a.rodada.tenant_id, p_rodada: a.rodada.id }), 'cancelar o envio')
  revalidar(a.rodada)
  return cancelou ? {} : { error: 'Este envio já terminou.' }
}

export async function reenviarFalhas(rodadaId: string): Promise<{ error?: string }> {
  const a = await abrir(rodadaId, 'enviar a campanha de novo')
  if ('error' in a) return a
  const r = a.rodada
  const { ids } = await falhasParaReenviar(r)
  if (!ids.length) return { error: 'Não há ninguém para enviar de novo.' }
  const recusa = await recusaDoWhatsappNaRede(r.tenant_id, r.config)
  if (recusa) return { error: recusa }
  await ler(createAdminClient().rpc('campanha_devolver', { p_ids: ids }), 'devolver à fila')
  after(() => rodarNumero(r.numero_id))
  revalidar(r)
  return {}
}

/** A imagem da campanha: só guarda o arquivo; a campanha aponta para ela ao salvar. */
export async function subirImagemDaCampanha(form: FormData): Promise<{ path: string; url: string } | { error: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  if (!can(ctx, 'marketing', 'MANAGE')) return { error: 'Você não pode mudar a campanha.' }
  return guardarImagemDaRede(ctx.tenantId!, 'campanhas', form.get('imagem'))
}

/** Quem recebe, quando termina, quanto custa e o limite da Meta, antes de disparar. */
export async function revisarWhatsapp(publicoId: string | null, config: ConfigDoWhatsapp, campanhaId: string | null = null): Promise<RevisaoDoWhatsapp | { error: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'marketing', 'MANAGE')
  const recusa = await recusaDoWhatsappNaRede(ctx.tenantId!, config)
  if (recusa) return { error: recusa }
  let publico: Publico | null = TODAS_AS_CLIENTES
  if (publicoId) publico = UUID.test(publicoId) ? await lerPublicoGravado(ctx.tenantId!, publicoId) : null
  else if (campanhaId) {
    const camp = UUID.test(campanhaId) ? await ler(createAdminClient().from('notification_campaigns').select('tenant_id, publico_id, audience_rules')
      .eq('id', campanhaId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'ler a campanha') as { tenant_id: string; publico_id: string | null; audience_rules: unknown } | null : null
    publico = camp ? (await publicoDaCampanha(camp)).publico : null
  }
  return publico ? revisar(ctx.tenantId!, publico, limparConfig(config)) : { error: 'Público não encontrado.' }
}

/** Quem está no envio, em partes: a lista do resultado. Ver é de quem tem o Marketing em Ver. */
export async function verDestinatarios(rodadaId: string, filtro: FiltroDosDestinatarios, depoisDe: number): Promise<PaginaDeDestinatarios | { error: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'VIEW')
  // A campanha é da rede: quem só tem unidades não abre o /admin, nem por aqui.
  if (ctx.branchId !== null) return { error: 'Envio não encontrado.' }
  const rodada = typeof rodadaId === 'string' && UUID.test(rodadaId) ? await lerRodada(ctx.tenantId!, rodadaId) : null
  if (!rodada || !FILTROS.includes(filtro)) return { error: 'Envio não encontrado.' }
  return lerDestinatarios(ctx, rodada, filtro, Number.isInteger(depoisDe) ? depoisDe : 0)
}

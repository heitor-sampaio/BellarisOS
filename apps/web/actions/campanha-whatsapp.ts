'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { limparConfig, lerRodada, recusaDoWhatsappNaRede, type Rodada } from '@/lib/campanhas/rodada'
import { falhasParaReenviar } from '@/lib/campanhas/reenvio'
import { rodarNumero } from '@/lib/campanhas/motor'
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
  const voltou = await ler(createAdminClient().from('campanha_rodadas')
    .update({ situacao: 'NA_FILA', motivo: null, pausada_por_sistema: false, falhas_seguidas: 0, espera_ate: null, espera_motivo: null, config: limpa, numero_id: limpa.numeroId })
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

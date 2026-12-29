import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { addDaysTZ } from '@/lib/datetime'
import { avisarAdminsDaRede } from '@/lib/notifications/avisar-admins'
import { redeEstaBloqueada } from '@/lib/redes/bloqueio'
import { lerNumero } from './factory'
import { guardarLimite } from './limite'
import {
  classificarErro, juntar, lerEnvio, lerQualidade, pagamentoDe, situacaoDe, type Leitura, type Motivo, type Resposta, type Situacao,
} from './saude-regras'
import type { NumeroDeWhatsApp, OfficialConfig } from './types'

/**
 * A saúde de um número oficial (o Heitor, 28/12/2026). Pergunta à Meta, guarda a leitura e avisa as
 * Admins da rede quando a situação muda. Chamam: o job de hora em hora, a conexão, o "Conferir agora"
 * e o aviso de conta da Meta.
 */
export const ABA_DAS_INTEGRACOES = '/admin/settings?tab=integrations'
const GRAPH = 'https://graph.facebook.com/v25.0'
/** Um pagamento recusado vale por uma semana (`lib/metrics/whatsapp`). */
const DIAS_DA_RECUSA = 7

export interface SaudeGravada { situacao: Situacao; motivos: Motivo[]; leitura: Leitura | null; lida_em: string | null }
const COLUNAS = 'numero_id, situacao, motivos, leitura, lida_em'

/** Um campo por consulta: o que a Meta recusa não leva os outros junto. */
async function perguntar(numero: NumeroDeWhatsApp, caminho: string, campo: string): Promise<Resposta<Record<string, unknown>>> {
  const c = numero.config as OfficialConfig
  const base = (c.graphBase ?? process.env.META_GRAPH_BASE_TESTE ?? GRAPH).replace(/\/$/, '')
  try {
    const res = await fetch(`${base}/${caminho}?fields=id,${campo}`,
      { headers: { Authorization: `Bearer ${c.accessToken}` }, cache: 'no-store', signal: AbortSignal.timeout(8_000) })
    const corpo = await res.json().catch(() => null) as Record<string, unknown> | null
    // Toda resposta da Graph traz o id: sem ele, não foi ela que respondeu.
    if (res.ok) return corpo?.id ? { tipo: 'valor', valor: corpo } : { tipo: 'sem_resposta' }
    return classificarErro(res.status, Number((corpo?.error as { code?: unknown } | undefined)?.code) || null)
  } catch { return { tipo: 'sem_resposta' } }
}
const com = <T,>(r: Resposta<Record<string, unknown>>, ler: (corpo: Record<string, unknown>) => T): Resposta<T> =>
  r.tipo === 'valor' ? { tipo: 'valor', valor: ler(r.valor) } : r

async function jaCobrou(numeroId: string): Promise<boolean> {
  const linhas = await ler(createAdminClient().from('messages').select('id').eq('whatsapp_number_id', numeroId).eq('cobrada', true)
    .in('status', ['delivered', 'read']).limit(1), 'procurar mensagem cobrada') as { id: string }[] | null
  return !!linhas?.length
}

/** O 131042 da última semana sem template entregue depois (a mesma régua do quadro do mês). */
async function pagamentoRecusado(numero: NumeroDeWhatsApp): Promise<string | null> {
  const linhas = await ler(createAdminClient().rpc('whatsapp_pagamento_recusado', {
    p_tenant: numero.tenantId, p_desde: addDaysTZ(new Date(), -DIAS_DA_RECUSA).toISOString(),
  }), 'ler os pagamentos recusados pela Meta') as { whatsapp_number_id: string; recusado_em: string }[] | null
  return linhas?.find(l => l.whatsapp_number_id === numero.id)?.recusado_em ?? null
}

/** Lê a Meta, grava e avisa. Nulo: o número não é oficial, está desligado ou saiu da rede, ou a rede está bloqueada. */
export async function conferirSaude(numeroId: string): Promise<{ situacao: Situacao; motivos: Motivo[] } | null> {
  const numero = await lerNumero(numeroId)
  if (!numero || numero.provider !== 'official' || !numero.isActive || numero.removido || !numero.phoneNumberId) return null
  if (await redeEstaBloqueada(numero.tenantId)) return null
  const inicio = new Date()
  const semConta: Resposta<Record<string, unknown>> = { tipo: 'recusou' }
  const [envio, qualidade, conta, limite] = await Promise.all([
    perguntar(numero, numero.phoneNumberId, 'health_status'),
    perguntar(numero, numero.phoneNumberId, 'quality_rating'),
    numero.wabaId ? perguntar(numero, numero.wabaId, 'primary_funding_id') : semConta,
    perguntar(numero, numero.phoneNumberId, 'whatsapp_business_manager_messaging_limit'),
  ])
  if (limite.tipo === 'valor') await guardarLimite(numeroId, limite.valor.whatsapp_business_manager_messaging_limit)

  // Lida só agora: outra leitura pode ter gravado enquanto a Meta respondia.
  const antes = (await lerSaudeGravada(numeroId))?.leitura ?? null
  const veio = conta.tipo === 'valor' && !!conta.valor.primary_funding_id
  const viuPagamento = veio || !!antes?.viuPagamento
  const temPagamento = conta.tipo === 'valor' ? pagamentoDe(veio, viuPagamento, !viuPagamento && await jaCobrou(numeroId)) : null
  // Sem dizer se envia, a resposta não vale por uma: o bloqueio de antes continua.
  const enviaAgora = com(envio, lerEnvio)
  const { leitura, completa } = juntar(antes, {
    envio: enviaAgora.tipo === 'valor' && !enviaAgora.valor ? { tipo: 'sem_resposta' } : enviaAgora,
    qualidade: com(qualidade, lerQualidade), pagamento: com(conta, () => temPagamento),
  })
  leitura.viuPagamento = viuPagamento
  const agora = situacaoDe(leitura, await pagamentoRecusado(numero))

  const { data, error } = await createAdminClient().rpc('whatsapp_saude_gravar', {
    p_numero: numeroId, p_inicio: inicio.toISOString(), p_situacao: agora.situacao, p_motivos: agora.motivos, p_leitura: leitura, p_lida: completa,
  })
  if (error) throw new Error(`gravar a saúde do número: ${error.message}`)
  if (data) await avisar(numero, data as Situacao, agora.motivos)
  return agora
}

/** A mesma, para quem não pode parar por causa dela (a conexão, o aviso da Meta). */
export async function conferirSaudeSemParar(numeroId: string): Promise<void> {
  try { await conferirSaude(numeroId) } catch (e) { console.error('[whatsapp-saude]', numeroId, (e as Error).message) }
}

const TITULO: Partial<Record<Situacao, string>> = {
  parado: 'WhatsApp parou de enviar', atencao: 'WhatsApp pede atenção', ok: 'WhatsApp voltou ao normal',
}
const avisar = (numero: NumeroDeWhatsApp, situacao: Situacao, motivos: Motivo[]) => avisarAdminsDaRede(numero.tenantId, {
  type: 'whatsapp.saude', title: TITULO[situacao]!,
  body: `${numero.label}: ${motivos[0]?.texto ?? 'está enviando normalmente.'}`,
  data: { numeroId: numero.id, caminho: ABA_DAS_INTEGRACOES },
})

export async function lerSaudeGravada(numeroId: string): Promise<SaudeGravada | null> {
  return await ler(createAdminClient().from('whatsapp_saude').select(COLUNAS).eq('numero_id', numeroId).maybeSingle(), 'ler a saúde do número') as SaudeGravada | null
}

export async function lerSaudeDaRede(tenantId: string): Promise<Map<string, SaudeGravada>> {
  const linhas = await ler(createAdminClient().from('whatsapp_saude').select(COLUNAS).eq('tenant_id', tenantId), 'ler a saúde dos números') as (SaudeGravada & { numero_id: string })[] | null
  return new Map((linhas ?? []).map(l => [l.numero_id, l]))
}

const VALE_MS = 3_600_000
/**
 * Por que a campanha não deve sair por este número, ou nulo. A leitura com mais de uma hora é refeita
 * antes de parar alguém. `continuada`: a pessoa mandou seguir, e o problema de pagamento que ela já
 * resolveu não a prende (se não resolveu, a recusa 131042 pausa).
 */
export async function motivoParaNaoEnviar(numeroId: string, continuada: boolean): Promise<string | null> {
  const gravada = await lerSaudeGravada(numeroId)
  if (gravada?.situacao !== 'parado') return null
  const velha = !gravada.lida_em || Date.now() - new Date(gravada.lida_em).getTime() > VALE_MS
  const agora = velha ? await conferirSaude(numeroId) : gravada
  if (agora?.situacao !== 'parado') return null
  const pesa = agora.motivos.find(m => m.tipo === 'token' || m.tipo === 'bloqueado'
    || (!continuada && (m.tipo === 'sem_pagamento' || m.tipo === 'pagamento_recusado')))
  return pesa?.texto ?? null
}

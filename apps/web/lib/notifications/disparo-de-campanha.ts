import { createAdminClient } from '@/lib/supabase/admin'
import type { NotificationCampaign, PublicoEnviado } from '@/actions/notification-campaigns'
import { redeEstaBloqueada } from '@/lib/redes/bloqueio'
import { redeTemRecurso } from '@estetica-os/nucleo/lib/planos/da-rede'
import { lerClientesDoPublico, publicoDaCampanha } from '@/lib/publicos/ler'
import { enviarCampanha } from '@/lib/notifications/envio-da-campanha'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { dayKeyTZ } from '@/lib/datetime'
import { canaisDaCampanha } from '@/lib/campanhas/canais'
import { criarRodada } from '@/lib/campanhas/rodada'

/**
 * O DISPARO de uma campanha (notificação + Web Push + FCM) para o público dela.
 *
 * Morava em `actions/notification-campaigns.ts` e era EXPORTADO de um arquivo
 * `'use server'` — ou seja, um endpoint público que recebia a campanha e a rede
 * como argumento, sem conferir ninguém: qualquer pessoa disparava notificação
 * para os clientes de qualquer rede (achado em 2026-10-03). Fora de
 * `'use server'`, só quem o importa no servidor o chama: `activateCampaign`
 * (que confere `marketing: MANAGE`) e o cron (que confere o `CRON_SECRET`).
 */

// -- Disparo do público inteiro ------------------------------------------
// Usado pelo activateCampaign (IMEDIATA) e pelo cron (agendada, data do ano).

export async function dispatchCampaignInline(
  campaign: NotificationCampaign,
  tenantId: string,
  /**
   * `naFila`: o WhatsApp ainda vai sair, no ritmo; a campanha só termina com ele.
   * `naoMontou`: a lista não se montou e nada saiu; quem agenda tenta de novo.
   */
): Promise<{ sent: number; error?: string; publico?: PublicoEnviado; naFila?: boolean; naoMontou?: boolean }> {
  // Rede bloqueada (assinatura): campanha não sai.
  if (await redeEstaBloqueada(tenantId)) return { sent: 0, error: 'A rede está bloqueada (assinatura).' }
  if (!(await redeTemRecurso(tenantId, 'campanhas'))) return { sent: 0, error: 'Campanhas não estão no plano da rede.' }

  // O público inteiro, pela conta do banco (`publico_clientes`), a mesma da
  // prévia: as regras se avaliam agora, no momento do disparo.
  let eligibleClients: { id: string; name: string }[]
  let enviado: PublicoEnviado
  try {
    const agora = new Date()
    const { nome, publico } = await publicoDaCampanha({ ...campaign, tenant_id: tenantId })
    eligibleClients = await lerClientesDoPublico(tenantId, publico, agora)
    // As regras com que ela sai: quem chama grava em `publico_enviado`, junto do
    // envio. Editar o público depois não muda o que já saiu.
    enviado = { nome, juncao: publico.juncao, regras: publico.regras, enviado_em: agora.toISOString() }
  } catch (e) {
    return { sent: 0, error: e instanceof Error ? e.message : String(e), naoMontou: true }
  }
  if (eligibleClients.length === 0) return { sent: 0, publico: enviado }

  // O envio é um só (lib/notifications/envio-da-campanha): os aparelhos de
  // todas as fichas do login, e um disparo por cliente e dia, reivindicado.
  const dia = dayKeyTZ(new Date(), await fusoDaRede(tenantId))
  // A lista do WhatsApp primeiro: se ela não se monta, nada saiu ainda.
  const canais = canaisDaCampanha(campaign.channels)
  let naFila = false
  if (canais.whatsapp && campaign.whatsapp) {
    try {
      naFila = !!(await criarRodada({ id: campaign.id, tenant_id: tenantId, whatsapp: campaign.whatsapp }, dia, eligibleClients.map(c => c.id)))
    } catch (e) {
      return { sent: 0, error: e instanceof Error ? e.message : String(e), naoMontou: true }
    }
  }
  const sent = canais.celular ? await enviarCampanha(createAdminClient(), campaign, eligibleClients, dia) : 0
  return { sent, publico: enviado, naFila }
}

import Link from 'next/link'
import { idOu404 } from '@/lib/id-da-rota'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { assertPermission, assertRecurso, can, temRecurso } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { publicosParaACampanha } from '@/lib/publicos/para-a-campanha'
import { getCampaign } from '@/actions/notification-campaigns'
import { opcoesDoWhatsapp } from '@/lib/campanhas/opcoes'
import { NotificationCampaignForm } from '@/components/admin/notification-campaign-form'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { configDaRede } from '@/lib/fidelidade/leitura'

export const dynamic = 'force-dynamic'

/**
 * Editar uma campanha — só rascunho ou pausada, a mesma regra do
 * `updateCampaign`. A action existia desde o começo e nenhuma tela a chamava.
 */
export default async function EditarCampanhaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const ctx = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'MANAGE')
  // A campanha é configuração da rede toda: só a Admin da rede edita (o Heitor,
  // 18/11). Quem não é volta aos detalhes, que só mostram — a action recusaria.
  if (!mexeNaConfigDaRede(ctx)) redirect(`/admin/notificacoes/${id}`)

  let campaign
  try {
    campaign = (await getCampaign(id)).campaign
  } catch {
    notFound()
  }
  if (!['DRAFT', 'PAUSED'].includes(campaign.status)) redirect(`/admin/notificacoes/${id}`)

  const [{ publicos, regrasDaCampanha }, whatsapp] = await Promise.all([publicosParaACampanha(ctx.tenantId!, campaign), opcoesDoWhatsapp(ctx.tenantId!, campaign.whatsapp)])

  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <Link
          href={`/admin/notificacoes/${id}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', fontWeight: 600, textDecoration: 'none', marginBottom: 12 }}
        >
          <ChevronLeft size={14} />
          Voltar
        </Link>
        <h1 style={{
          fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
          letterSpacing: 'var(--tracking-tight)', color: 'var(--text)',
        }}>
          Editar campanha
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>
          {campaign.name}
        </p>
      </div>

      <NotificationCampaignForm
        existing={campaign}
        publicos={publicos}
        whatsapp={whatsapp}
        regrasDaCampanha={regrasDaCampanha}
        podeVerAutomacoes={can(ctx, 'automations', 'VIEW')}
        // A6 da 73ª: o tipo "Pontos" só com o programa ligado (PG-02 da Fidelidade).
        fidelidadeLigada={temRecurso(ctx, 'fidelidade') && (await configDaRede(ctx.tenantId!)).enabled}
      />
    </div>
  )
}

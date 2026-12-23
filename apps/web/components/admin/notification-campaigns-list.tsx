'use client'

import { useState, useMemo, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Archive, Eye, Pause, Play, Clock, Zap } from 'lucide-react'
import { archiveCampaign, pauseCampaign, activateCampaign } from '@/actions/notification-campaigns'
import { campanhaSeArquiva } from '@/lib/notifications/acoes-da-campanha'
import type { CampanhaNaLista, CampaignStatus, CampaignType } from '@/actions/notification-campaigns'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { SegSelect } from '@/components/shared/seg-select'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { AvisoDaConfigDaRede } from '@/components/shared/aviso-da-config-da-rede'
import { NOME_DO_CANAL, nomeDosCanais, taxaDeLeitura, type ContaDoCanal } from '@/lib/campanhas/canais'
import { DICA_DOS_ENVIOS } from '@/lib/notifications/dica-dos-envios'

// -- Constants ----------------------------------------------------------

const STATUS_CFG: Record<CampaignStatus, { label: string; color: string }> = {
  DRAFT:     { label: 'Rascunho',  color: 'var(--text-muted)' },
  ACTIVE:    { label: 'Ativa',     color: 'var(--success)' },
  PAUSED:    { label: 'Pausada',   color: 'var(--warning)' },
  COMPLETED: { label: 'Concluída', color: 'var(--info)' },
  ARCHIVED:  { label: 'Arquivada', color: 'var(--text-faint)' },
}

const TYPE_CFG: Record<CampaignType, { label: string; Icon: React.ElementType; color: string }> = {
  IMMEDIATE: { label: 'Imediata',   Icon: Zap,        color: 'var(--cat-4)' },
  SCHEDULED: { label: 'Agendada',   Icon: Clock,      color: 'var(--info)' },
}

// MK1: a agendada de todo ano diz a data; a campanha não tem outro gatilho.
const TRIGGER_LABELS: Record<string, string> = {
  ANNUAL_DATE: 'Todo ano',
}

// -- Component ----------------------------------------------------------

interface Props {
  campaigns:    CampanhaNaLista[]
  totalSent:    { celular: number; whatsapp: number }
  activeCount:  number
  /**
   * Cria, ativa, pausa e arquiva: a campanha é configuração da rede toda, só
   * da Admin da rede (o Heitor, 18/11: "Configuração da rede toda só pela conta
   * admin"). Sem isso a tela só mostra — a action recusaria o botão.
   */
  podeEditar:   boolean
  /** Por que não edita, quando é por não ser a Admin da rede (princípio 3). */
  avisoDaRede?: string | null
  /** As Admins da rede ativas: o "Quem muda" do aviso (D5 da 55ª, CU-03). */
  quemMuda?:    readonly string[]
}

type Filter = 'ALL' | CampaignStatus

export function NotificationCampaignsList({ campaigns, totalSent, activeCount, podeEditar, avisoDaRede, quemMuda = [] }: Props) {
  const fuso = useFuso()
  const router = useRouter()
  const [filter, setFilter]   = useState<Filter>('ALL')
  const [isPending, startTransition] = useTransition()
  const [loadingId, setLoadingId]    = useState<string | null>(null)

  const lastCampaign = campaigns.find(c => c.last_run_at)

  const filtered = useMemo(() => {
    if (filter === 'ALL') return campaigns
    return campaigns.filter(c => c.status === filter)
  }, [campaigns, filter])

  function handleAction(id: string, fn: () => Promise<{ error?: string }>) {
    setLoadingId(id)
    startTransition(async () => {
      const res = await fn()
      if (res?.error) alert(res.error)
      setLoadingId(null)
    })
  }

  const counts = useMemo(() => ({
    DRAFT:     campaigns.filter(c => c.status === 'DRAFT').length,
    ACTIVE:    activeCount,
    PAUSED:    campaigns.filter(c => c.status === 'PAUSED').length,
    COMPLETED: campaigns.filter(c => c.status === 'COMPLETED').length,
    ARCHIVED:  campaigns.filter(c => c.status === 'ARCHIVED').length,
  }), [campaigns, activeCount])

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'ALL',       label: `Todas (${campaigns.length})` },
    { key: 'DRAFT',     label: `Rascunho (${counts.DRAFT})` },
    { key: 'ACTIVE',    label: `Ativas (${counts.ACTIVE})` },
    { key: 'PAUSED',    label: `Pausadas (${counts.PAUSED})` },
    { key: 'COMPLETED', label: `Concluídas (${counts.COMPLETED})` },
    { key: 'ARCHIVED',  label: `Arquivadas (${counts.ARCHIVED})` },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <RealtimeRefresher topicos={['campanhas']} />

      {/* -- KPI strip -------------------------------------------- */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <KpiCard label={`Enviadas · ${NOME_DO_CANAL.celular}`} value={totalSent.celular.toLocaleString('pt-BR')} />
        <KpiCard label={`Enviadas · ${NOME_DO_CANAL.whatsapp}`} value={totalSent.whatsapp.toLocaleString('pt-BR')} />
        <KpiCard label="Campanhas ativas" value={String(activeCount)} />
        <KpiCard
          label="Último disparo"
          value={lastCampaign?.last_run_at
            ? new Date(lastCampaign.last_run_at).toLocaleDateString('pt-BR', { timeZone: fuso })
            : '—'}
        />
      </div>

      {/* -- Header ----------------------------------------------- */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        {/* Filters */}
        <SegSelect
          options={FILTERS}
          value={filter}
          onSelect={(k) => setFilter(k as Filter)}
          ariaLabel="Filtrar por status"
        />

        {podeEditar ? (
          <button
            type="button"
            onClick={() => router.push('/admin/notificacoes/nova')}
            className="btn-primary"
            data-tour="notificacoes-nova"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={15} />
            Nova campanha
          </button>
        ) : avisoDaRede ? (
          <AvisoDaConfigDaRede texto={avisoDaRede} quemMuda={quemMuda} />
        ) : null}
      </div>

      {/* -- Table ------------------------------------------------ */}
      {filtered.length === 0 ? (
        <div className="card" style={{ padding: '48px 32px', textAlign: 'center' }}>
          <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
            Nenhuma campanha encontrada
          </p>
          {/* D5 da 55ª: o convite a criar só para quem cria. */}
          {podeEditar && (
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>
              Crie sua primeira campanha para começar a se comunicar com clientes.
            </p>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Campanha', 'Tipo', 'Status', 'Enviadas', 'Lidas', 'Última execução', 'Ações'].map(h => (
                    <th key={h} style={{
                      padding: '10px 10px',
                      fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)',
                      color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em',
                      textAlign: h === 'Campanha' ? 'left' : 'center',
                      whiteSpace: 'nowrap', background: 'var(--surface-raised, var(--bg-app))',
                    }}>
                      {h === 'Enviadas' ? (
                        // A18 da 32ª (NC-06): a mesma dica do detalhe — o guardado no sino não conta.
                        <span data-dica-das-enviadas style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {h}
                          <Dica rotulo="Sobre as enviadas">{DICA_DOS_ENVIOS}</Dica>
                        </span>
                      ) : h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => {
                  const statusCfg = STATUS_CFG[c.status] ?? STATUS_CFG.DRAFT
                  const typeCfg   = TYPE_CFG[c.type]
                  const isLoading = loadingId === c.id && isPending

                  return (
                    <tr
                      key={c.id}
                      style={{ borderTop: '1px solid var(--hairline)', cursor: 'pointer' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-raised, var(--bg-app))')}
                      onMouseLeave={e => (e.currentTarget.style.background = '')}
                    >
                      {/* Name */}
                      <td style={{ padding: '13px 10px' }}>
                        <p style={{ fontWeight: 700, fontSize: 'var(--text-base-sz)', color: 'var(--text)', marginBottom: 2 }}>
                          {c.name}
                        </p>
                        {c.description && (
                          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 280 }}>
                            {c.description}
                          </p>
                        )}
                        <p data-canais style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{nomeDosCanais(c.channels)}</p>
                        {c.trigger_type && (
                          <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                            {TRIGGER_LABELS[c.trigger_type] ?? c.trigger_type}
                          </span>
                        )}
                      </td>

                      {/* Type */}
                      <td style={{ padding: '13px 10px', textAlign: 'center' }}>
                        <span style={{
                          display: 'inline-flex', alignItems: 'center', gap: 5,
                          padding: '3px 10px', borderRadius: 99,
                          fontSize: 'var(--text-sm-sz)', fontWeight: 700,
                          color: typeCfg.color,
                          background: `${typeCfg.color}18`,
                        }}>
                          <typeCfg.Icon size={11} />
                          {typeCfg.label}
                        </span>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '13px 10px', textAlign: 'center' }}>
                        <span style={{
                          display: 'inline-block', padding: '3px 10px', borderRadius: 99,
                          fontSize: 'var(--text-sm-sz)', fontWeight: 700,
                          color: statusCfg.color,
                          background: `${statusCfg.color}18`,
                        }}>
                          {statusCfg.label}
                        </span>
                      </td>

                      {/* Sent */}
                      <td data-enviadas style={{ padding: '13px 10px' }}>
                        <PorCanal contas={c.contas} valor={x => x.enviadas.toLocaleString('pt-BR')} />
                      </td>

                      {/* Read rate */}
                      <td data-lidas style={{ padding: '13px 10px' }}>
                        <PorCanal contas={c.contas} valor={taxaDeLeitura} semNome />
                      </td>

                      {/* Last run */}
                      <td style={{ padding: '13px 10px', textAlign: 'center', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
                        {c.last_run_at
                          ? new Date(c.last_run_at).toLocaleDateString('pt-BR', { timeZone: fuso })
                          : '—'}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '13px 10px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <IconBtn
                            icon={<Eye size={14} />}
                            title="Ver detalhes"
                            rotulo="Ver"
                            onClick={() => router.push(`/admin/notificacoes/${c.id}`)}
                          />
                          {podeEditar && c.status === 'DRAFT' && (
                            <IconBtn
                              icon={<Play size={14} />}
                              title="Ativar"
                              color="var(--brand)"
                              loading={isLoading}
                              onClick={() => handleAction(c.id, () => activateCampaign(c.id))}
                            />
                          )}
                          {podeEditar && c.status === 'ACTIVE' && (!c.envio_aberto || c.trigger_type) && (
                            <IconBtn
                              icon={<Pause size={14} />}
                              title="Pausar"
                              color="var(--warning)"
                              loading={isLoading}
                              onClick={() => handleAction(c.id, () => pauseCampaign(c.id))}
                            />
                          )}
                          {podeEditar && !c.envio_aberto && campanhaSeArquiva(c.status) && (
                            <IconBtn
                              icon={<Archive size={14} />}
                              title="Arquivar"
                              color="var(--text-muted)"
                              loading={isLoading}
                              onClick={() => {
                                if (confirm(`Arquivar "${c.name}"?`))
                                  handleAction(c.id, () => archiveCampaign(c.id))
                              }}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// -- Sub-components ----------------------------------------------------

/** Uma linha por canal, nunca somados. `semNome`: a coluna ao lado, na mesma linha, já mostra o nome. */
function PorCanal({ contas, valor, semNome }: { contas: readonly ContaDoCanal[]; valor: (c: ContaDoCanal) => string; semNome?: boolean }) {
  return contas.map(c => (
    <p key={c.canal} data-canal={c.canal} style={{ display: 'flex', justifyContent: semNome ? 'center' : 'space-between', gap: semNome ? 0 : 10, whiteSpace: 'nowrap' }}>
      <span className={semNome ? 'sr-only' : undefined} style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{NOME_DO_CANAL[c.canal]}</span>
      <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{valor(c)}</span>
    </p>
  ))
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div data-indicador={label} className="card" style={{ flex: '1 1 160px', padding: '16px 20px', minWidth: 140 }}>
      <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
        {label}
      </p>
      <p style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em' }}>
        {value}
      </p>
    </div>
  )
}

/**
 * A ação da linha com o NOME à vista (A22 da 11ª simulação: "Ativar" e
 * "Arquivar" eram dois ícones lado a lado, só com o `title`, e ativar a
 * campanha errada é mandar aviso a quem não devia).
 */
function IconBtn({
  icon, title, rotulo, onClick, color = 'var(--text-muted)', loading = false,
}: {
  icon: React.ReactNode
  title: string
  /** O texto à vista; sem ele, o `title`. */
  rotulo?: string
  onClick: () => void
  color?: string
  loading?: boolean
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={loading}
      data-acao-da-campanha
      style={{
        height: 30, padding: '0 10px', gap: 5, borderRadius: 8,
        border: '1px solid var(--border)',
        background: 'var(--surface)',
        color, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 'var(--text-xs-sz)', fontWeight: 700, whiteSpace: 'nowrap',
        cursor: loading ? 'wait' : 'pointer',
        opacity: loading ? 0.5 : 1,
      }}
    >
      {icon}
      <span>{rotulo ?? title}</span>
    </button>
  )
}

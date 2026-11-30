'use client'

import { useEffect, useState, useCallback } from 'react'
import { idadeEm, maskPhone } from '@estetica-os/utils'
import { useRouter, usePathname } from 'next/navigation'
import { rotaAtendimento } from '@/lib/rotas'
import { X, User, Stethoscope, Calendar, CheckCircle2, Play, ChevronRight, Loader2, Settings } from 'lucide-react'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { getTreatmentPlanDetails } from '@/actions/treatment-plans'
import { getClientPackageSessions } from '@/actions/appointments'
import { TreatmentSessionsModal } from './treatment-sessions-modal'
import { useSinais } from '@/components/shared/realtime-refresher'
import type { TreatmentFileDetails } from '@/actions/treatment-plans'
import type { ProfileClient, ProfilePackage } from './client-profile'
import { JanelaModal } from '@/components/shared/janela-modal'
import { RespostasDaAnamnese } from '@/components/branch/anamnese-geral'
import { quemRespondeu } from '@/lib/anamnese-geral'
import { situacaoDaExecucao } from '@/lib/plano-de-tratamento/situacao'
import { usadasAntesDoSistema } from '@/lib/pacotes/de-fora'
import { sessaoInterrompida, textoDaSessaoInterrompida } from '@/lib/plano-de-tratamento/sessao-no-app'
import { sessaoDoPlanoInterrompida } from '@/lib/plano-de-tratamento/sessoes-feitas'
import { useFuso } from '@/components/shared/fuso'
import { textoDeQuemCancelaOPlano } from '@/lib/equipe/textos-de-quem-pode'

// -- Helpers -------------------------------------------------------------------

// No relógio da unidade (F64), não no do aparelho.
function fmtDate(d: string | null, fuso: string) {
  return formatarNoFuso(d, "dd/MM/yyyy", fuso)
}

function fmtDateTime(d: string, fuso: string) {
  return formatarNoFuso(d, "EEE, dd MMM · HH:mm", fuso)
}

// O nome de cada situação do plano é UM (J-37): lib/plano-de-tratamento/situacao.

const APPT_STATUS: Record<string, { label: string; color: string }> = {
  SCHEDULED:   { label: 'Agendada',     color: 'var(--info)' },
  CONFIRMED:   { label: 'Confirmada',   color: 'var(--info)' },
  ARRIVED:     { label: 'Check-in', color: 'var(--success)' },
  IN_PROGRESS: { label: 'Em andamento', color: 'var(--warning)' },
  COMPLETED:   { label: 'Realizada',    color: 'var(--success)' },
  CANCELLED:   { label: 'Cancelada',    color: 'var(--danger)' },
  NO_SHOW:     { label: 'Não compareceu', color: 'var(--text-muted)' },
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p style={{
      fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
      color: 'var(--text-faint)', marginBottom: 12,
    }}>
      {children}
    </p>
  )
}

function Divider() {
  return <div style={{ height: 1, background: 'var(--hairline)', margin: '4px 0' }} />
}

// -- Sessão item ---------------------------------------------------------------

function SessionItem({
  session, index, isLast, slug, onAgendar,
}: {
  session:        TreatmentFileDetails['sessions'][number]
  index:          number
  isLast:         boolean
  slug:           string
  /** A21 da 14ª: a sessão sem horário se agenda daqui mesmo (abre o agendar dela). */
  onAgendar?:     () => void
}) {
  const fuso = useFuso()
  const router     = useRouter()
  const pathname   = usePathname()
  const appt       = session.appointment
  const apptStatus = appt?.status ?? null
  const isDone     = apptStatus === 'COMPLETED'
  const isActive   = apptStatus === 'IN_PROGRESS'
  const isBooked   = apptStatus === 'SCHEDULED' || apptStatus === 'CONFIRMED' || apptStatus === 'ARRIVED'
  // D1 da 48ª (AT-21): a sessão gasta pela desistência no meio é usada, não "Cancelada".
  const interrompida = sessaoDoPlanoInterrompida(appt ? { status: appt.status, started_at: appt.startedAt } : null)

  const dotColor = isDone ? 'var(--success)' : isActive ? 'var(--warning)' : isBooked ? 'var(--info)' : 'var(--border)'
  const dotBg    = isDone ? 'var(--success-bg)' : isActive ? 'var(--warning-soft)' : isBooked ? 'var(--info-soft)' : 'var(--bg-app)'

  const procNames = session.procedures.map(p => p.name).join(' + ')

  return (
    <div data-sessao-na-ficha style={{ display: 'flex', gap: 14 }}>
      {/* Connector */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
        <div style={{
          width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
          background: dotBg, border: `2px solid ${dotColor}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 'var(--text-2xs)', fontWeight: 800,
          color: isDone ? 'var(--success)' : dotColor,
        }}>
          {isDone ? <CheckCircle2 size={14} /> : index + 1}
        </div>
        {!isLast && (
          <div style={{ width: 2, flex: 1, minHeight: 16, background: 'var(--hairline)', margin: '4px 0' }} />
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1, paddingBottom: isLast ? 0 : 20, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', lineHeight: 1.3 }}>
              Sessão {index + 1}
              {procNames && (
                <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 500, color: 'var(--text-muted)', marginLeft: 6 }}>
                  · {procNames}
                </span>
              )}
            </p>
            {appt ? (
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                <Calendar size={10} style={{ flexShrink: 0 }} />
                {interrompida ? textoDaSessaoInterrompida(appt!.scheduledAt, fuso) : fmtDateTime(appt.scheduledAt, fuso)}
              </p>
            ) : (
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', marginTop: 3 }}>Aguardando agendamento</p>
            )}
            {appt?.notes && isDone && (
              <p style={{
                fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 6,
                background: 'var(--bg-app)', borderRadius: 6, padding: '6px 10px',
                borderLeft: '2px solid var(--brand-soft)',
              }}>
                {appt.notes}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {apptStatus && !interrompida && (
              <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: APPT_STATUS[apptStatus]?.color ?? 'var(--text-faint)' }}>
                {APPT_STATUS[apptStatus]?.label ?? apptStatus}
              </span>
            )}
            {!appt && onAgendar && (
              <button type="button" onClick={onAgendar}
                style={{ padding: '4px 9px', borderRadius: 6, fontSize: 'var(--text-2xs)', fontWeight: 700, cursor: 'pointer', background: 'var(--brand-soft)', color: 'var(--brand)', border: 'none' }}>
                Agendar
              </button>
            )}
            {(isDone || isBooked || isActive || interrompida) && appt?.id && (
              <button
                type="button"
                onClick={() => router.push(rotaAtendimento(pathname, slug, appt.id))}
                style={{
                  display: 'flex', alignItems: 'center', gap: 3,
                  padding: '4px 9px', borderRadius: 6, fontSize: 'var(--text-2xs)', fontWeight: 700, cursor: 'pointer',
                  background: isActive ? 'var(--brand)' : 'var(--bg-app)',
                  color: isActive ? 'var(--on-brand)' : 'var(--text-muted)',
                  border: `1px solid ${isActive ? 'var(--brand)' : 'var(--border)'}`,
                }}
              >
                {isActive ? <><Play size={9} /> Abrir</> : <><ChevronRight size={10} /> Ver</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// -- Linha do tempo ------------------------------------------------------------

function Timeline({ details }: { details: TreatmentFileDetails }) {
  const fuso = useFuso()
  type TLEvent = { date: string; label: string; sub: string | null; color: string; icon: React.ReactNode }
  const events: TLEvent[] = []

  if (details.evaluationDate) {
    events.push({
      date:  fmtDate(details.evaluationDate, fuso),
      label: 'Avaliação inicial',
      sub:   details.professionalName ? `com ${details.professionalName}` : null,
      color: 'var(--brand)',
      icon:  <Stethoscope size={12} />,
    })
  }

  const completed = details.sessions.filter(s => s.appointment?.status === 'COMPLETED')
  completed.forEach(s => {
    if (!s.appointment) return
    const procName = s.procedures[0]?.name ?? '—'
    events.push({
      date:  fmtDate(s.appointment.scheduledAt, fuso),
      label: `Sessão ${s.sortOrder + 1} realizada`,
      sub:   procName,
      color: 'var(--success)',
      icon:  <CheckCircle2 size={12} />,
    })
  })

  const scheduled = details.sessions.filter(s => s.appointment && (s.appointment.status === 'SCHEDULED' || s.appointment.status === 'CONFIRMED' || s.appointment.status === 'ARRIVED'))
  scheduled.forEach(s => {
    if (!s.appointment) return
    const procName = s.procedures[0]?.name ?? '—'
    events.push({
      date:  fmtDate(s.appointment.scheduledAt, fuso),
      label: `Sessão ${s.sortOrder + 1} agendada`,
      sub:   procName,
      color: 'var(--info)',
      icon:  <Calendar size={12} />,
    })
  })

  events.sort((a, b) => a.date.localeCompare(b.date))

  if (events.length === 0) {
    return <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Nenhum evento registrado ainda.</p>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {events.map((ev, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, paddingTop: 2 }}>
            <div style={{
              width: 24, height: 24, borderRadius: '50%',
              background: ev.color + '18',
              border: `1.5px solid ${ev.color}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: ev.color, flexShrink: 0,
            }}>
              {ev.icon}
            </div>
            {i < events.length - 1 && (
              <div style={{ width: 1.5, height: 28, background: 'var(--hairline)', margin: '3px 0' }} />
            )}
          </div>
          <div style={{ paddingBottom: i < events.length - 1 ? 8 : 0 }}>
            <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>{ev.label}</p>
            {ev.sub && <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginTop: 1 }}>{ev.sub}</p>}
            <p style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)', marginTop: 2 }}>{ev.date}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

// -- Props ---------------------------------------------------------------------

interface Props {
  client:          ProfileClient
  activePackage:   ProfilePackage
  branches:        { id: string; name: string }[]
  currentBranchId: string
  slug:            string
  canManageProcedures: boolean
  isNetworkWide:       boolean
  onClose:         () => void
  /** Cancelar o pacote (F2b, 2026-11-01): só o pacote vendido, para quem tem o financeiro em Gerenciar. */
  onCancelarPacote?: () => void
  /** Cancelar o plano fechado (D4 da 9ª): a mesma janela do pacote, para quem tem o financeiro em Gerenciar. */
  onCancelarPlano?: () => void
  /**
   * DP-08 (A6 da 52ª): a quem não cancela o plano aceito, quem cancela (os nomes
   * de quem alcança a unidade do plano). Ausente: nada a dizer.
   */
  quemCancelaOPlano?: string[] | null
  /** D12 da 25ª: o "Iniciar" das sessões é de quem tem o Atendimento em Gerenciar. */
  podeIniciarAtendimento?: boolean
}

// -- Modal principal -----------------------------------------------------------

export function TreatmentFileModal({ client, activePackage, branches, currentBranchId, slug, canManageProcedures, isNetworkWide, onClose, onCancelarPacote, onCancelarPlano, quemCancelaOPlano, podeIniciarAtendimento = false }: Props) {
  const fuso = useFuso()
  const [details,      setDetails]      = useState<TreatmentFileDetails | null>(null)
  // Nasce carregando quando há plano: a busca inicial sai no efeito abaixo.
  const [loading,      setLoading]      = useState(!!activePackage.planId)
  const [error,        setError]        = useState<string | null>(null)
  const [sessionsOpen, setSessionsOpen] = useState(false)
  // A21 da 14ª: o "Agendar" de uma sessão da primeira janela abre o agendar DELA.
  const [agendarSessao, setAgendarSessao] = useState<string | null>(null)
  function abrirSessoes(sessaoId: string | null = null) { setAgendarSessao(sessaoId); setSessionsOpen(true) }
  // O pacote (sem plano): as sessões já na primeira janela (A21), com "Agendar" na livre.
  const [sessoesDoPacote, setSessoesDoPacote] = useState<Awaited<ReturnType<typeof getClientPackageSessions>>['sessions'] | null>(null)

  const hasPlan = !!activePackage.planId

  useEffect(() => {
    if (activePackage.planId || sessionsOpen) return
    let vivo = true
    getClientPackageSessions(activePackage.id).then(r => { if (vivo) setSessoesDoPacote(r.sessions) }).catch(() => { if (vivo) setSessoesDoPacote([]) })
    return () => { vivo = false }
  }, [activePackage.planId, activePackage.id, sessionsOpen])

  const aplicarDetalhes = useCallback((res: Awaited<ReturnType<typeof getTreatmentPlanDetails>>) => {
    if (res.data) setDetails(res.data)
    else setError(res.error ?? 'Erro ao carregar ficha.')
    setLoading(false)
  }, [])

  // Re-busca disparada pelo realtime: liga o "carregando" e aplica a resposta.
  const fetchDetails = useCallback(() => {
    if (!activePackage.planId) return
    setLoading(true)
    getTreatmentPlanDetails(activePackage.planId, client.id).then(aplicarDetalhes)
  }, [activePackage.planId, client.id, aplicarDetalhes])

  // Busca inicial: o "carregando" já nasce ligado; aqui só se aplica a resposta.
  useEffect(() => {
    if (!hasPlan || !activePackage.planId) return
    getTreatmentPlanDetails(activePackage.planId, client.id).then(aplicarDetalhes)
  }, [hasPlan, activePackage.planId, client.id, aplicarDetalhes])

  // "Agora" para a idade, lido uma vez: o render não pode ler o relógio.
  const [agora] = useState(() => Date.now())

  // Realtime: re-busca os detalhes (pelo servidor) quando a agenda ou os planos
  // da rede mudam — o sinal, sem conteúdo (o Heitor, 19/11, "vai na 2").
  useSinais(['agenda', 'planos'], fetchDetails, !!activePackage.planId)

  // O andamento (A22): "A começar · 0 de 2 sessões", não "FECHADO".
  const situacao = situacaoDaExecucao(details?.status ?? 'ACCEPTED', activePackage.usedSessions, activePackage.totalSessions)
  const status  = { label: situacao.label, color: situacao.cor, bg: situacao.fundo }
  const pct     = activePackage.totalSessions > 0
    ? Math.round((activePackage.usedSessions / activePackage.totalSessions) * 100)
    : 0

  function maskCPF(doc: string) {
    return doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  }

  function calcAge(birthDate: string) {
    return idadeEm(birthDate, new Date(agora)) ?? 0
  }

  if (sessionsOpen) {
    return (
      <TreatmentSessionsModal
        clientPackageId={activePackage.planId ? undefined : activePackage.id}
        planId={activePackage.planId}
        planStatus={activePackage.planStatus}
        packageName={activePackage.name}
        totalSessions={activePackage.totalSessions}
        usedSessions={activePackage.usedSessions}
        clientId={client.id}
        procedureId={activePackage.procedureId}
        procedureName={activePackage.procedureName}
        price={activePackage.price}
        durationMin={activePackage.durationMin}
        slug={slug}
        branches={branches}
        currentBranchId={currentBranchId}
        canManageProcedures={canManageProcedures}
        isNetworkWide={isNetworkWide}
        onClose={() => setSessionsOpen(false)}
        podeIniciar={podeIniciarAtendimento}
        agendarSessaoId={agendarSessao}
        onCancelarPlano={onCancelarPlano}
        quemCancelaOPlano={quemCancelaOPlano}
        emAberto={activePackage.emAberto ?? null}
        sessoesPresas={!!activePackage.sessoesPresas}
      />
    )
  }

  return (
    <JanelaModal onFechar={onClose} rotulo="Ficha de tratamento" largura={720}>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 'calc(100dvh - 48px)' }}>

        {/* -- Header --------------------------------------------------- */}
        <div style={{
          background: 'var(--gradient-brand)',
          padding: '20px 24px', color: 'var(--on-brand)',
          display: 'flex', alignItems: 'flex-start', gap: 16,
          flexShrink: 0,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.08em', opacity: 0.75 }}>
                FICHA DE TRATAMENTO
              </p>
              <span data-situacao-do-tratamento style={{
                fontSize: 'var(--text-overline)', fontWeight: 800, padding: '2px 7px', borderRadius: 99,
                background: 'rgba(255,255,255,0.2)', letterSpacing: '0.06em', textTransform: 'uppercase',
              }}>
                {status.label}
              </span>
            </div>
            <p style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
              {activePackage.name}
            </p>
            {details?.professionalName && (
              <p style={{ fontSize: 'var(--text-sm-sz)', opacity: 0.8, marginTop: 4 }}>
                Profissional responsável: {details.professionalName}
              </p>
            )}
            {/* Progress */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
              <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.25)' }}>
                <div style={{ height: '100%', borderRadius: 3, background: 'var(--surface)', width: `${pct}%`, transition: 'width 0.4s' }} />
              </div>
              <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, opacity: 0.95, flexShrink: 0 }}>
                {activePackage.usedSessions} / {activePackage.totalSessions} sessões
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{
            width: 32, height: 32, borderRadius: 8, cursor: 'pointer', flexShrink: 0,
            background: 'rgba(255,255,255,0.2)', border: 'none',
            color: 'var(--on-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <X size={16} />
          </button>
        </div>

        {/* -- Body ----------------------------------------------------- */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '24px' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '40px 0', color: 'var(--text-faint)', justifyContent: 'center' }}>
              <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
              <span style={{ fontSize: 'var(--text-base-sz)' }}>Carregando ficha…</span>
            </div>
          ) : error ? (
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--danger)', padding: '20px 0' }}>{error}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>

              {/* -- Informações do cliente --------------------------- */}
              <div className="rg-2">
                <div>
                  <SectionTitle>Informações do cliente</SectionTitle>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 40, height: 40, borderRadius: 'var(--radius-field-token)',
                        background: 'var(--brand-soft)', flexShrink: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <User size={18} style={{ color: 'var(--brand)' }} />
                      </div>
                      <div>
                        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>{client.name}</p>
                        {client.document && (
                          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 1 }}>
                            CPF: {maskCPF(client.document)}
                          </p>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginLeft: 50 }}>
                      {client.birthDate && (
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text)', marginRight: 6 }}>Idade</span>
                          {calcAge(client.birthDate)} anos
                        </p>
                      )}
                      {client.phone && (
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text)', marginRight: 6 }}>Telefone</span>
                          {maskPhone(client.phone)}
                        </p>
                      )}
                      {client.email && (
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text)', marginRight: 6 }}>Email</span>
                          {client.email}
                        </p>
                      )}
                      {client.city && (
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text)', marginRight: 6 }}>Cidade</span>
                          {client.city}{client.state ? ` · ${client.state}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Avaliação inicial */}
                {details?.evaluationDate && (
                  <div>
                    <SectionTitle>Avaliação inicial</SectionTitle>
                    <div style={{
                      background: 'var(--bg-app)', borderRadius: 10,
                      padding: '14px 16px', border: '1px solid var(--border)',
                      display: 'flex', flexDirection: 'column', gap: 10,
                    }}>
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Calendar size={12} style={{ color: 'var(--brand)', flexShrink: 0 }} />
                        {fmtDate(details.evaluationDate, fuso)}
                        {details.professionalName && ` · ${details.professionalName}`}
                      </p>
                      {details.evaluationComplaints && (
                        <div>
                          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.06em', marginBottom: 4 }}>
                            QUEIXAS DO CLIENTE
                          </p>
                          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 1.5 }}>
                            {details.evaluationComplaints}
                          </p>
                        </div>
                      )}
                      {details.professionalNotes && (
                        <div>
                          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.06em', marginBottom: 4 }}>
                            NOTAS DA PROFISSIONAL
                          </p>
                          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 1.5 }}>
                            {details.professionalNotes}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Sem avaliação: mostrar notas da profissional em posição diferente */}
                {!details?.evaluationDate && details?.professionalNotes && (
                  <div>
                    <SectionTitle>Observações do tratamento</SectionTitle>
                    <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 1.6 }}>
                      {details.professionalNotes}
                    </p>
                  </div>
                )}
              </div>

              {/* -- Anamnese ---------------------------------------- */}
              {details?.anamnesis && Object.keys(details.anamnesis.respostas).length > 0 && (
                <>
                  <Divider />
                  <div>
                    <SectionTitle>Ficha de saúde</SectionTitle>
                    <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', marginBottom: 10 }}>{quemRespondeu(details.anamnesis, fuso)}</p>
                    <RespostasDaAnamnese rows={details.anamnesis.ficha.rows} respostas={details.anamnesis.respostas} />
                  </div>
                </>
              )}

              {/* -- Sessões ----------------------------------------- */}
              {(details?.sessions ?? []).length > 0 && (
                <>
                  <Divider />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                      <SectionTitle>Sessões do tratamento</SectionTitle>
                      <button
                        type="button"
                        onClick={() => abrirSessoes()}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6,
                          fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--brand)',
                          background: 'var(--brand-soft)', border: 'none',
                          padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
                        }}
                      >
                        <Settings size={12} /> Gerenciar
                      </button>
                    </div>
                    <div data-sessoes-na-ficha>
                      {details!.sessions.map((s, i) => (
                        <SessionItem
                          key={s.id}
                          session={s}
                          index={i}
                          isLast={i === details!.sessions.length - 1}
                          slug={slug}
                          onAgendar={activePackage.planStatus === 'ACCEPTED' ? () => abrirSessoes(s.id) : undefined}
                        />
                      ))}
                    </div>
                    {onCancelarPlano ? (
                      <button type="button" className="btn-ghost" onClick={onCancelarPlano} style={{ marginTop: 10 }}>
                        Cancelar plano
                      </button>
                    ) : activePackage.planStatus === 'ACCEPTED' && quemCancelaOPlano !== undefined && (
                      // A6 da 52ª (DP-08): no lugar do botão, quem cancela.
                      <p data-quem-cancela-o-plano style={{ marginTop: 10, fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                        {textoDeQuemCancelaOPlano(quemCancelaOPlano)}
                      </p>
                    )}
                  </div>
                </>
              )}

              {/* -- Para pacotes sem plan (sem sessões do plano) -- */}
              {!hasPlan && !loading && (
                <>
                  <Divider />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <SectionTitle>Sessões do tratamento</SectionTitle>
                      <button
                        type="button"
                        onClick={() => abrirSessoes()}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6,
                          fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--brand)',
                          background: 'var(--brand-soft)', border: 'none',
                          padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
                        }}
                      >
                        <Settings size={12} /> Gerenciar sessões
                      </button>
                    </div>
                    <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
                      {activePackage.usedSessions} de {activePackage.totalSessions} sessões realizadas.
                    </p>
                    {/* A21 da 14ª: as sessões já aqui, cada livre com "Agendar" — antes esta janela só tinha o botão. */}
                    {sessoesDoPacote && sessoesDoPacote.length > 0 && (
                      <div data-sessoes-na-ficha style={{ marginTop: 12 }}>
                        {sessoesDoPacote.map((s, i) => {
                          const livre = !s.appointmentId && s.status === 'AVAILABLE'
                          const usadaAntes = s.status === 'USED' && !s.appointmentId
                          return (
                            <div key={s.id} data-sessao-na-ficha style={{
                              display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0',
                              borderBottom: i === sessoesDoPacote.length - 1 ? 'none' : '1px solid var(--hairline)',
                            }}>
                              <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 700 }}>
                                Sessão {s.sessionNumber}
                                {(s.procedureName ?? activePackage.procedureName) && (
                                  <span style={{ fontWeight: 500, color: 'var(--text-muted)', marginLeft: 6 }}>· {s.procedureName ?? activePackage.procedureName}</span>
                                )}
                                <span style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)', marginTop: 2 }}>
                                  {/* AT-21 (D4 da 37ª): a sessão gasta pela desistência no meio diz que foi usada. */}
                                  {sessaoInterrompida(s.status, s.apptStatus) && s.scheduledAt ? textoDaSessaoInterrompida(s.scheduledAt, fuso)
                                    : s.scheduledAt ? fmtDateTime(s.scheduledAt, fuso) + (s.professionalName ? ` · ${s.professionalName}` : '')
                                    : usadaAntes ? 'Usada antes do sistema'
                                    : s.status === 'CANCELLED' ? 'Cancelada' : 'Sem agendamento'}
                                </span>
                              </span>
                              {/* A5 da 37ª: a sessão presa (só depois de pago) não oferece "Agendar". */}
                              {livre && !activePackage.sessoesPresas && (
                                <button type="button" onClick={() => abrirSessoes(s.id)}
                                  style={{ padding: '4px 9px', borderRadius: 6, fontSize: 'var(--text-2xs)', fontWeight: 700, cursor: 'pointer', background: 'var(--brand-soft)', color: 'var(--brand)', border: 'none' }}>
                                  Agendar
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    {activePackage.deFora && (
                      // A57: o pacote trazido de fora — as usadas antes do sistema não somem.
                      <p data-usadas-antes style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 4 }}>
                        Pacote de antes: {usadasAntesDoSistema(activePackage.usadasAntes ?? 0)}.
                        {activePackage.semValorDeReferencia && ' Sem valor de referência: a comissão de execução em percentual é R$ 0 (a de R$ fixo por sessão é paga).'}
                      </p>
                    )}
                    {onCancelarPacote && (
                      <button type="button" className="btn-ghost" onClick={onCancelarPacote} style={{ marginTop: 10 }}>
                        Cancelar pacote
                      </button>
                    )}
                  </div>
                </>
              )}

              {/* -- Linha do tempo ---------------------------------- */}
              {details && (
                <>
                  <Divider />
                  <div>
                    <SectionTitle>Linha do tempo</SectionTitle>
                    <Timeline details={details} />
                  </div>
                </>
              )}

            </div>
          )}
        </div>
      </div>
    </JanelaModal>
  )
}

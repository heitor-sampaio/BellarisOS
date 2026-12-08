'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Zap, Clock, CalendarHeart, Package, Workflow,
  Bell, CheckCircle2, CalendarDays, Star, Sparkles, AlertCircle, ChevronRight, ChevronLeft,
} from 'lucide-react'
import { createCampaign, updateCampaign, activateCampaign } from '@/actions/notification-campaigns'
import { AudiencePreview } from '@/components/admin/audience-preview'
import { EscolherClientes, type ClienteEscolhida } from '@/components/admin/escolher-clientes'
import { CanalDaCampanha } from '@/components/admin/canal-da-campanha'
import { TagPicker } from '@/components/shared/tag-picker'
import { useTagsDaRede } from '@/components/shared/use-tags-da-rede'
import { filtrosDoPublico } from '@/lib/notifications/resumo-do-publico'
import { quandoDispara } from '@/lib/notifications/quando-dispara'
import { gatilhosQueViraramModelo } from '@/lib/notifications/tipo-da-campanha'
import { campoDaCampanha } from '@/lib/notifications/hora-da-campanha'
import { nomeDoFuso } from '@/lib/unidades/fuso'
import { useFuso, RelogioDaRede } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import type { CampaignType, AudienceRules, CreateCampaignInput, NotificationCampaign } from '@/actions/notification-campaigns'

// -- Types --------------------------------------------------------------

type Procedure = { id: string; name: string; category: string | null }

const NOTIF_TYPES = [
  { value: 'promotion',             label: 'Promoção',      Icon: Sparkles,    color: 'var(--warning)' },
  { value: 'general',               label: 'Geral',         Icon: Bell,        color: 'var(--text-muted)' },
  { value: 'appointment_reminder',  label: 'Lembrete',      Icon: CalendarDays,color: 'var(--brand)' },
  { value: 'points_earned',         label: 'Pontos',        Icon: Star,        color: 'var(--warning)' },
  { value: 'package_activated',     label: 'Pacote',        Icon: Package,     color: 'var(--brand)' },
  { value: 'appointment_confirmed', label: 'Confirmação',   Icon: CheckCircle2,color: 'var(--success)' },
  { value: 'appointment_cancelled', label: 'Cancelamento',  Icon: AlertCircle, color: 'var(--danger)' },
]

// -- Main Component -----------------------------------------------------

interface Props {
  procedures: Procedure[]
  /** Editar em vez de criar. O TIPO fica travado: o servidor não o muda (é outra campanha). */
  existing?:  NotificationCampaign
  /** Quem vê as Automações ganha o link para onde os gatilhos de cada cliente foram (MK1). */
  podeVerAutomacoes?: boolean
  /** A37 da 15ª: os nomes das "Clientes específicas" da campanha que se edita. */
  clientesDaCampanha?: ClienteEscolhida[]
  /** A6 da 73ª: o programa de pontos ligado — sem ele, o tipo "Pontos" não aparece (a campanha que já o tem, sim). */
  fidelidadeLigada?: boolean
}

type Step = 1 | 2 | 3 | 4

export function NotificationCampaignForm({ procedures, existing, podeVerAutomacoes = false, clientesDaCampanha = [], fidelidadeLigada = false }: Props) {
  const router = useRouter()
  // A campanha é da rede: a hora digitada é a do relógio comum das unidades (F64, D4).
  const fuso   = useFuso()
  const [step, setStep]           = useState<Step>(1)
  const [isPending, startTransition] = useTransition()
  const [error, setError]         = useState<string | null>(null)
  /**
   * Para onde ir depois de salvar. A navegação sai num efeito, DEPOIS de a
   * transição terminar: `router.push` dentro dela disputava com o refresh que
   * o `revalidatePath` da action dispara, e o refresh ganhava — a tela ficava
   * no formulário com a campanha já salva.
   */
  const [destino, setDestino]     = useState<string | null>(null)
  useEffect(() => { if (destino) router.push(destino) }, [destino, router])

  // Step 1
  const gatilho = (existing?.trigger_config ?? {}) as { month?: number; day?: number }
  const regras  = existing?.audience_rules ?? {}
  // MK1 (2026-11-14): a campanha é Imediata ou Agendada; a agendada sai numa
  // data e hora (uma vez) ou todo ano numa data (o Dia das Mães).
  const [campType,      setCampType]      = useState<CampaignType>(existing?.type ?? 'IMMEDIATE')
  const [todoAno,       setTodoAno]       = useState(existing?.trigger_type === 'ANNUAL_DATE')
  const [scheduledAt,   setScheduledAt]   = useState(campoDaCampanha(existing?.scheduled_at, fuso))
  const [annualMonth,   setAnnualMonth]   = useState(gatilho.month ?? 3)
  const [annualDay,     setAnnualDay]     = useState(gatilho.day ?? 8)
  const ehTodoAno = campType === 'SCHEDULED' && todoAno

  // Step 2
  const [name,          setName]          = useState(existing?.name ?? '')
  const [title,         setTitle]         = useState(existing?.title ?? '')
  const [body,          setBody]          = useState(existing?.body ?? '')
  const [notifType,     setNotifType]     = useState(existing?.notification_type ?? 'promotion')

  // Step 3 — audience
  const [genders,       setGenders]       = useState<('M'|'F'|'O')[]>(regras.genders ?? [])
  const [procIds,       setProcIds]       = useState<string[]>(regras.procedure_ids ?? [])
  const [tags,          setTags]          = useState<string[]>(regras.tags ?? [])
  // As tags da rede (Configurações → Tags): digitada à mão, uma grafia
  // diferente ("vip") deixava a campanha sem ninguém. O público é FILTRO: também
  // a arquivada que alguém ainda tem (TG-14; decisão do Claude, 26/11).
  const vocabulario = useTagsDaRede(true, 'filtro')
  const [hasApp,        setHasApp]        = useState(regras.has_app_account ?? false)
  const [maxDays,       setMaxDays]       = useState<number | null>(regras.max_days_since_visit ?? null)
  // A37 da 15ª (princípio 1): a campanha também mira clientes escolhidas uma a uma.
  const [clientes,      setClientes]      = useState<ClienteEscolhida[]>(clientesDaCampanha)

  const audienceRules: AudienceRules = {
    ...(genders.length     && { genders }),
    ...(procIds.length     && { procedure_ids: procIds }),
    ...(tags.length        && { tags }),
    ...(hasApp             && { has_app_account: true }),
    ...(maxDays            && { max_days_since_visit: maxDays }),
    ...(clientes.length    && { client_ids: clientes.map(c => c.id) }),
  }

  // A19 da 11ª: "Sentimos sua falta, Ana" parecia o texto de verdade — é um
  // nome de EXEMPLO no lugar do {{first_name}}, e a tela diz.
  const NOME_DE_EXEMPLO = 'Ana'
  const usaNome = /\{\{first_name\}\}/.test(title)
  const previewTitle = title.replace(/\{\{first_name\}\}/g, NOME_DE_EXEMPLO)

  function canAdvance(): boolean {
    if (step === 1) {
      if (campType === 'SCHEDULED' && !todoAno && !scheduledAt) return false
      if (ehTodoAno && !(annualDay >= 1 && annualDay <= 31)) return false
      return true
    }
    if (step === 2) return name.trim().length > 0 && title.trim().length > 0 && body.trim().length > 0
    return true
  }

  function handleSubmit(activate: boolean) {
    setError(null)
    startTransition(async () => {
      const input: CreateCampaignInput = {
        name,
        type:              campType,
        title,
        body,
        notification_type: notifType,
        audience_rules:    audienceRules,
        channels:          ['in_app'],
        ...(campType === 'SCHEDULED' && !todoAno && { scheduled_at: scheduledAt }),
        ...(ehTodoAno && {
          trigger_type:   'ANNUAL_DATE' as const,
          trigger_config: { month: annualMonth, day: annualDay },
        }),
      }

      // Editar: `updateCampaign` (o tipo não vai — ele não muda). Até 2026-09-28
      // a action existia e nenhuma tela a chamava: campanha não se editava.
      let id: string
      if (existing) {
        const { type: _tipo, ...semTipo } = input
        void _tipo
        const upd = await updateCampaign(existing.id, semTipo)
        if (upd.error) { setError(upd.error); return }
        id = existing.id
      } else {
        const res = await createCampaign(input)
        if ('error' in res) { setError(res.error); return }
        id = res.id
      }

      if (activate) {
        const actRes = await activateCampaign(id)
        if (actRes.error) { setError(actRes.error); return }
      }

      setDestino(existing ? `/admin/notificacoes/${id}` : '/admin/notificacoes')
    })
  }

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }}>
      {/* O canal, antes de qualquer passo (D-3): a campanha é aviso no celular. */}
      <div style={{ marginBottom: 20 }}><CanalDaCampanha /></div>

      {/* -- Step indicator --------------------------------------- */}
      <StepIndicator current={step} total={4} labels={['Tipo', 'Conteúdo', 'Público', 'Revisar']} />

      {/* -- Step 1: Type & Trigger ------------------------------- */}
      {step === 1 && (
        <div className="card" style={{ padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <h2 className="card-title">Tipo de campanha</h2>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {([
              { type: 'IMMEDIATE', label: 'Imediata', desc: 'Sai ao ativar, para todo o público escolhido', Icon: Zap,   color: 'var(--cat-4)' },
              { type: 'SCHEDULED', label: 'Agendada', desc: 'Sai numa data e hora, ou todo ano numa data',  Icon: Clock, color: 'var(--info)' },
            ] as { type: CampaignType; label: string; desc: string; Icon: React.ElementType; color: string }[]).map(opt => (
              <button
                key={opt.type}
                type="button"
                onClick={() => setCampType(opt.type)}
                disabled={!!existing && existing.type !== opt.type}
                title={existing && existing.type !== opt.type ? 'O tipo não muda depois de criada' : undefined}
                style={{
                  opacity:       existing && existing.type !== opt.type ? 0.45 : 1,
                  flex:          '1 1 180px',
                  padding:       '18px 20px',
                  borderRadius:  12,
                  border:        campType === opt.type ? `2px solid ${opt.color}` : '1px solid var(--border)',
                  background:    campType === opt.type ? `${opt.color}0f` : 'var(--surface)',
                  cursor:        existing && existing.type !== opt.type ? 'not-allowed' : 'pointer',
                  textAlign:     'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <opt.Icon size={18} color={opt.color} />
                  <span style={{ fontWeight: 800, fontSize: 'var(--text-base-sz)', color: campType === opt.type ? opt.color : 'var(--text)' }}>
                    {opt.label}
                  </span>
                </div>
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{opt.desc}</p>
              </button>
            ))}
          </div>

          {/* Agendada: numa data e hora (uma vez), ou todo ano numa data. */}
          {campType === 'SCHEDULED' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div role="group" aria-label="Quando a campanha sai" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {([
                  { anual: false, label: 'Numa data e hora',   Icon: CalendarDays },
                  { anual: true,  label: 'Todo ano numa data', Icon: CalendarHeart },
                ]).map(opt => {
                  const ativo = todoAno === opt.anual
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => setTodoAno(opt.anual)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '8px 14px', borderRadius: 10,
                        border:     ativo ? '2px solid var(--brand)' : '1px solid var(--border)',
                        background: ativo ? 'var(--brand-soft)' : 'var(--surface)',
                        color:      ativo ? 'var(--brand)' : 'var(--text-muted)',
                        fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: 'pointer',
                      }}
                    >
                      <opt.Icon size={14} />
                      {opt.label}
                    </button>
                  )
                })}
              </div>

              {!todoAno && (
                <div>
                  <SectionLabel>Data e hora do disparo</SectionLabel>
                  <input
                    type="datetime-local"
                    className="field"
                    aria-label="Data e hora do disparo"
                    value={scheduledAt}
                    onChange={e => setScheduledAt(e.target.value)}
                    style={{ maxWidth: 280 }}
                  />
                  <p style={{ marginTop: 6 }}><RelogioDaRede fuso={fuso} /></p>
                </div>
              )}

              {todoAno && (
                <div>
                  <SectionLabel dica={{ rotulo: 'Sobre a data de todo ano', texto: 'Sai no dia, a partir das 09:00, para todo o público, e fica ativa para o ano que vem. A data é a mesma para todas (o Dia das Mães). O aniversário de cada cliente — a data de nascimento da ficha — é o modelo “Parabéns no aniversário” das Automações.' }}>Todo ano em</SectionLabel>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      className="field"
                      aria-label="Dia"
                      value={annualDay}
                      min={1}
                      max={31}
                      onChange={e => setAnnualDay(Number(e.target.value))}
                      style={{ width: 80 }}
                    />
                    <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>de</span>
                    <select className="field" aria-label="Mês" value={annualMonth} onChange={e => setAnnualMonth(Number(e.target.value))} style={{ width: 150 }}>
                      {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
                        .map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MK1: os gatilhos de cada cliente da campanha "automática" de antes
              são modelos nas Automações (AU1) — a tela diz onde eles estão. */}
          <div
            data-gatilhos-nas-automacoes
            style={{
              display: 'flex', gap: 10, alignItems: 'flex-start',
              padding: '12px 14px', borderRadius: 10,
              background: 'var(--bg)', border: '1px solid var(--hairline)',
            }}
          >
            <Workflow size={16} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: 2 }} />
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Para avisar cada cliente no momento dela — {gatilhosQueViraramModelo(fidelidadeLigada).map(g => g.rotulo).join(', ').replace(/, ([^,]*)$/, ' e $1')} —,
              use um modelo pronto nas{' '}
              {podeVerAutomacoes
                ? <Link href="/admin/automacoes" style={{ color: 'var(--brand)', fontWeight: 700 }}>Automações</Link>
                : <strong>Automações</strong>}
              . Ele nasce desligado: você liga quando quiser.
            </p>
          </div>
        </div>
      )}

      {/* -- Step 2: Content -------------------------------------- */}
      {step === 2 && (
        <div className="card" style={{ padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <h2 className="card-title">Conteúdo da notificação</h2>

          <div>
            <SectionLabel>Nome interno da campanha</SectionLabel>
            <input className="field" placeholder="ex: Dia das Mães" value={name} onChange={e => setName(e.target.value)} />
          </div>

          <div>
            {/* A37 da 15ª: a dica fora da caixa alta — em maiúsculas, a variável virava {{FIRST_NAME}}. */}
            <SectionLabel dica={{ rotulo: 'Como pôr o nome da cliente', texto: <>Para pôr o primeiro nome da cliente, escreva {'{{first_name}}'}.</> }}>Título</SectionLabel>
            <input
              className="field"
              placeholder="ex: Feliz Dia das Mães, {{first_name}}!"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
            {title && (
              <p style={{ marginTop: 5, fontSize: 'var(--text-sm-sz)', color: 'var(--brand)', fontWeight: 600 }}>
                <span data-previa-do-titulo>Prévia{usaNome ? ` (com um nome de exemplo, ${NOME_DE_EXEMPLO}: cada cliente recebe o dela)` : ''}: {previewTitle}</span>
              </p>
            )}
          </div>

          <div>
            <SectionLabel>Mensagem</SectionLabel>
            <textarea
              className="field"
              rows={4}
              placeholder="ex: Como presente, preparamos um desconto especial de 15% em qualquer procedimento este mês."
              value={body}
              onChange={e => setBody(e.target.value)}
              style={{ resize: 'vertical' }}
            />
          </div>

          <div>
            <SectionLabel>Tipo de notificação (ícone / cor)</SectionLabel>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {NOTIF_TYPES.filter(t => fidelidadeLigada || t.value !== 'points_earned' || t.value === existing?.notification_type).map(opt => {
                const active = notifType === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setNotifType(opt.value)}
                    style={{
                      display:      'flex', alignItems: 'center', gap: 6,
                      padding:      '7px 14px', borderRadius: 8,
                      border:       active ? `2px solid ${opt.color}` : '1px solid var(--border)',
                      background:   active ? `${opt.color}18` : 'var(--surface)',
                      cursor:       'pointer', fontSize: 'var(--text-base-sz)', fontWeight: 700,
                      color:        active ? opt.color : 'var(--text-muted)',
                    }}
                  >
                    <opt.Icon size={13} />
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* -- Step 3: Audience ------------------------------------- */}
      {step === 3 && (
        <div className="card" style={{ padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <h2 className="card-title" style={{ marginBottom: 0 }}>Segmentação de público</h2>
              <Dica rotulo="Sobre os filtros do público">
                Todos os filtros são opcionais. Deixe em branco para atingir todos os clientes ativos.
              </Dica>
            </div>
            <AudiencePreview rules={audienceRules} />
          </div>

          {/* MK2 do Bloco Tags (2026-11-14): sem filtro de unidade — a cliente é
              da rede, e as tags cobrem o recorte que a rede quiser. */}
          {/* A37 da 15ª: as clientes escolhidas uma a uma (com os outros filtros, todos valem juntos). */}
          <div data-clientes-especificas>
            <SectionLabel dica={{ rotulo: 'Sobre as clientes específicas', texto: 'Só as clientes escolhidas aqui recebem. Os outros filtros, se houver, valem junto: a cliente precisa passar por todos.' }}>
              Clientes específicas
            </SectionLabel>
            <EscolherClientes escolhidas={clientes} aoMudar={setClientes} />
          </div>

          {/* Gender */}
          <div>
            <SectionLabel>Gênero</SectionLabel>
            <div style={{ display: 'flex', gap: 8 }}>
              {([['M', 'Masculino'], ['F', 'Feminino'], ['O', 'Outro']] as [string, string][]).map(([v, lbl]) => {
                const sel = genders.includes(v as 'M'|'F'|'O')
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setGenders(sel ? genders.filter(x => x !== v) as ('M'|'F'|'O')[] : [...genders, v as 'M'|'F'|'O'])}
                    style={{
                      padding: '7px 14px', borderRadius: 8,
                      border:     sel ? '2px solid var(--brand)' : '1px solid var(--border)',
                      background: sel ? 'var(--brand-soft)' : 'var(--surface)',
                      color:      sel ? 'var(--brand)' : 'var(--text-muted)',
                      fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: 'pointer',
                    }}
                  >
                    {lbl}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Procedures */}
          <div>
            <SectionLabel>Histórico de procedimentos (clientes que já fizeram)</SectionLabel>
            <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 0' }}>
              {procedures.map(p => (
                <CheckRow
                  key={p.id}
                  label={p.name}
                  sub={p.category && p.category !== p.name ? p.category : undefined}
                  checked={procIds.includes(p.id)}
                  onChange={v => setProcIds(v ? [...procIds, p.id] : procIds.filter(x => x !== p.id))}
                  indent
                />
              ))}
            </div>
          </div>

          {/* Tags */}
          <div>
            <SectionLabel>Tags</SectionLabel>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {tags.map(t => (
                <span key={t} className="chip-filtro is-ativo" style={{ cursor: 'default', paddingRight: 6 }}>
                  {t}
                  <button type="button" onClick={() => setTags(tags.filter(x => x !== t))} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'inherit' }}>×</button>
                </span>
              ))}
            </div>
            <TagPicker selecionadas={tags} disponiveis={vocabulario ?? []} onChange={setTags} />
          </div>

          {/* Has app account */}
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={hasApp}
              onChange={e => setHasApp(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: 'var(--brand)' }}
            />
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--text)' }}>
              Apenas clientes com conta no app
            </span>
          </label>

          {/* Max days since visit */}
          <div>
            <SectionLabel>Sem visita há mais de N dias (reengajamento)</SectionLabel>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="number"
                className="field"
                value={maxDays ?? ''}
                min={1}
                placeholder="ex: 60"
                onChange={e => setMaxDays(e.target.value ? Number(e.target.value) : null)}
                style={{ width: 80 }}
              />
              {maxDays && <span style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>dias</span>}
            </div>
          </div>
        </div>
      )}

      {/* -- Step 4: Review --------------------------------------- */}
      {step === 4 && (
        <div className="card" style={{ padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <h2 className="card-title">Revisar campanha</h2>

          <ReviewRow label="Nome"       value={name} />
          <ReviewRow label="Tipo"       value={{ IMMEDIATE: 'Imediata', SCHEDULED: 'Agendada' }[campType]} />
          {campType === 'SCHEDULED' && !todoAno && scheduledAt && (
            <ReviewRow label="Agendada para" value={`${scheduledAt.slice(8, 10)}/${scheduledAt.slice(5, 7)}/${scheduledAt.slice(0, 4)} às ${scheduledAt.slice(11, 16)} (${nomeDoFuso(fuso)})`} />
          )}
          {ehTodoAno && (
            /* D8 da 11ª: quando ela sai, com a hora — a mesma regra do cron. */
            <div data-quando-dispara>
              <ReviewRow label="Dispara" value={quandoDispara('ANNUAL_DATE', { month: annualMonth, day: annualDay }, fuso)} />
            </div>
          )}
          <ReviewRow label={usaNome ? `Título (exemplo com o nome ${NOME_DE_EXEMPLO})` : 'Título'} value={previewTitle} />
          <ReviewRow label="Mensagem"   value={body} />
          <ReviewRow label="Canal"      value="Aviso no celular (push) · fica no sino do portal · não vai pelo WhatsApp" />
          {/* A15 da 7ª simulação: o público estimado vinha sem o filtro que o explica. */}
          <div data-filtros-do-publico>
            <ReviewRow label="Filtros do público" value={(() => {
              const f = filtrosDoPublico(audienceRules, { procedimentos: procedures, clientes })
              return f.length ? f.join(' · ') : 'Nenhum filtro: todas as clientes ativas'
            })()} />
          </div>

          <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 16 }}>
            <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>
              Público estimado
            </p>
            <AudiencePreview rules={audienceRules} />
          </div>

          {error && (
            <p style={{ color: 'var(--danger)', background: 'color-mix(in srgb, var(--danger) 9%, transparent)', borderRadius: 8, padding: '10px 14px', fontSize: 'var(--text-base-sz)', fontWeight: 700 }}>
              {error}
            </p>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={isPending}
              onClick={() => handleSubmit(false)}
            >
              {isPending ? 'Salvando…' : existing ? 'Salvar alterações' : 'Salvar rascunho'}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isPending}
              onClick={() => handleSubmit(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {isPending ? 'Aguarde…' : existing ? 'Salvar e ativar' : campType === 'IMMEDIATE' ? 'Ativar e enviar agora' : ehTodoAno ? 'Ativar todo ano' : 'Agendar envio'}
            </button>
          </div>
        </div>
      )}

      {/* -- Navigation ------------------------------------------- */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
        <button
          type="button"
          className="btn-ghost"
          style={{ display: 'flex', alignItems: 'center', gap: 5, visibility: step > 1 ? 'visible' : 'hidden' }}
          onClick={() => setStep(s => (s - 1) as Step)}
        >
          <ChevronLeft size={15} />
          Voltar
        </button>
        {step < 4 && (
          <button
            type="button"
            className="btn-primary"
            disabled={!canAdvance()}
            style={{ display: 'flex', alignItems: 'center', gap: 5 }}
            onClick={() => setStep(s => (s + 1) as Step)}
          >
            Próximo
            <ChevronRight size={15} />
          </button>
        )}
      </div>
    </div>
  )
}

// -- Sub-components -----------------------------------------------------

function StepIndicator({ current, total, labels }: { current: number; total: number; labels: string[] }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 28, gap: 0 }}>
      {Array.from({ length: total }, (_, i) => {
        const n    = i + 1
        const done = n < current
        const active = n === current
        return (
          <div key={n} style={{ display: 'flex', alignItems: 'center', flex: n < total ? 1 : 0 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{
                width: 32, height: 32, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 'var(--text-base-sz)', fontWeight: 800,
                background: done ? 'var(--brand)' : active ? 'var(--brand)' : 'var(--surface)',
                border:     done || active ? 'none' : '2px solid var(--border)',
                color:      done || active ? 'var(--on-brand)' : 'var(--text-muted)',
              }}>
                {done ? '✓' : n}
              </div>
              <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: active ? 'var(--brand)' : 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {labels[i]}
              </span>
            </div>
            {n < total && (
              <div style={{ flex: 1, height: 2, background: done ? 'var(--brand)' : 'var(--border)', margin: '0 4px', marginBottom: 16 }} />
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * O rótulo da seção; a explicação dele, quando há, mora na dica ao lado
 * (2026-11-16 — era um parágrafo embaixo do campo). O painel da dica volta
 * à caixa normal: a variável {{first_name}} não vira {{FIRST_NAME}} (A37 da 15ª).
 */
function SectionLabel({ children, style, dica }: {
  children: React.ReactNode; style?: React.CSSProperties
  dica?: { rotulo: string; texto: React.ReactNode }
}) {
  return (
    <p style={{
      fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)',
      textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8,
      ...(dica ? { display: 'flex', alignItems: 'center', gap: 6 } : {}), ...style,
    }}>
      {dica ? <span>{children}</span> : children}
      {dica && <Dica rotulo={dica.rotulo}>{dica.texto}</Dica>}
    </p>
  )
}

function CheckRow({ label, sub, checked, onChange, indent }: {
  label:    string
  sub?:     string
  checked:  boolean
  onChange: (v: boolean) => void
  indent?:  boolean
}) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: indent ? '7px 16px' : '7px 0', cursor: 'pointer' }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        style={{ width: 15, height: 15, accentColor: 'var(--brand)', flexShrink: 0 }}
      />
      <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: checked ? 700 : 500, color: 'var(--text)' }}>
        {label}
        {sub && <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: 'var(--text-sm-sz)', marginLeft: 5 }}>· {sub}</span>}
      </span>
    </label>
  )
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, borderBottom: '1px solid var(--hairline)', paddingBottom: 12 }}>
      <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {label}
      </span>
      <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 500, color: 'var(--text)' }}>{value}</span>
    </div>
  )
}

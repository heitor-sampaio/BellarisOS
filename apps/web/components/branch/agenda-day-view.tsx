'use client'

import { iniciaisDoNome } from '@estetica-os/utils'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { isSameDay, format } from 'date-fns'
import { eventoDesmarcado, type CalendarEvent } from './agenda-month-view'
import { SeloDaFicha } from '@/components/shared/selo-da-ficha'
import { SeloDoMenor, LinhaDoResponsavel, textoDoResponsavel } from '@/components/shared/selo-do-menor'
import { textoDoConcluido } from '@/lib/agenda/hora-real'
import { rolagemDaGrade, estenderJanela } from '@/lib/agenda/grade'
import { minutosDesenhados, liberouOHorario, ladoALado } from '@/lib/agenda/desenho'
import { agendamentosNoDia, janelaComOsTrechos, textoDoQueContinua, type TrechoDoAgendamento } from '@/lib/agenda/trecho-do-agendamento'
import { intervalosDoDia, diaDaSemana, forasDoHorario, textoDosIntervalos, type Horario } from '@/lib/agenda/horario'
import { pausasDoDia, textoDaPausa, rotuloDoDiaSemHorario } from '@/lib/agenda/intervalos-da-grade'
import { bloqueioNoDia, trechoDoBloqueio, type BloqueioDaAgenda } from '@/lib/agenda/bloqueio'
import { BlocoDoBloqueio, JanelaDoBloqueio } from '@/components/shared/bloqueio-da-agenda'
import { useAgora, passouSemFechar } from '@/lib/use-agora'
import { useFuso } from '@/components/shared/fuso'
import { naParede, fusoLocal } from '@/lib/datetime'

/** `foraDoAtende`: tem agendamento aqui e não atende mais aqui (D3 da 9ª) — a coluna fica, marcada. */
interface Professional { id: string; name: string; foraDoAtende?: boolean }

interface Props {
  currentDate:   Date
  events:        CalendarEvent[]
  professionals: Professional[]
  canWrite:      boolean
  onEventClick:  (ev: CalendarEvent) => void
  onSlotClick:   (date: Date, profId?: string) => void
  onDrop:        (eventId: string, newStart: Date, newProfId: string) => Promise<void>
  /** As horas da grade (o horário de funcionamento da unidade); sem ela, 07–21. */
  janela?:       { inicio: number; fim: number }
  /** Minutos desde a meia-noite em que a unidade abre NESTE dia (nulo: fechada). */
  aberturaDoDia?: number | null
  /**
   * O horário da unidade e o de cada profissional (J-30): a coluna sombreia o
   * que é fora do horário DELA. Sem eles, nada se sombreia.
   */
  horarioDaUnidade?:         Horario | null
  horariosDosProfissionais?: Record<string, Horario | null>
  /** Os bloqueios pontuais (decisão 3 da 7ª): o da profissional na coluna dela, o da sala acima da grade. */
  bloqueios?: BloqueioDaAgenda[]
  salas?: { id: string; name: string }[]
}

// A janela da grade vem do horário de funcionamento (prop `janela`); o
// padrão, sem ela, é o de antes. As funções abaixo a recebem.
const START_PADRAO = 7
const END_PADRAO   = 21
const HOUR_PX    = 80

interface Grade { START_HOUR: number; END_HOUR: number; TOTAL_PX: number; HOURS: number[] }
function gradeDe(inicio: number, fim: number): Grade {
  return { START_HOUR: inicio, END_HOUR: fim, TOTAL_PX: (fim - inicio) * HOUR_PX, HOURS: Array.from({ length: fim - inicio }, (_, i) => inicio + i) }
}
const GradeCtx = createContext<Grade>(gradeDe(START_PADRAO, END_PADRAO))
/**
 * A coluna das horas e a de cada profissional: as duas cabem inteiras a 375 px
 * (A26 da 11ª; A6 da 39ª: 60 + 2 × 150 passava da tela útil, 317 px, e a
 * segunda saía cortada). Com mais gente, a grade rola de lado sem a barra à
 * mostra (design.md), e as horas ficam paradas.
 */
const TIME_COL_W = 52
const COL_MIN_W = 128
const LARGURA_DA_GRADE = (colunas: number) => TIME_COL_W + Math.max(1, colunas) * COL_MIN_W
const COLUNA_PARADA: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 1, background: 'var(--surface)' }

const PROF_COLORS = [
  { bg: 'var(--brand-soft)', text: 'var(--brand)' },
  { bg: 'var(--info-soft)', text: 'var(--info)' },
  { bg: 'var(--success-soft)', text: 'var(--success)' },
  { bg: 'var(--cat-4-soft)', text: 'var(--cat-4)' },
  { bg: 'var(--cat-5-soft)', text: 'var(--cat-5)' },
  { bg: 'var(--cat-6-soft)', text: 'var(--cat-6)' },
]


function getInitials(name: string) {
  return iniciaisDoNome(name)
}

function timeToY(isoStr: string, g: Grade): number {
  const d = new Date(isoStr)
  return (d.getHours() + d.getMinutes() / 60 - g.START_HOUR) * HOUR_PX
}

function yToTime(y: number, baseDate: Date, g: Grade): Date {
  const totalMin  = g.START_HOUR * 60 + Math.round(y / HOUR_PX * 60 / 15) * 15
  const clamped   = Math.max(g.START_HOUR * 60, Math.min((g.END_HOUR - 0.25) * 60, totalMin))
  const result    = new Date(baseDate)
  result.setHours(Math.floor(clamped / 60), clamped % 60, 0, 0)
  return result
}

interface ColProps {
  pro:          Professional
  /** Os bloqueios DELA que tocam o dia. */
  bloqueios:    BloqueioDaAgenda[]
  /** Os períodos em que ela atende neste dia (unidade ∩ ela); nulo = não sombreia. */
  horarioDoDia: { de: string; ate: string }[] | null
  profColor:    { bg: string; text: string }
  events:       CalendarEvent[]
  /** O trecho de cada um NESTE dia (o que continua de antes começa no topo). */
  trechos:      Map<string, TrechoDoAgendamento>
  currentDate:  Date
  isFirst:      boolean
  canWrite:     boolean
  draggingId:   string | null
  dropPreviewY: number | null
  onEventClick: (ev: CalendarEvent) => void
  onSlotClick:  (date: Date) => void
  onDragStart:  (e: React.DragEvent, id: string) => void
  onDragEnd:    () => void
  onDragOver:   (e: React.DragEvent, el: HTMLElement) => void
  onDrop:       (e: React.DragEvent, el: HTMLElement) => Promise<void>
}

/** A dica do cartão que passou do horário em aberto (A21 da 9ª). */
const TEXTO_DO_PASSOU = 'passou do horário sem check-in nem conclusão: marque a falta, faça o check-in ou conclua'

function ProfColumn({
  pro, bloqueios, horarioDoDia, events, trechos, currentDate, isFirst, canWrite,
  draggingId, dropPreviewY,
  onEventClick, onSlotClick, onDragStart, onDragEnd, onDragOver, onDrop,
}: ColProps) {
  const colRef = useRef<HTMLDivElement>(null)
  const g = useContext(GradeCtx)
  // A grade é "de parede" (F62): o agora também, no relógio da unidade.
  const fuso = useFuso()
  const agoraReal = useAgora()
  const agora = agoraReal == null ? null : naParede(new Date(agoraReal), fuso).getTime()
  // O fora do horário dela, sombreado (J-30). O clique continua marcando ali:
  // o encaixe é permitido (§9.1) — o modal avisa.
  const foras = horarioDoDia ? forasDoHorario(horarioDoDia, g.START_HOUR * 60, g.END_HOUR * 60) : []
  // A8 da 31ª (princípio 3): a pausa entre dois períodos dela diz o nome — o
  // sombreado sozinho era o mesmo do fora do horário, e quem olhava não via.
  const pausas = horarioDoDia ? pausasDoDia(horarioDoDia) : []

  return (
    <div
      ref={colRef}
      data-coluna-do-profissional={pro.name}
      data-horario-de-trabalho={horarioDoDia ? (textoDosIntervalos(horarioDoDia) || 'Não atende') : undefined}
      style={{
        flex: 1, minWidth: COL_MIN_W, position: 'relative', isolation: 'isolate', height: g.TOTAL_PX,
        borderLeft: isFirst ? 'none' : '1px solid var(--border)',
        background: dropPreviewY !== null ? 'rgba(195,77,107,0.025)' : undefined,
        cursor: canWrite ? 'crosshair' : 'default',
      }}
      onDragOver={canWrite ? e => colRef.current && onDragOver(e, colRef.current) : undefined}
      onDrop={canWrite ? e => colRef.current && onDrop(e, colRef.current) : undefined}
      onClick={e => {
        if (!canWrite || draggingId) return
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
        onSlotClick(yToTime(e.clientY - rect.top, currentDate, g))
      }}
    >
      {foras.map(f => (
        <div key={f.de} data-fora-do-horario aria-hidden style={{
          position: 'absolute', top: (f.de / 60 - g.START_HOUR) * HOUR_PX, height: (f.ate - f.de) / 60 * HOUR_PX,
          left: 0, right: 0, background: 'var(--bg-app)', pointerEvents: 'none',
        }} />
      ))}

      {pausas.map(p => {
        const [hd, md] = p.de.split(':').map(Number), [ha, ma] = p.ate.split(':').map(Number)
        const de = (hd ?? 0) * 60 + (md ?? 0), ate = (ha ?? 0) * 60 + (ma ?? 0)
        const top = Math.max(0, (de / 60 - g.START_HOUR) * HOUR_PX)
        const fim = Math.min(g.TOTAL_PX, (ate / 60 - g.START_HOUR) * HOUR_PX)
        if (fim <= top) return null
        return (
          <div key={`pausa-${p.de}`} data-intervalo-do-horario style={{
            position: 'absolute', top, height: fim - top, left: 0, right: 0, pointerEvents: 'none',
            padding: '4px 8px', overflow: 'hidden',
            fontSize: 'var(--text-2xs)', fontWeight: 'var(--weight-semibold)', color: 'var(--text-muted)',
          }}>
            {textoDaPausa(p)}
          </div>
        )
      })}

      {/* O bloqueio pontual dela (decisão 3 da 7ª): a faixa não segura o
          clique — agendar ali abre o modal, que avisa (o encaixe é permitido). */}
      {bloqueios.map(b => {
        const noDia = bloqueioNoDia(b, currentDate)
        if (!noDia) return null
        const top = Math.max(0, (noDia.de / 60 - g.START_HOUR) * HOUR_PX)
        const fim = Math.min(g.TOTAL_PX, (noDia.ate / 60 - g.START_HOUR) * HOUR_PX)
        if (fim <= top) return null
        return <BlocoDoBloqueio key={b.id} bloqueio={b} top={top} height={fim - top} rotulo={`Bloqueado · ${b.motivo}`} podeDesfazer={canWrite} />
      })}

      {/* Hour grid lines */}
      {g.HOURS.map(h => (
        <div key={h} style={{
          position: 'absolute', top: (h - g.START_HOUR) * HOUR_PX,
          left: 0, right: 0, borderTop: '1px solid var(--border)', pointerEvents: 'none',
        }} />
      ))}

      {/* Half-hour lines */}
      {g.HOURS.map(h => (
        <div key={`h${h}`} style={{
          position: 'absolute', top: (h - g.START_HOUR) * HOUR_PX + HOUR_PX / 2,
          left: 0, right: 0, borderTop: '1px dashed var(--hairline)', pointerEvents: 'none',
        }} />
      ))}

      {/* Drop indicator */}
      {dropPreviewY !== null && (
        <div style={{ position: 'absolute', top: dropPreviewY, left: 0, right: 0, zIndex: 10, pointerEvents: 'none' }}>
          <div style={{ height: 2, background: 'var(--brand)', position: 'relative' }}>
            <div style={{ position: 'absolute', left: -4, top: -4, width: 10, height: 10, borderRadius: '50%', background: 'var(--brand)' }} />
          </div>
        </div>
      )}

      {/* Events */}
      {(() => {
        // O cancelado (com "Mostrar cancelados") divide o horário com quem o
        // ocupou depois: o ativo à esquerda, o cancelado apagado ao lado.
        // A17 da 14ª: o concluído ADIANTADO também (a régua da recusa,
        // fimDaOcupacao): ele é desenhado até a conclusão e, se ainda cruza na
        // tela com quem ocupou o resto do horário, vai para o lado.
        // D16 da 39ª (AG-26): cada um que se cruza na tela é uma COLUNA
        // (`ladoALado`, a conta das outras grades) — o cancelado e o concluído
        // adiantado do mesmo horário eram os dois "soltos", e um ficava sob o outro.
        const solto = (e: CalendarEvent) => eventoDesmarcado(e) || (e.status === 'COMPLETED' && liberouOHorario(e))
        // O que dura além do dia (25/11): o que continua de antes começa no topo
        // da grade (como o bloqueio de vários dias), e o que segue amanhã para
        // no fim dela — o resto aparece no dia seguinte.
        const caixa = (e: CalendarEvent) => {
          const tr = trechos.get(e.id)
          if (tr?.continuaDeAntes) {
            const t = Math.max(0, (tr.de / 60 - g.START_HOUR) * HOUR_PX)
            return { t, b: Math.max(t + 32, Math.min(g.TOTAL_PX, (tr.ate / 60 - g.START_HOUR) * HOUR_PX) - 4) }
          }
          const t = Math.max(0, timeToY(e.start, g))
          const b = t + Math.max(32, (minutosDesenhados(e) / 60) * HOUR_PX - 4)
          return { t, b: tr?.continuaDepois ? Math.max(t + 32, Math.min(b, g.TOTAL_PX)) : b }
        }
        const caixas = new Map(events.map(e => [e.id, caixa(e)]))
        const lados = ladoALado(events, e => caixas.get(e.id)!.t, e => caixas.get(e.id)!.b - caixas.get(e.id)!.t,
          (a, b) => Number(solto(a)) - Number(solto(b)))
        // A largura da coluna da profissional dividida pelos que se cruzam (4 px de margem de cada lado).
        const naColuna = (id: string): { left: number | string; right?: number; width?: string } => {
          const l = lados.get(id)
          if (!l || l.total < 2) return { left: 4, right: 4 }
          return { left: `calc(4px + (100% - 8px) * ${l.col} / ${l.total})`, width: `calc((100% - 8px) / ${l.total} - 2px)` }
        }
        return events.map(ev => {
        const desmarcado = eventoDesmarcado(ev)
        const eu = caixas.get(ev.id)!, euSolto = solto(ev)
        const top       = eu.t
        const height    = eu.b - eu.t
        const isDragging = draggingId === ev.id
        const isProgress  = ev.status === 'IN_PROGRESS'
        const isConfirmed = ev.status === 'CONFIRMED' || ev.status === 'ARRIVED'
        const isArrived   = ev.status === 'ARRIVED'
        const textoDoCheckin = `Check-in${ev.arrivedAt ? ` ${format(new Date(ev.arrivedAt) /* parede */, 'HH:mm')}` : ''}`
        const isScheduled = ev.status === 'SCHEDULED'
        const isCompleted = ev.status === 'COMPLETED'
        // A21 da 9ª: passou do horário e segue em aberto — marcado, nada se fecha sozinho.
        const passou      = passouSemFechar(ev, agora)
        // O que continua de antes diz o início real no lugar da hora (e não se
        // arrasta: soltar aqui remarcaria o atendimento inteiro para este dia).
        const trecho    = trechos.get(ev.id)
        const continua  = trecho?.continuaDeAntes ? textoDoQueContinua(ev.start) : null
        const timeStr   = continua ?? format(new Date(ev.start), 'HH:mm') // parede
        const isDraggable = canWrite && !isCompleted && !desmarcado && !continua
        // A24 da 8ª: até 40 min (menos de 56 px) o cartão tem DUAS linhas — a hora e a
        // cliente, o procedimento e a sala —, e as duas cabem; o de 40 cortava o
        // procedimento (eram três linhas em 49 px), e o de 30 o cortava pela metade.
        const compacto = height < 56

        if (desmarcado) {
          return (
            <div
              key={ev.id}
              data-agendamento={ev.id}
              data-cancelado=""
              onClick={e => { e.stopPropagation(); onEventClick(ev) }}
              title={`${ev.status === 'NO_SHOW' ? 'Não compareceu' : 'Cancelado'} · ${ev.clientName}${ev.motivoDoCancelamento ? `: ${ev.motivoDoCancelamento}` : ''}`}
              style={{
                position: 'absolute', top: top + 2, height,
                ...naColuna(ev.id),
                borderRadius: 8, padding: '5px 8px', overflow: 'hidden',
                cursor: 'pointer', userSelect: 'none', zIndex: 1, opacity: 0.6,
                background: 'var(--bg-app)', border: '1px dashed var(--border)',
              }}
            >
              <div style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--danger)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {timeStr} · {ev.status === 'NO_SHOW' ? 'Não compareceu' : 'Cancelado'}
              </div>
              {/* D16 da 39ª: na coluna dividida, o nome quebra a linha (até duas) em vez de cortar. */}
              <div data-cliente-do-cancelado style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text-muted)', textDecoration: 'line-through', marginTop: 2, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>
                {ev.clientName}
              </div>
              {ev.motivoDoCancelamento && height > 42 && (
                <div style={{ fontSize: 'var(--text-overline)', color: 'var(--text-muted)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {ev.motivoDoCancelamento}
                </div>
              )}
            </div>
          )
        }

        return (
          <div
            key={ev.id}
            data-agendamento={ev.id}
            data-liberou={euSolto ? '' : undefined}
            data-continua-de-antes={continua ? '' : undefined}
            data-continua-depois={trecho?.continuaDepois ? '' : undefined}
            // O cartão curto corta o texto (A23): a dica diz tudo.
            title={[timeStr, ev.clientName, ev.menor ? textoDoResponsavel(ev.menor) : null, ev.procedureName, ev.roomName, `${ev.durationMin} min`, isArrived ? textoDoCheckin : null, trecho?.continuaDepois ? 'continua no dia seguinte' : null, passou ? TEXTO_DO_PASSOU : null].filter(Boolean).join(' · ')}
            draggable={isDraggable}
            onDragStart={isDraggable ? e => { e.stopPropagation(); onDragStart(e, ev.id) } : undefined}
            onDragEnd={isDraggable ? onDragEnd : undefined}
            onClick={e => { e.stopPropagation(); onEventClick(ev) }}
            style={{
              position:   'absolute',
              top:        top + 2,
              ...naColuna(ev.id),
              height,
              borderRadius: 8,
              padding:    compacto ? '3px 8px' : '5px 8px',
              overflow:   'hidden',
              cursor:     isDraggable ? 'grab' : 'pointer',
              userSelect: 'none',
              zIndex:     isDragging ? 1 : 2,
              opacity:    isDragging ? 0.3 : 1,
              transition: 'opacity 0.1s, box-shadow 0.1s',

              background:  isProgress ? 'var(--brand-soft)' : isCompleted ? 'var(--bg-app)' : 'var(--surface)',
              border:      isScheduled
                ? '1.5px dashed var(--text-faint)'
                : `1px solid ${isProgress ? 'var(--brand-3)' : 'var(--border)'}`,
              borderLeft:  isProgress
                ? '3.5px solid var(--brand)'
                : isConfirmed
                ? '3.5px solid var(--success)'
                : isCompleted
                ? '3.5px solid var(--text-faint)'
                : '3px dashed var(--text-faint)',
            }}
            onMouseEnter={e => {
              if (!isDragging) (e.currentTarget as HTMLElement).style.boxShadow = '0 3px 12px rgba(34,22,25,.10)'
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.boxShadow = 'none'
            }}
          >
            <div style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: isCompleted ? 'var(--text-faint)' : 'var(--success)', display: 'flex', gap: 4, flexWrap: 'nowrap', overflow: 'hidden', lineHeight: 1.25 }}>
              {/* A sala no cartão (A29). */}
              <span style={{ flexShrink: 0 }}>{timeStr}{!compacto ? ` · ${ev.durationMin}min` : ''}{!compacto && ev.roomName ? ` · ${ev.roomName}` : ''}</span>
              {/* O bloco curto (30 min) não tem altura para a linha do nome: ele vem aqui. */}
              {compacto && <span style={{ color: isCompleted ? 'var(--text-muted)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.clientName}</span>}
              <SeloDaFicha estado={ev.fichaDeSaude} />
              <SeloDoMenor menor={ev.menor} />
              {/* A6 da 39ª: o item do flex encolhia até a palavra mais larga, e
                  "· Check-in 14:45" virava três linhas; o que não cabe, corta
                  (o title do cartão diz tudo). */}
              {isProgress && <span style={{ color: 'var(--brand)', whiteSpace: 'nowrap' }}>· em atend.</span>}
              {isArrived && <span style={{ whiteSpace: 'nowrap' }}>· {textoDoCheckin}</span>}
              {isCompleted && <span style={{ color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>· {textoDoConcluido(ev.start, ev.completedAt, fusoLocal()) ?? 'concluído'}</span>}
              {passou && <span data-passou-sem-fechar style={{ color: 'var(--warning)', whiteSpace: 'nowrap' }}>· passou do horário</span>}
            </div>
            {/* O bloco curto (30 min): o procedimento e a sala numa segunda linha (A23 da 6ª
                simulação — mostrava só "03:50 Paula Reis"). */}
            {compacto && (
              <div data-procedimento-do-cartao style={{ fontSize: 'var(--text-overline)', lineHeight: 1.25, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {[ev.procedureName, ev.roomName].filter(Boolean).join(' · ')}
              </div>
            )}
            {!compacto && (
              <div style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, lineHeight: 1.25, color: isCompleted ? 'var(--text-muted)' : 'var(--text)', marginTop: height > 64 ? 2 : 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {ev.clientName}
              </div>
            )}
            {/* A29 da 7ª: o cartão de 45 min (56 px) também diz o procedimento —
                a A23 da 6ª tinha feito o de 30. */}
            {!compacto && (
              <div data-procedimento-do-cartao style={{ fontSize: 'var(--text-overline)', lineHeight: 1.2, color: isProgress ? 'var(--brand)' : isConfirmed ? 'var(--success)' : 'var(--text-muted)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {ev.procedureName}
              </div>
            )}
            {/* CL-06 (A5 da 58ª): a menor diz o responsável, ou a falta dele, no bloco que tem altura (60 min ou mais). */}
            {!compacto && height >= 72 && <LinhaDoResponsavel menor={ev.menor} />}
          </div>
        )
        })
      })()}
    </div>
  )
}

export function AgendaDayView({ currentDate, events, professionals, canWrite, onEventClick, onSlotClick, onDrop, janela, aberturaDoDia, horarioDaUnidade, horariosDosProfissionais, bloqueios = [], salas = [] }: Props) {
  const [draggingId,   setDraggingId]   = useState<string | null>(null)
  const fuso = useFuso()
  const [salaAberta,   setSalaAberta]   = useState<BloqueioDaAgenda | null>(null)
  // As salas bloqueadas que tocam o dia: uma linha acima da grade (a grade é
  // por profissional, não por sala).
  const nomeDaSala = (id: string | null) => salas.find(s => s.id === id)?.name ?? 'Sala'
  const salasDoDia = bloqueios.filter(b => b.roomId && bloqueioNoDia(b, currentDate))
  const [dropTarget,   setDropTarget]   = useState<{ profId: string; y: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Os do dia: os que começam nele e os que continuam de antes (25/11: o
  // atendimento que atravessa a meia-noite, ou dura dias, ocupa cada dia — o
  // dia seguinte parecia livre, e o choque recusava).
  const doDia = agendamentosNoDia(events, currentDate)
  const todayEvents = doDia.map(x => x.ev)
  const trechos = new Map(doDia.map(x => [x.ev.id, x.trecho]))
  // A grade do horário da unidade, estendida pelos agendamentos do dia que
  // caem fora dele (um encaixe às 21 h não pode sumir da tela) e pelo que
  // atravessa a meia-noite (`janelaComOsTrechos`).
  const { inicio, fim } = janelaComOsTrechos(
    estenderJanela({ inicio: janela?.inicio ?? START_PADRAO, fim: janela?.fim ?? END_PADRAO }, doDia.filter(x => !x.trecho.continuaDeAntes).map(x => x.ev)),
    doDia.map(x => x.trecho),
  )
  const g = gradeDe(inicio, fim)

  // Hoje, a grade abre na hora de agora (uma hora antes); outro dia, no
  // primeiro atendimento ou na abertura da unidade, o que vier antes (D8,
  // 2026-10-27: sem isso a grade herdava a rolagem do dia anterior e a manhã
  // sumia). Roda a cada troca de dia, e não a cada atualização dos eventos.
  const ehHoje = isSameDay(currentDate, naParede(new Date(), fuso))
  const diaChave = format(currentDate, 'yyyy-MM-dd')
  // O que continua de antes conta do topo do dia (o trecho dele começa na meia-noite).
  const primeiroEmMin = doDia.length
    ? Math.min(...doDia.map(({ ev: e, trecho }) => { if (trecho.continuaDeAntes) return 0; const d = new Date(e.start); return d.getHours() * 60 + d.getMinutes() }))
    : null
  useEffect(() => {
    if (!scrollRef.current) return
    scrollRef.current.scrollTop = rolagemDaGrade({
      ehHoje, horaAgora: naParede(new Date(), fuso).getHours(), startHour: g.START_HOUR, hourPx: HOUR_PX,
      aberturaEmMin: aberturaDoDia ?? null, primeiroEmMin,
    })
    // A grade já hidratou e rolou (F45): o clique num cartão antes disso caía
    // noutro lugar — a rolagem o tirava de baixo do ponteiro, e o "Novo
    // agendamento" abria às 01:45 no lugar da janela do agendamento. Quem
    // precisa saber (o E2E, `cartaoNaGradeDoDia`) espera por esta marca.
    scrollRef.current.dataset.rolagem = 'pronta'
  }, [diaChave, ehHoje, g.START_HOUR, aberturaDoDia, primeiroEmMin, fuso])

  // A posição na COLUNA: o retângulo dela já anda com a rolagem da grade. Somar
  // o `scrollTop` de novo (como era) jogava o horário solto para baixo — com a
  // grade rolada até as 10:00, soltar às 11:00 marcava às 21:00 (A22 da 8ª:
  // "soltar volta sem mensagem").
  function getRelY(e: React.DragEvent, colEl: HTMLElement): number {
    const rect = colEl.getBoundingClientRect()
    return Math.max(0, e.clientY - rect.top)
  }

  function handleDragOver(e: React.DragEvent, colEl: HTMLElement, profId: string) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropTarget({ profId, y: Math.min(g.TOTAL_PX - 2, getRelY(e, colEl)) })
  }

  async function handleDrop(e: React.DragEvent, colEl: HTMLElement, profId: string) {
    e.preventDefault()
    if (!draggingId) return
    const newStart = yToTime(getRelY(e, colEl), currentDate, g)
    setDraggingId(null)
    setDropTarget(null)
    await onDrop(draggingId, newStart, profId)
  }

  if (professionals.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
        Ninguém atende nesta unidade ainda: quem tem a Equipe em Gerenciar marca o “Atende clientes” de quem atende aqui, na Equipe.
      </div>
    )
  }

  return (
    <GradeCtx.Provider value={g}>
    {salasDoDia.length > 0 && (
      <div data-bloqueios-de-sala role="group" aria-label="Salas bloqueadas neste dia" style={{
        display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 10,
        padding: '8px 12px', borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
      }}>
        <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--warning)' }}>Sala bloqueada:</span>
        {salasDoDia.map(b => (
          <button key={b.id} type="button" onClick={() => setSalaAberta(b)} style={{
            padding: '2px 10px', borderRadius: 'var(--radius-chip-token)', border: '1px solid var(--warning-border)',
            background: 'var(--surface)', color: 'var(--text)', fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)', cursor: 'pointer',
          }}>
            {nomeDaSala(b.roomId)} · {trechoDoBloqueio(b, fusoLocal())} · {b.motivo}
          </button>
        ))}
      </div>
    )}
    {salaAberta && (
      <JanelaDoBloqueio bloqueio={salaAberta} titulo={`${nomeDaSala(salaAberta.roomId)} bloqueada · ${salaAberta.motivo}`}
        podeDesfazer={canWrite} onFechar={() => setSalaAberta(null)} />
    )}
    {/* A6 da 32ª (AG-22; princípio 3): o dia em que a unidade não abre dizia só
        pelo sombreado. No estilo do "Intervalo"; o clique segue agendando (o
        encaixe é permitido — o modal avisa). */}
    {horariosDosProfissionais && rotuloDoDiaSemHorario(horarioDaUnidade ?? null, null, diaDaSemana(diaChave)) === 'Fechado' && (
      <p data-dia-fechado style={{ fontSize: 'var(--text-2xs)', fontWeight: 'var(--weight-semibold)', color: 'var(--text-muted)', marginBottom: 8 }}>
        Fechado: a unidade não abre neste dia.
      </p>
    )}
    {/* A26 da 11ª: a largura mínima é a das colunas que há (era 500 fixo — no
        celular de 412 px a coluna da segunda profissional saía cortada). A6 da
        39ª: a grade rola nos dois sentidos, sem a barra à mostra, e o cabeçalho e
        as horas ficam parados (a mesma rolagem segura os dois). */}
    <div ref={scrollRef} data-grade-do-dia style={{ overflow: 'auto', scrollbarWidth: 'none', maxHeight: 'calc(100vh - 320px)' }}>
      {/* Sticky professional headers — dentro do scroll para largura idêntica à do grid */}
      <div style={{
        display: 'flex', position: 'sticky', top: 0, zIndex: 10, minWidth: LARGURA_DA_GRADE(professionals.length),
        background: 'var(--surface)', borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ ...COLUNA_PARADA, width: TIME_COL_W, flexShrink: 0 }} />
        {professionals.map((pro, i) => {
          const clr    = PROF_COLORS[i % PROF_COLORS.length]!
          const proEvs = todayEvents.filter(e => e.professionalId === pro.id && !eventoDesmarcado(e))
          return (
            <div key={pro.id} style={{
              flex: 1, minWidth: COL_MIN_W, padding: '12px 10px',
              borderLeft: i > 0 ? '1px solid var(--border)' : 'none',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <div style={{
                  width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                  background: clr.bg,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 'var(--text-2xs)', fontWeight: 800, color: clr.text,
                }}>
                  {getInitials(pro.name)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div data-nome-do-profissional title={pro.name} style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pro.name}</div>
                  {pro.foraDoAtende && <div data-nao-atende-aqui style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 600, marginTop: 1 }}>Não atende mais nesta unidade</div>}
                  {/* A6 da 32ª: a unidade abre e ela não atende neste dia. */}
                  {horariosDosProfissionais && rotuloDoDiaSemHorario(horarioDaUnidade ?? null, horariosDosProfissionais[pro.id] ?? null, diaDaSemana(diaChave)) === 'Não atende neste dia' && (
                    <div data-nao-atende-no-dia style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', fontWeight: 'var(--weight-semibold)', marginTop: 1 }}>Não atende neste dia</div>
                  )}
                  <div style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginTop: 1 }}>
                    {proEvs.length} atendimento{proEvs.length !== 1 ? 's' : ''}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Grid */}
      <div style={{ display: 'flex', minHeight: g.TOTAL_PX, minWidth: LARGURA_DA_GRADE(professionals.length) }}>
        {/* Time labels */}
        <div style={{ ...COLUNA_PARADA, width: TIME_COL_W, flexShrink: 0 }}>
          {g.HOURS.map(h => (
            <div key={h} style={{
              position: 'absolute',
              // A29 da 7ª: o rótulo da PRIMEIRA hora (o 00:00 da unidade 24 h)
              // subia 7 px para baixo do cabeçalho fixo e saía cortado.
              top: Math.max(0, (h - g.START_HOUR) * HOUR_PX - 7),
              right: 8,
              fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', userSelect: 'none',
            }}>
              {String(h).padStart(2, '0')}:00
            </div>
          ))}
        </div>

        {/* Professional columns */}
        {professionals.map((pro, i) => {
          const proEvs       = todayEvents.filter(e => e.professionalId === pro.id)
          const isDropTarget = dropTarget?.profId === pro.id

          return (
            <ProfColumn
              key={pro.id}
              pro={pro}
              bloqueios={bloqueios.filter(b => b.professionalId === pro.id)}
              horarioDoDia={horariosDosProfissionais
                ? intervalosDoDia(horarioDaUnidade ?? null, horariosDosProfissionais[pro.id] ?? null, diaDaSemana(diaChave))
                : null}
              profColor={PROF_COLORS[i % PROF_COLORS.length]!}
              events={proEvs}
              trechos={trechos}
              currentDate={currentDate}
              isFirst={i === 0}
              canWrite={canWrite}
              draggingId={draggingId}
              dropPreviewY={isDropTarget ? (dropTarget?.y ?? null) : null}
              onEventClick={onEventClick}
              onSlotClick={date => onSlotClick(date, pro.id)}
              onDragStart={(e, id) => setDraggingId(id)}
              onDragEnd={() => { setDraggingId(null); setDropTarget(null) }}
              onDragOver={(e, el) => handleDragOver(e, el, pro.id)}
              onDrop={(e, el) => handleDrop(e, el, pro.id)}
            />
          )
        })}
      </div>
    </div>
    </GradeCtx.Provider>
  )
}

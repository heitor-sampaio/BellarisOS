'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, Lock, X } from 'lucide-react'
import { toast } from 'sonner'
import { JanelaModal } from '@/components/shared/janela-modal'
import { SegSelect } from '@/components/shared/seg-select'
import { bloquearHorario, desfazerBloqueio, marcadosNoBloqueio } from '@/actions/agenda-bloqueios'
import { trechoDoBloqueio, recusaDoBloqueio, avisoDoBloqueioLongo, type BloqueioDaAgenda } from '@/lib/agenda/bloqueio'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { naParede, daParede, fusoLocal } from '@/lib/datetime'

/**
 * O bloqueio pontual da agenda (decisão 3 do Heitor, 7ª simulação): o botão
 * "Bloquear horário" com a janela dele, o bloco na grade e a janela de um
 * bloqueio (o que é, quem bloqueou, "Desfazer bloqueio").
 *
 * O bloco da grade não segura o clique: clicar no bloqueado abre o novo
 * agendamento, que diz "Não vai ser agendado" e desliga o Confirmar (R07, o
 * Heitor, 26/11: "se ta bloqueado não dá pra marcar"). Só o rótulo do bloco
 * abre a janela dele.
 */

interface Alvo { id: string; name: string }

/**
 * "AAAA-MM-DDTHH:MM" de um Date "de parede" (F62: os campos locais são o
 * relógio da unidade), para o campo datetime-local.
 */
function local(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function BotaoBloquearHorario({ branchId, profissionais, salas = [], dia }: {
  branchId: string
  profissionais: Alvo[]
  salas?: Alvo[]
  /** O dia aberto na agenda (o padrão do início). */
  dia: Date
}) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setAberto(true)}>
        <Lock size={14} aria-hidden="true" /> Bloquear horário
      </button>
      {aberto && <JanelaDeBloquear branchId={branchId} profissionais={profissionais} salas={salas} dia={dia} onFechar={() => setAberto(false)} />}
    </>
  )
}

function JanelaDeBloquear({ branchId, profissionais, salas, dia, onFechar }: {
  branchId: string; profissionais: Alvo[]; salas: Alvo[]; dia: Date; onFechar: () => void
}) {
  const router = useRouter()
  // O dia aberto e os campos estão no relógio da UNIDADE (F62); o instante sai por `daParede`.
  const fuso = useFuso()
  const instante = (parede: string) => daParede(new Date(parede), fuso).toISOString()
  const [para, setPara] = useState<'PROFISSIONAL' | 'SALA'>('PROFISSIONAL')
  const [profId, setProfId] = useState('')
  const [salaId, setSalaId] = useState('')
  // O padrão: a próxima hora cheia do dia aberto (hoje, a partir de agora), por uma hora.
  const [padrao] = useState(() => {
    const agora = naParede(new Date(), fuso)
    const base = new Date(dia)
    if (base.toDateString() === agora.toDateString()) base.setHours(agora.getHours() + 1, 0, 0, 0)
    else base.setHours(12, 0, 0, 0)
    return { ini: local(base), fim: local(new Date(base.getTime() + 3_600_000)) }
  })
  const [inicio, setInicio] = useState(padrao.ini)
  const [fim, setFim] = useState(padrao.fim)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, iniciar] = useTransition()
  // "Dia inteiro" (A23 da 8ª simulação): a folga e as férias eram o 12:00–13:00
  // de padrão, trocado à mão. Marcado, o bloqueio vai da meia-noite do primeiro
  // dia à meia-noite depois do último.
  const diaAberto = local(dia).slice(0, 10)
  const [diaInteiro, setDiaInteiro] = useState(false)
  const [doDia, setDoDia] = useState(diaAberto)
  const [ateODia, setAteODia] = useState(diaAberto)
  // Às 23:30 a "próxima hora cheia" já é amanhã: a janela diz (A23 da 8ª).
  const diaDoInicio = inicio.slice(0, 10)
  const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  const amanha = (() => { const d = new Date(`${diaAberto}T12:00`); d.setDate(d.getDate() + 1); return local(d).slice(0, 10) })()

  const alvoId = para === 'PROFISSIONAL' ? profId : salaId
  // O período que vai gravar (o "Dia inteiro" vai da meia-noite do primeiro à
  // meia-noite depois do último). Nulo enquanto o campo está pela metade.
  function periodo(): { inicio: string; fim: string } | null {
    try {
      const depoisDoUltimo = (() => { const d = new Date(`${ateODia}T00:00`); d.setDate(d.getDate() + 1); return d })()
      return diaInteiro
        ? { inicio: instante(`${doDia}T00:00`), fim: daParede(depoisDoUltimo, fuso).toISOString() }
        : { inicio: instante(inicio), fim: instante(fim) }
    } catch { return null }
  }
  // Acima de um ano, avisa ao lado do fim e grava como está (o Heitor, 25/11:
  // "Acima de 1 ano avisa").
  const doPeriodo = periodo()
  const avisoLongo = doPeriodo ? avisoDoBloqueioLongo(doPeriodo) : null
  const avisoDoFim = avisoLongo && (
    <span role="status" data-acima-do-comum="bloqueio" style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
      {avisoLongo}
    </span>
  )
  // A10 da 32ª (AG-20): os atendimentos que continuam no período, ANTES de
  // gravar — só vinham no toast, depois. A conta é do servidor (a mesma do
  // bloquear); o resultado vale para o período e o alvo em que foi pedido.
  const chaveDoPeriodo = alvoId && doPeriodo ? `${para}|${alvoId}|${doPeriodo.inicio}|${doPeriodo.fim}` : ''
  const [marcados, setMarcados] = useState<{ chave: string; aviso: string | null } | null>(null)
  useEffect(() => {
    if (!chaveDoPeriodo) return
    const [qual, alvo, ini, ate] = chaveDoPeriodo.split('|')
    let valendo = true
    const espera = setTimeout(() => {
      marcadosNoBloqueio({
        branchId, inicio: ini, fim: ate, motivo: '',
        professionalId: qual === 'PROFISSIONAL' ? alvo : null,
        roomId: qual === 'SALA' ? alvo : null,
      }).then(r => { if (valendo) setMarcados({ chave: chaveDoPeriodo, aviso: r.aviso ?? null }) })
        .catch(() => { /* sem o aviso de antes, o toast de depois ainda diz */ })
    }, 350)
    return () => { valendo = false; clearTimeout(espera) }
  }, [chaveDoPeriodo, branchId])
  const avisoDosMarcados = marcados && marcados.chave === chaveDoPeriodo ? marcados.aviso : null

  function bloquear() {
    setErro(null)
    if (!alvoId) { setErro(para === 'SALA' ? 'Escolha a sala.' : 'Escolha quem atende.'); return }
    const p = periodo()
    const e = { inicio: p?.inicio ?? '', fim: p?.fim ?? '', motivo }
    const recusa = recusaDoBloqueio(e)
    if (recusa) { setErro(recusa); return }
    iniciar(async () => {
      const r = await bloquearHorario({
        branchId, ...e,
        professionalId: para === 'PROFISSIONAL' ? alvoId : null,
        roomId: para === 'SALA' ? alvoId : null,
      })
      if (r.error) { setErro(r.error); return }
      toast.success('Horário bloqueado.', r.aviso ? { description: r.aviso } : undefined)
      onFechar()
      router.refresh()
    })
  }

  const rotulo = { fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text-muted)' } as const
  return (
    <JanelaModal onFechar={onFechar} rotulo="Bloquear horário" largura={460} travado={gravando}>
      <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>Bloquear horário</span>
            {/* O "o que o bloqueio faz" mora na dica (2026-11-16, "A explicação mora na dica"). */}
            <Dica rotulo="O que o bloqueio faz">
              O app da cliente e o Copilot não oferecem o horário bloqueado, e ninguém marca nem remarca nele: nem pela agenda, nem pelo Copilot. O que já estava agendado continua.
            </Dica>
          </h2>
          <button type="button" className="btn-ghost" onClick={onFechar} aria-label="Fechar" style={{ padding: '4px 6px' }}><X size={16} /></button>
        </div>
        {salas.length > 0 && (
          <div role="group" aria-label="Bloquear para">
            <SegSelect ariaLabel="Bloquear para" value={para} onSelect={k => setPara(k as 'PROFISSIONAL' | 'SALA')}
              options={[{ key: 'PROFISSIONAL', label: 'Profissional' }, { key: 'SALA', label: 'Sala' }]} />
          </div>
        )}
        {/* A4 da 39ª: a profissional e a sala são seletor de dados (`.filtro-select`), com a altura do "Bloquear para". */}
        {para === 'PROFISSIONAL' && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={rotulo}>Profissional</span>
            <select className="filtro-select" value={profId} onChange={e => setProfId(e.target.value)} aria-label="Profissional">
              <option value="">Selecione…</option>
              {profissionais.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {para === 'SALA' && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={rotulo}>Sala</span>
            <select className="filtro-select" value={salaId} onChange={e => setSalaId(e.target.value)} aria-label="Sala">
              <option value="">Selecione…</option>
              {salas.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-semibold)', color: 'var(--text)' }}>
          <input type="checkbox" checked={diaInteiro} onChange={e => setDiaInteiro(e.target.checked)} />
          Dia inteiro
        </label>
        {diaInteiro ? (
          <div className="form-2col">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={rotulo}>Do dia</span>
              <input type="date" className="field" value={doDia} aria-label="Do dia"
                onChange={e => { setDoDia(e.target.value); if (e.target.value > ateODia) setAteODia(e.target.value) }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={rotulo}>Até o dia</span>
              <input type="date" className="field" value={ateODia} min={doDia} aria-label="Até o dia" onChange={e => setAteODia(e.target.value)} />
              {avisoDoFim}
            </label>
          </div>
        ) : (
          <>
            <div className="form-2col">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={rotulo}>Início</span>
                <input type="datetime-local" className="field" value={inicio} onChange={e => setInicio(e.target.value)} aria-label="Início" />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={rotulo}>Fim</span>
                <input type="datetime-local" className="field" value={fim} onChange={e => setFim(e.target.value)} aria-label="Fim" />
                {avisoDoFim}
              </label>
            </div>
            {diaDoInicio !== diaAberto && (
              <p data-bloqueio-outro-dia role="note" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                {diaDoInicio === amanha
                  ? `O bloqueio começa no dia seguinte, ${ddmm(diaDoInicio)}: a próxima hora cheia já é amanhã. Confira o início.`
                  : `O bloqueio começa em ${ddmm(diaDoInicio)}, não no dia aberto na agenda (${ddmm(diaAberto)}).`}
              </p>
            )}
          </>
        )}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={rotulo}>Motivo</span>
          <input className="field" value={motivo} maxLength={200} onChange={e => setMotivo(e.target.value)} aria-label="Motivo"
            placeholder="Almoço, folga, férias, manutenção…" />
        </label>
        {avisoDosMarcados && (
          <p role="status" data-marcados-no-bloqueio style={{
            fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)',
            background: 'var(--warning-soft)', borderRadius: 'var(--radius-field-token)', padding: '8px 12px',
          }}>
            {avisoDosMarcados}
          </p>
        )}
        {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={onFechar} disabled={gravando}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={bloquear} disabled={gravando}>{gravando ? 'Bloqueando…' : 'Bloquear'}</button>
        </div>
      </div>
    </JanelaModal>
  )
}

/**
 * O bloco do bloqueio na grade: a faixa (sem segurar o clique, que agenda e
 * avisa) e o rótulo, que abre a janela do bloqueio.
 */
/** A altura de uma linha de rótulo de bloqueio na grade (A5 da 55ª: dois do mesmo topo, um abaixo do outro). */
export const ALTURA_DO_ROTULO = 20

export function BlocoDoBloqueio({ bloqueio, top, height, rotulo, podeDesfazer, esquerda = 0, estreita = false, linhaDoRotulo = 0 }: {
  bloqueio: BloqueioDaAgenda
  top: number
  height: number
  /** "Bloqueado · Almoço" — e, na grade da rede, de quem é. */
  rotulo: string
  podeDesfazer: boolean
  esquerda?: number
  /**
   * A23 da 11ª: na agenda da REDE a coluna é da UNIDADE inteira — o bloqueio
   * de UMA profissional pintado nela toda parecia a clínica fechada. Ali ele
   * é uma faixa estreita na borda, com o rótulo dizendo de quem é.
   */
  estreita?: boolean
  /** A linha do rótulo (`linhasDosRotulos`): o rótulo de outro bloqueio do mesmo topo fica acima (A5 da 55ª). */
  linhaDoRotulo?: number
}) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <div data-bloqueio={bloqueio.id} data-bloqueio-estreito={estreita || undefined} style={{
        position: 'absolute', top, height, ...(estreita ? { right: 0, width: 6 } : { left: esquerda, right: 0 }), zIndex: 0, pointerEvents: 'none',
        background: estreita ? 'var(--warning-border)' : 'var(--warning-soft)',
        borderTop: '1px dashed var(--warning-border)', borderBottom: '1px dashed var(--warning-border)',
        opacity: 0.85,
      }} />
      {/* O rótulo é um irmão, por cima dos cartões: o agendamento que começa
          junto com o bloqueio o cobriria. */}
      <button type="button" data-rotulo-do-bloqueio={bloqueio.id} title={`${rotulo} · ${trechoDoBloqueio(bloqueio, fusoLocal())}`}
        onClick={e => { e.stopPropagation(); setAberto(true) }}
        style={{
          position: 'absolute', top: top + 2 + linhaDoRotulo * ALTURA_DO_ROTULO, right: 4, maxWidth: `calc(100% - ${esquerda + 8}px)`, zIndex: 3,
          display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 8px',
          borderRadius: 'var(--radius-chip-token)', border: '1px solid var(--warning-border)', background: 'var(--surface)',
          fontSize: 'var(--text-overline)', fontWeight: 'var(--weight-bold)', color: 'var(--warning)', cursor: 'pointer',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
        <Ban size={11} aria-hidden="true" style={{ flexShrink: 0 }} /> {rotulo}
      </button>
      {/* A janela mora dentro da coluna da grade: o clique nela não pode subir
          até a coluna (que abriria um novo agendamento). */}
      {aberto && (
        <span style={{ display: 'contents' }} onClick={e => e.stopPropagation()}>
          <JanelaDoBloqueio bloqueio={bloqueio} titulo={rotulo} podeDesfazer={podeDesfazer} onFechar={() => setAberto(false)} />
        </span>
      )}
    </>
  )
}

/**
 * O bloqueio na vista da SEMANA (sobra da F30, 2026-11-05): a célula do dia não
 * tem horas, então ele é uma etiqueta — "Bloqueado das 12:00 às 13:00 · Almoço"
 * — que abre a mesma janela do bloqueio. O clique não sobe à célula (que abre
 * o novo agendamento).
 */
export function EtiquetaDoBloqueio({ bloqueio, texto, titulo, podeDesfazer }: {
  bloqueio: BloqueioDaAgenda
  /** O que a etiqueta diz. */
  texto: string
  /** O título da janela ("Bloqueado · Almoço", e de quem é na rede). */
  titulo: string
  podeDesfazer: boolean
}) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" data-bloqueio-da-semana={bloqueio.id}
        data-profissional={bloqueio.professionalId ?? undefined} data-sala={bloqueio.roomId ?? undefined}
        title={texto} onClick={e => { e.stopPropagation(); setAberto(true) }}
        style={{
          // A26 da 22ª: a etiqueta quebra a linha — cortada, dizia "Bloqueado das 12…".
          display: 'flex', alignItems: 'flex-start', gap: 4, width: '100%', marginBottom: 4, padding: '3px 6px',
          borderRadius: 'var(--radius-chip-token)', border: '1px dashed var(--warning-border)', background: 'var(--warning-soft)',
          fontSize: 'var(--text-overline)', fontWeight: 'var(--weight-bold)', color: 'var(--warning)', cursor: 'pointer', textAlign: 'left',
          lineHeight: 'var(--leading-snug)',
        }}>
        <Ban size={11} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{texto}</span>
      </button>
      {aberto && (
        <span style={{ display: 'contents' }} onClick={e => e.stopPropagation()}>
          <JanelaDoBloqueio bloqueio={bloqueio} titulo={titulo} podeDesfazer={podeDesfazer} onFechar={() => setAberto(false)} />
        </span>
      )}
    </>
  )
}

export function JanelaDoBloqueio({ bloqueio, titulo, podeDesfazer, onFechar }: {
  bloqueio: BloqueioDaAgenda; titulo: string; podeDesfazer: boolean; onFechar: () => void
}) {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  const [desfazendo, iniciar] = useTransition()
  function desfazer() {
    setErro(null)
    iniciar(async () => {
      const r = await desfazerBloqueio(bloqueio.id)
      if (r.error) { setErro(r.error); return }
      toast.success('Bloqueio desfeito: o horário voltou a ficar livre.')
      onFechar()
      router.refresh()
    })
  }
  return (
    <JanelaModal onFechar={onFechar} rotulo="Horário bloqueado" largura={420} travado={desfazendo}>
      <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>Horário bloqueado</span>
            <Dica rotulo="O que o bloqueio faz">
              O app da cliente e o Copilot não oferecem este horário, e ninguém marca nem remarca nele, nem pela agenda.
            </Dica>
          </h2>
          <button type="button" className="btn-ghost" onClick={onFechar} aria-label="Fechar" style={{ padding: '4px 6px' }}><X size={16} /></button>
        </div>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)' }}>{titulo}</p>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-soft)' }}>
          {trechoDoBloqueio(bloqueio, fusoLocal()).replace(/^d/, 'D')} · Motivo: {bloqueio.motivo}
        </p>
        {bloqueio.criadoPorNome && <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Bloqueado por {bloqueio.criadoPorNome}.</p>}
        {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
        {podeDesfazer ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn-secondary" onClick={onFechar} disabled={desfazendo}>Fechar</button>
            <button type="button" className="btn-primary" onClick={desfazer} disabled={desfazendo}>{desfazendo ? 'Desfazendo…' : 'Desfazer bloqueio'}</button>
          </div>
        ) : (
          // A13 da 32ª (princípio 7): quem tem a Agenda em Ver vê o bloqueio e fecha
          // pelo botão, como os outros — era só o X do canto.
          <div data-bloqueio-so-de-leitura style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" className="btn-secondary" onClick={onFechar}>Fechar</button>
          </div>
        )}
      </div>
    </JanelaModal>
  )
}

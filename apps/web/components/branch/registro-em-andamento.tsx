'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, Save } from 'lucide-react'
import { saveDraftNotes } from '@/actions/appointments'

/**
 * A evolução do atendimento EM ANDAMENTO, escrita na aba Prontuário da ficha
 * (D5 da 54ª; Decisão B4 — decisão do Claude, 01/12; AT-03, UM4: o clínico é
 * do Prontuário em Gerenciar, sem precisar atender). O mesmo "Salvar evolução"
 * da tela do atendimento (D4 da 41ª), pela mesma action (`saveDraftNotes`, que
 * confere a permissão, a rede e o alcance). Quem conclui recebe o que se salvou
 * aqui pelo sinal do prontuário.
 */
export function RegistroEmAndamento({ appointmentId, evolucao, intercorrencias }: {
  appointmentId:   string
  evolucao:        string | null
  intercorrencias: string | null
}) {
  const router = useRouter()
  const [notas, setNotas] = useState(evolucao ?? '')
  const [interc, setInterc] = useState(intercorrencias ?? '')
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const id = (campo: string) => `em-andamento-${campo}-${appointmentId}`

  async function salvar() {
    setSalvando(true); setErro(null); setSalvo(false)
    const fd = new FormData()
    fd.set('appointment_id', appointmentId)
    fd.set('notes', notas)
    fd.set('intercurrences', interc)
    const r = await saveDraftNotes(null, fd)
    setSalvando(false)
    if (r.error) { setErro(r.error); return }
    setSalvo(true)
    router.refresh()
  }

  return (
    <div data-registro-em-andamento={appointmentId} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label htmlFor={id('evolucao')} className="field-label">Evolução</label>
        <textarea id={id('evolucao')} value={notas} onChange={e => { setNotas(e.target.value); setSalvo(false) }} rows={4} className="field" style={{ resize: 'vertical' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label htmlFor={id('intercorrencias')} className="field-label">Intercorrências</label>
        <textarea id={id('intercorrencias')} value={interc} onChange={e => { setInterc(e.target.value); setSalvo(false) }} rows={2} className="field" style={{ resize: 'vertical' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" data-salvar-evolucao onClick={salvar} disabled={salvando} className="btn-primary" style={{ fontSize: 'var(--text-base-sz)' }}>
          {salvando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          {salvando ? 'Salvando…' : 'Salvar evolução'}
        </button>
        {salvo && !salvando && (
          <span data-evolucao-salva role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', color: 'var(--success)', fontWeight: 700 }}>
            <CheckCircle2 size={13} aria-hidden="true" /> Salvo
          </span>
        )}
        {erro && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', fontWeight: 600 }}>{erro}</p>}
      </div>
    </div>
  )
}

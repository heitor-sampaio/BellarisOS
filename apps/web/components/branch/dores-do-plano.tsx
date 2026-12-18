'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { getDoresDoPlano, salvarDoresDoPlano, type DoresDoPlanoNaTela } from '@/actions/dores-do-plano'
import { erroParaTela } from '@/lib/erro-na-tela'

/**
 * As dores/queixas do registro de onde o plano veio (R114-4 + R124, o Heitor,
 * 18/12): sem elas o plano não se aceita nem vai à cliente, e a tela do plano
 * não tinha o campo. Quem vê o clínico lê; quem tem o Atendimento e o
 * Prontuário em Gerenciar edita. O plano sem avaliação não mostra nada.
 */
export function DoresDoPlano({ planId, atendimentoDaTela = null }: {
  planId: string
  /** Aberto por cima do atendimento: se o plano é dele, o campo já está na tela do atendimento. */
  atendimentoDaTela?: string | null
}) {
  const id = useId()
  const [dados, setDados] = useState<DoresDoPlanoNaTela | null>(null)
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [salvando, iniciar] = useTransition()

  useEffect(() => {
    let vivo = true
    getDoresDoPlano(planId)
      .then(r => { if (!vivo) return; setDados(r.data ?? null); setTexto(r.data?.queixas ?? ''); setErro(r.error ?? null) })
      .catch(e => { if (vivo) setErro(erroParaTela(e, 'Não foi possível ler as dores do atendimento.')) })
    return () => { vivo = false }
  }, [planId])

  if (!dados && !erro) return null
  if (dados && atendimentoDaTela && dados.atendimentoId === atendimentoDaTela) return null
  const mudou = !!dados && texto.trim() !== dados.queixas.trim()

  function salvar() {
    if (!dados) return
    setErro(null); setSalvo(false)
    iniciar(async () => {
      try {
        const r = await salvarDoresDoPlano(planId, texto)
        if (r.error) { setErro(r.error); return }
        setDados({ ...dados, queixas: texto.trim() })
        setTexto(texto.trim())
        setSalvo(true)
      } catch (e) {
        setErro(erroParaTela(e, 'Não foi possível salvar agora.'))
      }
    })
  }

  return (
    <div data-dores-do-plano style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {dados?.podeEditar ? (
        <>
          <label className="field-label" htmlFor={id}>Dores/queixas</label>
          <textarea id={id} className="field" rows={3} value={texto} disabled={salvando}
            onChange={e => { setTexto(e.target.value); setSalvo(false) }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="btn-secondary" onClick={salvar} disabled={salvando || !mudou}>
              {salvando ? 'Salvando…' : 'Salvar dores'}
            </button>
            {salvo && !mudou && (
              <span role="status" data-dores-salvas style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: 'var(--success)' }}>Salvo</span>
            )}
          </div>
        </>
      ) : dados ? (
        <>
          <span className="field-label">Dores/queixas</span>
          <p style={{ fontSize: 'var(--text-base-sz)', color: dados.queixas ? 'var(--text)' : 'var(--text-faint)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {dados.queixas || 'Em branco'}
          </p>
        </>
      ) : null}
      {erro && <p role="alert" style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: 'var(--danger)' }}>{erro}</p>}
    </div>
  )
}

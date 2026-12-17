'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { getProfissionalDoPlano, trocarProfissionalDoPlano, type ProfissionalDoPlanoNaTela } from '@/actions/profissional-do-plano'
import { erroParaTela } from '@/lib/erro-na-tela'

/**
 * A profissional responsável pelo plano (R109, o Heitor, 16/12): quem monta e
 * atende já vem escolhida; por escolher, o campo pede. Troca-se entre quem
 * atende na unidade até o contrato ser assinado; depois, só se lê.
 */
export function ProfissionalDoPlano({ planId, onTrocou }: { planId: string; onTrocou?: () => void }) {
  const id = useId()
  const [dados, setDados] = useState<ProfissionalDoPlanoNaTela | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, iniciar] = useTransition()

  useEffect(() => {
    let vivo = true
    getProfissionalDoPlano(planId)
      .then(r => { if (!vivo) return; setDados(r.data ?? null); setErro(r.error ?? null) })
      .catch(e => { if (vivo) setErro(erroParaTela(e, 'Não foi possível ler a profissional do plano.')) })
    return () => { vivo = false }
  }, [planId])

  if (!dados && !erro) return null

  function trocar(novo: string) {
    if (!dados || !novo) return
    const antes = dados
    setErro(null)
    setDados({ ...dados, atual: dados.opcoes.find(o => o.id === novo) ?? null })
    iniciar(async () => {
      try {
        const r = await trocarProfissionalDoPlano(planId, novo)
        if (r.error) { setErro(r.error); setDados(antes); return }
        onTrocou?.()
      } catch (e) {
        setErro(erroParaTela(e, 'Não foi possível salvar agora.'))
        setDados(antes)
      }
    })
  }

  return (
    <div data-profissional-do-plano style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 360 }}>
      {dados?.podeTrocar ? (
        <>
          <label className="field-label" htmlFor={id}>Profissional responsável</label>
          <select id={id} className="field" value={dados.atual?.id ?? ''} disabled={salvando} onChange={e => trocar(e.target.value)}>
            {!dados.atual && <option value="">Selecione…</option>}
            {dados.opcoes.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          {!dados.atual && (
            <p role="status" style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: 'var(--warning)' }}>
              {dados.opcoes.length ? 'Escolha quem atende este plano.' : 'Ninguém atende nesta unidade. Marque o “Atende clientes” em Equipe.'}
            </p>
          )}
        </>
      ) : dados?.atual ? (
        <>
          <span className="field-label">Profissional responsável</span>
          <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)' }}>{dados.atual.name}</p>
        </>
      ) : null}
      {erro && <p role="alert" style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: 'var(--danger)' }}>{erro}</p>}
    </div>
  )
}

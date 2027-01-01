'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { buscarRedes, ligarARede } from '@/actions/conversas'
import type { RedeDaConversa } from '@/lib/conversas/ler'

/** A rede ligada à conversa, e a busca que a liga ou troca. */
export function RedeDaConversaNaTela({ conversa, rede, podeEditar }: { conversa: string; rede: RedeDaConversa | null; podeEditar: boolean }) {
  const [buscando, setBuscando] = useState(false)
  const [termo, setTermo] = useState('')
  const [redes, setRedes] = useState<{ id: string; nome: string }[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  useEffect(() => {
    if (termo.trim().length < 2) return
    let vivo = true
    const espera = setTimeout(async () => {
      const r = await buscarRedes(termo).catch(() => null)
      if (!vivo) return
      if (r?.ok) setRedes(r.redes)
      else setErro(r?.error ?? 'Não consegui buscar as redes.')
    }, 300)
    return () => { vivo = false; clearTimeout(espera) }
  }, [termo])

  function fechar() { setBuscando(false); setTermo(''); setRedes(null); setErro(null) }
  function ligar(id: string | null) {
    setErro(null)
    iniciar(async () => {
      const r = await ligarARede(conversa, id)
      if (r.ok) fechar()
      else setErro(r.error)
    })
  }

  return (
    <div className="conversas-rede-dentro">
      <p className="conversas-rede-nome">{rede?.nome ?? 'Sem rede'}</p>
      {rede && (
        <dl className="rede-dados">
          <dt>Situação</dt><dd>{rede.situacao}</dd>
          {rede.fimDoTeste && <><dt>Teste</dt><dd>{rede.fimDoTeste}</dd></>}
          <dt>Último acesso</dt><dd>{rede.ultimoAcesso}</dd>
          {rede.responsavel && <><dt>Quem criou</dt><dd>{rede.responsavel}</dd></>}
        </dl>
      )}
      {rede && <Link href={`/redes/${rede.id}`} className="btn-secondary">Abrir a rede</Link>}
      {podeEditar && !buscando && (
        <button type="button" className="btn-ghost" onClick={() => setBuscando(true)}>{rede ? 'Trocar rede' : 'Ligar a uma rede'}</button>
      )}
      {buscando && (
        <div className="conversas-busca-rede">
          <label className="suporte-campo"><span className="field-label">Nome da rede</span>
            <input className="field" autoFocus value={termo} onChange={e => { setTermo(e.target.value); setRedes(null) }} />
          </label>
          {redes?.map(r => <button key={r.id} type="button" className="btn-ghost" disabled={pendente} onClick={() => ligar(r.id)}>{r.nome}</button>)}
          {redes?.length === 0 && termo.trim().length >= 2 && <p className="suporte-texto-fraco">Nenhuma rede encontrada.</p>}
          {rede && <button type="button" className="btn-ghost" disabled={pendente} onClick={() => ligar(null)}>Deixar sem rede</button>}
          <button type="button" className="btn-ghost" disabled={pendente} onClick={fechar}>Cancelar</button>
        </div>
      )}
      {erro && <p className="suporte-erro" role="alert">{erro}</p>}
    </div>
  )
}

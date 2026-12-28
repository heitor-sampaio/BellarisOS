'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ligarEmails } from '@/actions/emails-do-teste'

/** Liga e desliga a sequência. Ligar pergunta antes: a partir daí, os e-mails saem para as redes em teste. */
export function ChaveDosEmails({ ligados }: { ligados: boolean }) {
  const router = useRouter()
  const [perguntando, setPerguntando] = useState(false)
  const [pendente, iniciar] = useTransition()

  function mudar(ligar: boolean) {
    iniciar(async () => {
      const r = await ligarEmails(ligar)
      if (!r.ok) { toast.error(r.error); return }
      setPerguntando(false)
      toast.success(ligar ? 'Envio ligado.' : 'Envio desligado.')
      router.refresh()
    })
  }

  if (perguntando) {
    return (
      <div className="em-teste-anotacao-acoes" role="group" aria-label="Ligar o envio">
        <span className="suporte-texto-fraco">Começar a enviar às redes em teste?</span>
        <button type="button" className="btn-ghost" onClick={() => setPerguntando(false)} disabled={pendente}>Cancelar</button>
        <button type="button" className="btn-primary" onClick={() => mudar(true)} disabled={pendente}>{pendente ? 'Ligando…' : 'Ligar envio'}</button>
      </div>
    )
  }
  return (
    <button type="button" className={`filtro-toggle${ligados ? ' is-ativo' : ''}`} aria-pressed={ligados} disabled={pendente}
      onClick={() => (ligados ? mudar(false) : setPerguntando(true))}>
      <span className="interruptor" data-ligado={ligados || undefined} aria-hidden /> {ligados ? 'Envio ligado' : 'Envio desligado'}
    </button>
  )
}

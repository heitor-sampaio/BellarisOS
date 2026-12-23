'use client'

import { useState, useTransition } from 'react'
import { cancelarEnvio, continuarEnvio, pausarEnvio, reenviarFalhas } from '@/actions/campanha-whatsapp'
import type { Rodada } from '@/lib/campanhas/rodada'

export function EnvioDoWhatsapp({ rodada, podeMexer }: { rodada: Rodada; podeMexer: boolean }) {
  const [erro, setErro] = useState<string | null>(null)
  const [indo, startTransition] = useTransition()
  const fazer = (acao: () => Promise<{ error?: string }>) => startTransition(async () => setErro((await acao()).error ?? null))
  const andando = rodada.situacao === 'NA_FILA' || rodada.situacao === 'ENVIANDO'
  return (
    <section className="card" data-envio={rodada.situacao} style={{ padding: '20px 24px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {podeMexer && andando && <button type="button" className="btn-secondary" disabled={indo} onClick={() => fazer(() => pausarEnvio(rodada.id))}>Pausar envio</button>}
      {podeMexer && rodada.situacao === 'PAUSADA' && <button type="button" className="btn-primary" disabled={indo} onClick={() => fazer(() => continuarEnvio(rodada.id))}>Continuar envio</button>}
      {podeMexer && (andando || rodada.situacao === 'PAUSADA') && <button type="button" className="btn-ghost" disabled={indo} onClick={() => fazer(() => cancelarEnvio(rodada.id))}>Cancelar envio</button>}
      {podeMexer && rodada.situacao === 'CONCLUIDA' && <button type="button" className="btn-secondary" disabled={indo} onClick={() => fazer(() => reenviarFalhas(rodada.id))}>Enviar de novo</button>}
      {erro && <p role="alert" style={{ color: 'var(--danger)' }}>{erro}</p>}
    </section>
  )
}

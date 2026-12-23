'use client'

import { useState, useTransition } from 'react'

/** Um comando da campanha no detalhe: grava, e mostra a recusa do servidor. */
export function BotaoDaCampanha({ acao, className, children }: {
  acao: () => Promise<{ error?: string }>
  className: string
  children: React.ReactNode
}) {
  const [erro, setErro] = useState<string | null>(null)
  const [indo, startTransition] = useTransition()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 320 }}>
      <button type="button" className={className} disabled={indo} style={{ display: 'flex', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}
        onClick={() => startTransition(async () => {
          const r = await acao().catch(() => ({ error: 'Não consegui agora. Tente de novo.' }))
          setErro(r?.error ?? null)
        })}>
        {children}
      </button>
      {erro && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', fontWeight: 700 }}>{erro}</p>}
    </div>
  )
}

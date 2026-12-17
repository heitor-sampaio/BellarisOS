'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { ehSemAcesso } from '@estetica-os/nucleo/lib/sem-acesso'

/**
 * O erro DENTRO do painel do sistema, no lugar da página (o menu fica à mão).
 * O GERENTE que digitava o endereço de "Nova rede" (`/redes/nova`, só do
 * ADMIN) via a tela de erro do Next, em inglês (o Heitor, 17/12, fora da
 * lista): a recusa da trava (`semAcesso`) chega aqui pelo `digest`.
 */
export default function ErroDoPainel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const semAcesso = ehSemAcesso(error)

  useEffect(() => {
    if (!semAcesso) console.error('[sistema/error]', error)
  }, [error, semAcesso])

  return (
    <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="card" style={{ maxWidth: 440, textAlign: 'center' }}>
        <h1 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)', marginBottom: 6 }}>
          {semAcesso ? 'Você não tem acesso a esta área' : 'Algo deu errado'}
        </h1>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 'var(--leading-snug)', marginBottom: 20 }}>
          {semAcesso ? 'Esta tela é para quem edita o sistema. O seu acesso é só para ver.' : 'A tela não conseguiu carregar.'}
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <Link href="/" className="btn-secondary">Ir para o início</Link>
          {!semAcesso && <button type="button" className="btn-primary" onClick={reset}>Tentar de novo</button>}
        </div>
      </div>
    </div>
  )
}

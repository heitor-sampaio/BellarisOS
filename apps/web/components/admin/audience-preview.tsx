'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Users, Smartphone } from 'lucide-react'
import { previewAudienceCount, previewDaCampanha } from '@/actions/notification-campaigns'

export type Alcance = { count: number; comAparelho: number }

/**
 * O tamanho do público e quantas RECEBEM (D-3, 2026-10-30).
 *
 * A campanha é aviso no celular: só chega a quem tem o app (ou os avisos do
 * navegador ligados). Mostrar só "~120 clientes" fazia a rede achar que
 * falava com as 120 — e chegava a 15. Os dois números vêm do servidor, com o
 * mesmo público do disparo.
 *
 * `pedir` nulo = ainda não há o que contar (`aviso` diz por quê). A resposta
 * que chega depois de a pessoa ter mudado o público não vale.
 */
export function AlcanceAoVivo({ chave, pedir, aviso, espera = 600, semCelular = false }: {
  /** Muda quando o público muda: é o que pede a contagem de novo. */
  chave: string
  pedir: (() => Promise<Alcance | { error: string }>) | null
  aviso?: string
  espera?: number
  /** A campanha não sai no celular: só o tamanho do público. */
  semCelular?: boolean
}) {
  const [conta, setConta] = useState<{ chave: string; res: Alcance | { error: string } } | null>(null)
  const ultimo = useRef(pedir)
  useEffect(() => { ultimo.current = pedir })
  const temOQueContar = pedir !== null

  useEffect(() => {
    if (!temOQueContar) return
    let vale = true
    const t = setTimeout(async () => {
      let res: Alcance | { error: string }
      try { res = await ultimo.current!() } catch { res = { error: 'Não consegui contar agora. Tente de novo.' } }
      if (vale) setConta({ chave, res })
    }, espera)
    return () => { vale = false; clearTimeout(t) }
  }, [chave, temOQueContar, espera])

  const n = (x: number) => x.toLocaleString('pt-BR')
  const res = temOQueContar && conta?.chave === chave ? conta.res : null
  const pronta = res !== null && !('error' in res)

  return (
    <div data-testid="alcance-da-campanha" aria-live="polite" style={{
      display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
      padding: '7px 14px', borderRadius: 'var(--radius-chip)',
      background: pronta ? 'var(--brand-soft)' : 'var(--surface)',
      border: '1px solid var(--border)',
      fontSize: 'var(--text-base-sz)', fontWeight: 'var(--weight-bold)',
      color: pronta ? 'var(--brand)' : 'var(--text-muted)',
      transition: 'background 200ms, color 200ms',
    }}>
      {res === null || 'error' in res ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <Users size={14} /> {!temOQueContar ? aviso : res ? res.error : 'Calculando…'}
        </span>
      ) : (
        <>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Users size={14} /> {n(res.count)} {res.count === 1 ? 'cliente' : 'clientes'} no público
          </span>
          {!semCelular && <span aria-hidden style={{ color: 'var(--text-faint)' }}>·</span>}
          {!semCelular && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Smartphone size={14} />
            {res.comAparelho === 0
              ? 'nenhuma tem o aviso no celular ligado'
              : `${n(res.comAparelho)} ${res.comAparelho === 1 ? 'vai' : 'vão'} receber o aviso no celular`}
          </span>}
        </>
      )}
    </div>
  )
}

/** O alcance de uma campanha: o público salvo, ou todas as clientes ativas (nulo). */
export function AudiencePreview({ publicoId, semCelular }: { publicoId: string | null; semCelular?: boolean }) {
  const pedir = useCallback(() => previewAudienceCount(publicoId), [publicoId])
  return <AlcanceAoVivo chave={publicoId ?? 'todas'} pedir={pedir} semCelular={semCelular} />
}

/** O alcance da campanha que ainda guarda as regras nela mesma. */
export function AlcanceDaCampanha({ campanhaId, semCelular }: { campanhaId: string; semCelular?: boolean }) {
  const pedir = useCallback(() => previewDaCampanha(campanhaId), [campanhaId])
  return <AlcanceAoVivo chave={campanhaId} pedir={pedir} semCelular={semCelular} />
}

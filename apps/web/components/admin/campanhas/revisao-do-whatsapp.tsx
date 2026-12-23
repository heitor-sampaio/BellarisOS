'use client'

import { useEffect, useRef, useState } from 'react'
import { revisarWhatsapp } from '@/actions/campanha-whatsapp'
import type { RevisaoDoWhatsapp as Revisao } from '@/lib/campanhas/revisao'
import type { ConfigDoWhatsapp } from '@/lib/campanhas/tipos'
import { contarMotivo, MOTIVOS } from '@/lib/campanhas/rotulos'
import { formatarPreco } from '@/lib/whatsapp/cobranca'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { useFuso } from '@/components/shared/fuso'

const n = (x: number) => x.toLocaleString('pt-BR')

/** O que vai acontecer no WhatsApp, contado pelo servidor com a mesma conta do disparo. */
export function RevisaoDoWhatsapp({ publicoId, campanhaId, config, comInicio }: {
  publicoId: string | null
  /** A campanha que guarda as regras nela mesma. */
  campanhaId: string | null
  config: ConfigDoWhatsapp
  /** Sai ao ativar: a previsão de término só vale contada de agora. */
  comInicio: boolean
}) {
  const fuso = useFuso()
  const [r, setR] = useState<Revisao | { error: string } | null>(null)
  const pedido = useRef(config)
  useEffect(() => {
    let vale = true
    revisarWhatsapp(publicoId, pedido.current, campanhaId).catch(() => ({ error: 'Não consegui contar agora. Tente de novo.' }))
      .then(x => { if (vale) setR(x) })
    return () => { vale = false }
  }, [publicoId, campanhaId])

  const linhas: string[] = []
  if (r && !('error' in r)) {
    linhas.push(`${n(r.total)} ${r.total === 1 ? 'cliente' : 'clientes'} no público`)
    for (const m of MOTIVOS) if (r.motivos[m]) linhas.push(contarMotivo(m, r.motivos[m]))
    if (r.janelaAberta !== null) linhas.push(`${n(r.janelaAberta)} com a janela de 24 horas aberta agora`)
    if (r.termina && comInicio) linhas.push(`Termina por volta de ${formatarNoFuso(r.termina, "dd/MM/yyyy 'às' HH:mm", fuso)}`)
    if (r.custo !== null) linhas.push(`Custo estimado na Meta: ${formatarPreco(r.custo)}`)
    if (r.limite) {
      linhas.push(r.limite.limite < 0 ? 'Limite da Meta: sem limite.'
        : `Limite da Meta: ${n(r.limite.limite)} pessoas a cada 24 horas. ${n(r.limite.usadas)} já usadas por este sistema.`)
      if (!r.limite.consultado) linhas.push('A Meta não respondeu agora: este é o último limite que ela informou, ou o menor que ela dá.')
      if (r.limite.dias > 1) linhas.push(`Vai levar cerca de ${n(r.limite.dias)} dias.`)
    }
  }
  return (
    <div data-revisao-do-whatsapp aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {!r ? <p style={{ color: 'var(--text-muted)' }}>Calculando…</p>
        : 'error' in r ? <p role="alert" style={{ color: 'var(--danger)', fontWeight: 700 }}>{r.error}</p>
        : (
          <>
            <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--brand)' }}>
              {r.recebem === 0 ? 'Ninguém vai receber por WhatsApp' : `${n(r.recebem)} ${r.recebem === 1 ? 'vai' : 'vão'} receber por WhatsApp`}
            </p>
            {linhas.map(l => <p key={l} style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>{l}</p>)}
          </>
        )}
    </div>
  )
}

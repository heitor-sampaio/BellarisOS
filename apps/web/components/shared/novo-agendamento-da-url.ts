'use client'

import { useEffect, useEffectEvent } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/**
 * O novo agendamento pedido PELA URL (`?novo=1[&cliente=<id>]`) — a porta da
 * busca universal e da ficha do cliente (2026-10-08). Abre o modal da agenda
 * (com o cliente, quando vem) e tira os parâmetros do pedido da URL: recarregar
 * a página não o reabre. Quem não pode agendar só perde os parâmetros.
 */
export interface PedidoDeAgendamento {
  /** O procedimento e a profissional do agendamento de onde veio o pedido (o "Reagendar" da falta, A27 da 7ª). */
  procedimento: string | null
  profissional: string | null
}

/**
 * Quem atende, no pedido: `?quem_atende=`, e não `?profissional=` — esse é o
 * FILTRO de profissional da agenda (18/11). Com o mesmo nome, o "Reagendar"
 * filtrava a grade e, aberto o modal, apagava o filtro que a pessoa tinha posto
 * (decisão do Claude, 28/11; princípio 3).
 */
const QUEM_ATENDE = 'quem_atende'
const DO_PEDIDO = ['novo', 'cliente', 'procedimento', QUEM_ATENDE] as const

/** A busca do "Reagendar" (AG-38): o dia, os filtros e o resto ficam; entra o pedido. */
export function buscaDoReagendar(busca: string, p: { cliente: string; procedimento?: string | null; profissional?: string | null }): string {
  const q = new URLSearchParams(busca)
  q.set('novo', '1'); q.set('cliente', p.cliente)
  if (p.procedimento) q.set('procedimento', p.procedimento); else q.delete('procedimento')
  if (p.profissional) q.set(QUEM_ATENDE, p.profissional); else q.delete(QUEM_ATENDE)
  return q.toString()
}

/** A busca sem o pedido: o dia e os filtros ficam. */
export function semOPedido(busca: string): string {
  const q = new URLSearchParams(busca)
  for (const k of DO_PEDIDO) q.delete(k)
  return q.toString()
}

export function useNovoAgendamentoDaUrl(pode: boolean, abrir: (clienteId: string | null, pedido: PedidoDeAgendamento) => void): void {
  const params   = useSearchParams()
  const router   = useRouter()
  const pathname = usePathname()
  const novo     = params.get('novo')
  const cliente  = params.get('cliente')
  const procedimento = params.get('procedimento')
  const profissional = params.get(QUEM_ATENDE)

  const aoPedir = useEffectEvent(() => {
    if (pode) abrir(cliente, { procedimento, profissional })
    const resto = semOPedido(params.toString())
    router.replace(resto ? `${pathname}?${resto}` : pathname, { scroll: false })
  })
  useEffect(() => { if (novo === '1') aoPedir() }, [novo, cliente, procedimento, profissional])
}

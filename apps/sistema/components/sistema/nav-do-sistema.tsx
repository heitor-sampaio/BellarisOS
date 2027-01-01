'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '@estetica-os/nucleo/lib/supabase/client'
import { MENU, lugarNoMenu } from '@/lib/menu'

/** No celular a linha rola de lado: o item aberto aparece inteiro. */
function useAbertoAVista(aberto: string | undefined) {
  const linha = useRef<HTMLElement>(null)
  useEffect(() => {
    linha.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [aberto])
  return linha
}

/** As conversas não lidas, relidas quando o sinal das Conversas toca (e ao trocar de tela, se um aviso se perdeu). */
function useNaoLidas(inicial: number, rota: string): number {
  const [n, setN] = useState(inicial)
  useEffect(() => {
    let vivo = true
    const reler = () => fetch('/api/conversas/nao-lidas', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(d => { if (vivo && d) setN(d.naoLidas) }).catch(() => { /* fica o número de antes */ })
    void reler()
    const supabase = createClient()
    const canal = supabase.channel(`menu-conversas-${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_chat_sinais' }, reler).subscribe()
    return () => { vivo = false; void supabase.removeChannel(canal) }
  }, [rota])
  return n
}

/** As entradas do Sistema, no topo. */
export function NavDoSistema({ naoLidas: inicial }: { naoLidas: number }) {
  const rota = usePathname()
  const lugar = lugarNoMenu(rota)
  const naoLidas = useNaoLidas(inicial, rota)
  const linha = useAbertoAVista(lugar?.secao.href)
  return (
    <nav ref={linha} className="suporte-nav sistema-nav" aria-label="Administração do sistema">
      {MENU.map(s => (
        <Link key={s.href} href={s.href} className="suporte-nav-item"
          aria-current={lugar?.secao !== s ? undefined : s.abas.length ? 'true' : 'page'}>
          {s.rotulo}
          {s.href === '/conversas' && naoLidas > 0 && <span className="suporte-contador" aria-label={`${naoLidas} não lidas`}>{naoLidas}</span>}
        </Link>
      ))}
    </nav>
  )
}

/** As abas da entrada aberta, em cima da tela. */
export function AbasDaSecao() {
  const lugar = lugarNoMenu(usePathname())
  const linha = useAbertoAVista(lugar?.aba?.href)
  if (!lugar?.secao.abas.length) return null
  return (
    <nav ref={linha} className="tabs-bar sistema-abas" aria-label={`Abas de ${lugar.secao.rotulo}`}>
      {lugar.secao.abas.map(a => (
        <Link key={a.href} href={a.href} aria-current={lugar.aba === a ? 'page' : undefined}>{a.rotulo}</Link>
      ))}
    </nav>
  )
}

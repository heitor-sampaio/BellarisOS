'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MENU, lugarNoMenu } from '@/lib/menu'

/** No celular a linha rola de lado: o item aberto aparece inteiro. */
function useAbertoAVista(aberto: string | undefined) {
  const linha = useRef<HTMLElement>(null)
  useEffect(() => {
    linha.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [aberto])
  return linha
}

/** As cinco entradas do Sistema, no topo. */
export function NavDoSistema() {
  const lugar = lugarNoMenu(usePathname())
  const linha = useAbertoAVista(lugar?.secao.href)
  return (
    <nav ref={linha} className="suporte-nav sistema-nav" aria-label="Administração do sistema">
      {MENU.map(s => (
        <Link key={s.href} href={s.href} className="suporte-nav-item"
          aria-current={lugar?.secao !== s ? undefined : s.abas.length ? 'true' : 'page'}>
          {s.rotulo}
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

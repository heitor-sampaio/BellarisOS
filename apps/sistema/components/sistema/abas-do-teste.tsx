'use client'

import { Fragment, type ReactNode } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { rotaComParams } from '@estetica-os/nucleo/lib/query-params'

interface Aba { rotulo: string; conteudo: ReactNode }

/**
 * "Em teste" / "Saíram do teste". As duas listas vêm juntas do servidor, então
 * a troca é só no navegador; o `?ver=saiu` acompanha pelo histórico, que o
 * `useSearchParams` lê (voltar, recarregar e compartilhar o link funcionam).
 */
export function AbasDoTeste({ emTeste, sairam }: { emTeste: Aba; sairam: Aba }) {
  const pathname = usePathname()
  const params = useSearchParams()
  const verSaidas = params.get('ver') === 'saiu'

  const aba = (a: Aba, saiu: boolean) => (
    <button type="button" role="tab" aria-selected={verSaidas === saiu} className="seg-chip"
      onClick={() => { if (verSaidas !== saiu) window.history.pushState(null, '', rotaComParams(pathname, params, { ver: saiu ? 'saiu' : null })) }}>
      {a.rotulo}
    </button>
  )

  return (
    <>
      <div className="seg-desktop em-teste-abas" role="tablist" aria-label="Redes em teste e que saíram">
        {aba(emTeste, false)}
        {aba(sairam, true)}
      </div>
      <Fragment key={verSaidas ? 'saiu' : 'teste'}>{(verSaidas ? sairam : emTeste).conteudo}</Fragment>
    </>
  )
}

'use client'

import { useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { chaveDaTela } from '@estetica-os/nucleo/lib/uso/catalogo'

/**
 * Diz ao servidor que funcionalidade a pessoa abriu (`POST /api/uso`), uma vez
 * por dia em cada aba do navegador. Acessório: a falha não aparece.
 */
export function RegistroDeUso({ pessoa }: { pessoa: string | null }) {
  const caminho = usePathname()
  const busca = useSearchParams()
  const chave = chaveDaTela(caminho, busca)

  useEffect(() => {
    if (!chave) return
    // Com a pessoa: no computador da clínica, várias pessoas entram na mesma aba.
    const marca = `uso:${pessoa}:${new Date().toDateString()}:${chave}`
    try { if (sessionStorage.getItem(marca)) return } catch { /* sem armazenamento, o banco ignora a repetida */ }
    fetch('/api/uso', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chave }), keepalive: true })
      .then(r => { if (r.ok) sessionStorage.setItem(marca, '1') })
      .catch(() => {})
  }, [chave, pessoa])

  return null
}

'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { versaoNova } from '@/lib/versao/nova'

const A_CADA = 5 * 60_000

/**
 * "Nova versão disponível" (o Heitor, 23/12: "com um botao para atualizar, que
 * recarrega a pagina automaticamente"). Pergunta a versão no ar de tempos em
 * tempos e ao voltar para a aba; só o clique recarrega, para não perder o que
 * está sendo digitado. `versao` é a do servidor que desenhou esta página.
 */
export function AvisoDeVersao({ versao }: { versao: string | null }) {
  // A da página: o layout redesenhado não a troca.
  const [minha] = useState(versao)
  const [noAr, setNoAr] = useState<string | null>(null)
  const [fechada, setFechada] = useState<string | null>(null)

  useEffect(() => {
    if (!minha) return
    const perguntar = () => {
      if (document.visibilityState !== 'visible') return
      fetch('/api/versao', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then((r: { versao?: string | null } | null) => { if (r?.versao) setNoAr(r.versao) })
        .catch(() => {}) // Sem rede: pergunta de novo na próxima.
    }
    const relogio = setInterval(perguntar, A_CADA)
    document.addEventListener('visibilitychange', perguntar)
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', perguntar) }
  }, [minha])

  if (!versaoNova(minha, noAr, fechada)) return null
  return (
    <div role="status" className="aviso-de-versao" data-aviso-de-versao>
      <span>Nova versão disponível</span>
      <button type="button" className="btn-primary" onClick={() => window.location.reload()}>Atualizar</button>
      <button type="button" className="btn-ghost" aria-label="Fechar" onClick={() => setFechada(noAr)} style={{ padding: 6 }}><X size={16} /></button>
    </div>
  )
}

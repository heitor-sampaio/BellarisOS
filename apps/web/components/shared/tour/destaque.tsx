'use client'

import { useEffect, useState } from 'react'

/**
 * O destaque do tour: a tela escurece, e cada marca (`data-tour`) da parada
 * fica num recorte claro com a borda rosé. A camada não pega clique
 * (`pointer-events: none`): a pessoa pode clicar no menu, e o tour fecha.
 *
 * A marca é procurada por até 3 s (a página pode demorar a desenhar). Marca
 * que não aparece, ou que está escondida (sem tamanho), não tem recorte: a
 * parada fica só com o cartão.
 */
export type Retangulo = { x: number; y: number; w: number; h: number }

const ESPERA_MS = 3000
const FOLGA = 6

function medir(marcas: readonly string[]): Retangulo[] {
  const r: Retangulo[] = []
  for (const m of marcas) {
    const el = document.querySelector(`[data-tour="${m}"]`)
    if (!el) continue
    const b = el.getBoundingClientRect()
    if (b.width === 0 || b.height === 0) continue
    r.push({ x: b.left - FOLGA, y: b.top - FOLGA, w: b.width + FOLGA * 2, h: b.height + FOLGA * 2 })
  }
  return r
}

export function useRetangulosDasMarcas(marcas: readonly string[], chave: string): Retangulo[] {
  // Guardados com a chave da parada: ao trocar de parada, os da anterior não
  // valem mais, sem precisar limpar o estado dentro do efeito.
  const lista = marcas.join('|')
  const atual = `${chave}#${lista}`
  const [medidos, setMedidos] = useState<{ de: string; rets: Retangulo[] }>({ de: '', rets: [] })

  useEffect(() => {
    const ms = lista ? lista.split('|') : []
    if (!ms.length) return
    const setRets = (rets: Retangulo[]) => setMedidos({ de: atual, rets })
    let rolou = false
    const atualizar = () => {
      const r = medir(ms)
      setRets(r)
      if (r.length && !rolou) {
        rolou = true
        document.querySelector(`[data-tour="${ms[0]}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
      return r.length === ms.length
    }
    let quadro = 0
    const aoMudar = () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(atualizar) }
    const obs = new MutationObserver(aoMudar)
    if (!atualizar()) obs.observe(document.body, { childList: true, subtree: true, attributes: true })
    const parar = window.setTimeout(() => obs.disconnect(), ESPERA_MS)
    window.addEventListener('scroll', aoMudar, true)
    window.addEventListener('resize', aoMudar)
    return () => {
      obs.disconnect()
      window.clearTimeout(parar)
      cancelAnimationFrame(quadro)
      window.removeEventListener('scroll', aoMudar, true)
      window.removeEventListener('resize', aoMudar)
    }
  }, [lista, atual])

  return medidos.de === atual ? medidos.rets : []
}

export function Destaque({ retangulos }: { retangulos: Retangulo[] }) {
  return (
    <div className="tour-camada" aria-hidden="true" data-tour-camada>
      <svg width="100%" height="100%">
        <defs>
          <mask id="tour-recortes">
            <rect width="100%" height="100%" fill="white" />
            {retangulos.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx="10" fill="black" />)}
          </mask>
        </defs>
        <rect width="100%" height="100%" className="tour-escuro" mask="url(#tour-recortes)" />
      </svg>
      {retangulos.map((r, i) => (
        <div key={i} className="tour-recorte" data-tour-recorte style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
      ))}
    </div>
  )
}

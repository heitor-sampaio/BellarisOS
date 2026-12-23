'use client'

import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import type { AcaoDoTour } from '@/lib/tour/maquina'
import type { ParadaDoTour } from '@/lib/tour/paradas'
import type { Retangulo } from './destaque'

/**
 * O cartão do tour. Nas boas-vindas, fica no canto inferior esquerdo (o
 * direito é do Copilot) e não bloqueia a tela. Guiando, vai para o lado
 * oposto ao destaque, ou ao centro quando não há destaque. No celular é uma
 * folha que sobe de baixo, abaixo da topbar (docs/regras/design.md).
 */
export function CartaoDoTour({ parada, modo, posicao, total, retangulo, primeira, ultima, comecar, onAcao }: {
  parada: ParadaDoTour
  modo: 'boas-vindas' | 'guiando'
  posicao: number
  total: number
  retangulo: Retangulo | null
  primeira: boolean
  ultima: boolean
  /** O rótulo do botão que abre: "Começar" no tour, "Ver" nas novidades. */
  comecar: string
  onAcao: (a: AcaoDoTour) => void
}) {
  const titulo = useId()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [parada.chave])

  const lado = modo === 'boas-vindas' ? 'canto'
    : !retangulo ? 'centro'
    : retangulo.x + retangulo.w / 2 > window.innerWidth / 2 ? 'esquerda' : 'direita'

  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby={titulo}
      className="tour-cartao" data-tour-cartao data-modo={modo} data-lado={lado}>
      <div className="tour-cartao-topo">
        {modo === 'guiando' && <span className="overline" data-tour-contador>{posicao} de {total}</span>}
        <button type="button" className="btn-ghost tour-fechar" aria-label="Fechar o tour" onClick={() => onAcao({ tipo: 'fechar' })}>
          <X size={16} />
        </button>
      </div>
      {modo === 'guiando' && parada.imagem && (
        // eslint-disable-next-line @next/next/no-img-element -- imagem estática de /public, sem otimização
        <img className="tour-imagem" src={parada.imagem} alt={parada.titulo} />
      )}
      <h2 id={titulo} className="tour-titulo">{parada.titulo}</h2>
      <p className="tour-texto">{parada.texto}</p>
      {parada.caminho && <p className="tour-caminho">Fica em: {parada.caminho}</p>}
      <div className="tour-botoes">
        {modo === 'boas-vindas' ? (
          <>
            <button type="button" className="btn-secondary" onClick={() => onAcao({ tipo: 'agora-nao' })}>Agora não</button>
            <button type="button" className="btn-primary" onClick={() => onAcao({ tipo: 'comecar' })}>{comecar}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" disabled={primeira} onClick={() => onAcao({ tipo: 'anterior' })}>Anterior</button>
            <button type="button" className="btn-primary" onClick={() => onAcao({ tipo: 'proximo' })}>{ultima ? 'Pronto' : 'Próximo'}</button>
          </>
        )}
      </div>
    </div>
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { reivindicarNovidades } from '@/actions/tour'
import type { NovidadesDaPessoa } from '@/lib/tour/novidades'
import { JanelaModal } from '@/components/shared/janela-modal'

/**
 * A janela das novidades (o Heitor, 23/12): de um lado o que mudou, do outro a
 * tela, em tamanho que se lê. Escolher uma novidade troca a foto e o botão que
 * a abre. Aparece uma vez por pessoa (`reivindicarNovidades`), ao entrar.
 */
export function Novidades({ novidades }: { novidades: NovidadesDaPessoa | null }) {
  const router = useRouter()
  // Fixadas ao abrir: o layout redesenhado no meio não as troca.
  const [abertas, setAbertas] = useState<NovidadesDaPessoa | null>(null)
  const [escolhida, setEscolhida] = useState(0)
  const pediu = useRef(false)
  const corpo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!novidades || pediu.current) return
    // Por cima do tour ou de outra janela, não: fica para a próxima entrada.
    if (new URL(window.location.href).searchParams.has('tour') || document.querySelector('dialog[open]')) return
    pediu.current = true
    reivindicarNovidades().then(r => { if (r.abrir) setAbertas(novidades) }, () => {})
  }, [novidades])

  // O navegador dá o foco ao primeiro botão ao abrir: aqui ele começa na janela.
  useEffect(() => { if (abertas) corpo.current?.focus({ preventScroll: true }) }, [abertas])

  if (!abertas) return null
  const fechar = () => setAbertas(null)
  const item = abertas.itens[escolhida]!
  return (
    <JanelaModal onFechar={fechar} rotulo="Novidades" largura={960}>
      <div ref={corpo} tabIndex={-1} className="novidades" data-novidades>
        <div className="novidades-texto">
          <span className="overline novidades-marca">✦ Novidades</span>
          <h2 className="novidades-titulo">{abertas.titulo}</h2>
          <div className="novidades-lista">
            {abertas.itens.map((i, n) => (
              <button key={i.chave} type="button" className="novidades-item" aria-pressed={n === escolhida} onClick={() => setEscolhida(n)}>
                <span className="novidades-item-titulo">{i.titulo}</span>
                <span className="novidades-item-texto">{i.texto}</span>
              </button>
            ))}
          </div>
          {item.href
            ? <button type="button" className="btn-primary novidades-abrir" onClick={() => { fechar(); router.push(item.href!) }}>Abrir {item.titulo}</button>
            : <button type="button" className="btn-primary novidades-abrir" onClick={fechar}>Entendi</button>}
        </div>
        <div className="novidades-vitrine">
          <div className="novidades-tela">
            {abertas.itens.map((i, n) => (
              // eslint-disable-next-line @next/next/no-img-element -- imagem estática de /public, sem otimização
              <img key={i.chave} src={i.imagem} alt={`A tela ${i.titulo}`} hidden={n !== escolhida} />
            ))}
          </div>
        </div>
        <button type="button" className="novidades-fechar" aria-label="Fechar" onClick={fechar}><X size={18} /></button>
      </div>
    </JanelaModal>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { gravarTour, reivindicarNovidades, reivindicarTour } from '@/actions/tour'
import { abreSozinho, indiceParaRetomar, type EstadoDoTour } from '@/lib/tour/estado'
import { passo, teclaDoTour, FECHADO, type AcaoDoTour, type TelaDoTour } from '@/lib/tour/maquina'
import type { ParadaDoTour } from '@/lib/tour/paradas'
import { paradasDasNovidades } from '@/lib/tour/novidades'
import { Destaque, useRetangulosDasMarcas } from './destaque'
import { CartaoDoTour } from './cartao'

/**
 * O tour do sistema (o Heitor, 14/12: "o guia leva para pagina e apresenta com
 * highlights e cartoes"). As regras moram em `lib/tour/maquina.ts`; aqui se
 * aplica o efeito (grava pela action, navega pelo router) e se desenha.
 *
 * Abre sozinho só para quem não viu (o layout não o monta no suporte nem para
 * a cliente). `?tour=1` (o fim do setup) começa direto na primeira parada; o
 * evento `bellaris:tour` (a Ajuda) reabre de onde parou.
 *
 * Quem já concluiu ou pulou recebe as NOVIDADES (o Heitor, 23/12) no mesmo
 * cartão: `serie` diz qual das duas listas está aberta. As novidades não
 * mexem no estado do tour.
 */
export const EVENTO_DO_TOUR = 'bellaris:tour'

export function Tour({ paradas: doTour, estado, parada, novidadesDesde }: {
  paradas: ParadaDoTour[]; estado: EstadoDoTour; parada: string | null; novidadesDesde?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [tela, setTela] = useState<TelaDoTour>(FECHADO)
  const telaRef = useRef<TelaDoTour>(FECHADO)
  const novas = useMemo(() => paradasDasNovidades(doTour, novidadesDesde, estado), [doTour, novidadesDesde, estado])
  // Fixadas ao abrir: o layout redesenhado no meio não as troca.
  const [novidades, setNovidades] = useState<ParadaDoTour[] | null>(null)
  const novidadesRef = useRef<ParadaDoTour[] | null>(null)
  const paradas = novidades ?? doTour
  const trocarSerie = useCallback((n: ParadaDoTour[] | null) => { novidadesRef.current = n; setNovidades(n) }, [])
  const gravado = useRef<{ estado: EstadoDoTour; parada: string | null }>({ estado, parada })
  // O caminho para onde o tour levou: outro caminho no meio = a pessoa saiu.
  const esperado = useRef<string | null>(null)
  const iniciou = useRef(false)

  const despachar = useCallback((acao: AcaoDoTour) => {
    const r = passo(novidadesRef.current ?? doTour, telaRef.current, acao)
    telaRef.current = r.tela
    setTela(r.tela)
    if (r.efeito.gravar && !novidadesRef.current) {
      const [e, p] = r.efeito.gravar
      gravado.current = { estado: e, parada: p }
      gravarTour(e, p).then(res => { if (res.error) toast.error(res.error) }, () => {})
    }
    if (r.efeito.navegar) {
      const destino = r.efeito.navegar
      esperado.current = destino.split('?')[0]!
      if (destino !== window.location.pathname + window.location.search) router.push(destino)
    }
  }, [doTour, router])

  // A primeira entrada: pelo fim do setup (?tour=1) ou sozinho, para quem não viu.
  useEffect(() => {
    if (iniciou.current || doTour.length < 2) return
    iniciou.current = true
    const url = new URL(window.location.href)
    if (url.searchParams.get('tour') === '1') {
      url.searchParams.delete('tour')
      window.history.replaceState(null, '', url.pathname + url.search + url.hash)
      despachar({ tipo: 'comecar' })
    } else if (abreSozinho(estado, { suporte: false, cliente: false })) {
      // Só abre depois de o servidor reivindicar o "não visto": o estado que veio
      // do layout pode ser velho (o outro portal por prefetch, ou outra aba).
      reivindicarTour().then(r => { if (r.abrir && telaRef.current.modo === 'fechado') despachar({ tipo: 'abrir-sozinho' }) }, () => {})
    } else if (novas.length) {
      reivindicarNovidades().then(r => {
        if (!r.abrir || telaRef.current.modo !== 'fechado') return
        trocarSerie(novas)
        despachar({ tipo: 'abrir-sozinho' })
      }, () => {})
    }
  }, [despachar, estado, doTour.length, novas, trocarSerie])

  // A Ajuda reabre: em andamento, da parada guardada; senão, do início.
  useEffect(() => {
    const reabrir = () => {
      const { estado: e, parada: p } = gravado.current
      trocarSerie(null)
      despachar({ tipo: 'reabrir', indice: indiceParaRetomar(e, p, doTour.map(x => x.chave)) })
    }
    window.addEventListener(EVENTO_DO_TOUR, reabrir)
    return () => window.removeEventListener(EVENTO_DO_TOUR, reabrir)
  }, [despachar, doTour, trocarSerie])

  // Um clique no menu no meio do tour: ele fecha e guarda a parada.
  useEffect(() => {
    if (telaRef.current.modo === 'guiando' && esperado.current && pathname !== esperado.current) despachar({ tipo: 'saiu-da-pagina' })
  }, [pathname, despachar])

  // O teclado: Esc fecha; as setas passam (fora de campo e de diálogo).
  useEffect(() => {
    if (tela.modo === 'fechado') return
    const tecla = (ev: KeyboardEvent) => {
      const alvo = ev.target instanceof HTMLElement ? ev.target : null
      const acao = teclaDoTour(tela.modo, {
        key: ev.key,
        defaultPrevented: ev.defaultPrevented,
        editavel: !!alvo?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'),
        dialogoAberto: !!document.querySelector('dialog[open]'),
      })
      if (acao) despachar(acao)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [tela.modo, despachar])

  const atual = tela.modo === 'fechado' ? null : paradas[tela.indice] ?? null
  const naPagina = tela.modo === 'guiando' && !!atual && (atual.href === null || pathname === atual.href.split('?')[0])
  const retangulos = useRetangulosDasMarcas(naPagina ? atual!.marcas : [], `${tela.indice}:${pathname}`)

  if (!atual) return null
  return (
    <>
      {tela.modo === 'guiando' && <Destaque retangulos={retangulos} />}
      <CartaoDoTour
        parada={atual}
        modo={tela.modo === 'guiando' ? 'guiando' : 'boas-vindas'}
        // O cartão "Novidades" não conta como tela.
        posicao={novidades ? tela.indice : tela.indice + 1}
        total={novidades ? paradas.length - 1 : paradas.length}
        retangulo={retangulos[0] ?? null}
        primeira={tela.indice <= 1}
        ultima={tela.indice === paradas.length - 1}
        comecar={novidades ? 'Ver' : 'Começar'}
        onAcao={despachar}
      />
    </>
  )
}

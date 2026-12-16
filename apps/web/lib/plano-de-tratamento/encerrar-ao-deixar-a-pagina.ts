import { useEffect, useEffectEvent } from 'react'

/**
 * Deixar a PÁGINA (outro endereço, recarregar, fechar a aba) também é sair do
 * editor do plano (DE-07): o componente não desmonta, e o `aoSair` do editor não
 * roda. `pegar` devolve os planos gravados desde a última emissão e os tira da
 * espera; o servidor emite (`/api/planos/encerrar-edicao`).
 */
export function useEncerrarAoDeixarAPagina(pegar: () => string[]) {
  const aoDeixar = useEffectEvent(() => {
    const planos = pegar()
    if (!planos.length) return
    navigator.sendBeacon('/api/planos/encerrar-edicao', new Blob([JSON.stringify({ planos })], { type: 'application/json' }))
  })
  useEffect(() => {
    const ouvir = () => aoDeixar()
    window.addEventListener('pagehide', ouvir)
    return () => window.removeEventListener('pagehide', ouvir)
  }, [])
}

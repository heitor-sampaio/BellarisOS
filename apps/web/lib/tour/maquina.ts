import type { EstadoDoTour } from './estado'
import type { ParadaDoTour } from './paradas'

/**
 * O que o tour faz a cada clique, sem DOM (desenho do tour, 14/12). O
 * componente (`components/shared/tour/tour.tsx`) só aplica o efeito: grava pela
 * action `gravarTour` e navega pelo router.
 *
 * - "boas-vindas": o primeiro cartão, num canto, SEM escurecer a tela (decisão
 *   do Claude: a pessoa trabalha com ele aberto, e os specs antigos não
 *   tropeçam nele).
 * - "guiando": a tela escurece e o destaque aparece. Daqui o tour não volta às
 *   boas-vindas pelo "Anterior".
 */
export type ModoDoTour = 'fechado' | 'boas-vindas' | 'guiando'
export type TelaDoTour = { modo: ModoDoTour; indice: number }
export const FECHADO: TelaDoTour = { modo: 'fechado', indice: 0 }

export type AcaoDoTour =
  | { tipo: 'abrir-sozinho' }
  | { tipo: 'comecar' }
  | { tipo: 'proximo' }
  | { tipo: 'anterior' }
  | { tipo: 'agora-nao' }
  | { tipo: 'fechar' }
  | { tipo: 'saiu-da-pagina' }
  | { tipo: 'reabrir'; indice: number }

export type EfeitoDoTour = {
  gravar?: [Exclude<EstadoDoTour, 'nao_visto'>, string | null]
  navegar?: string
}

export function passo(
  paradas: readonly ParadaDoTour[],
  tela: TelaDoTour,
  acao: AcaoDoTour,
): { tela: TelaDoTour; efeito: EfeitoDoTour } {
  const ultima = paradas.length - 1
  const ir = (indice: number): { tela: TelaDoTour; efeito: EfeitoDoTour } => {
    const alvo = paradas[indice]!
    return {
      tela: { modo: 'guiando', indice },
      efeito: { gravar: ['em_andamento', alvo.chave], ...(alvo.href ? { navegar: alvo.href } : {}) },
    }
  }
  const nada = { tela, efeito: {} }

  switch (acao.tipo) {
    case 'abrir-sozinho':
      return { tela: { modo: 'boas-vindas', indice: 0 }, efeito: { gravar: ['em_andamento', paradas[0]!.chave] } }
    case 'reabrir':
      if (acao.indice <= 0) return { tela: { modo: 'boas-vindas', indice: 0 }, efeito: { gravar: ['em_andamento', paradas[0]!.chave] } }
      return ir(Math.min(acao.indice, ultima))
    case 'comecar':
      return ir(Math.min(1, ultima))
    case 'proximo':
      if (tela.modo !== 'guiando') return nada
      if (tela.indice >= ultima) return { tela: FECHADO, efeito: { gravar: ['concluido', null], ...(paradas[ultima]!.href ? { navegar: paradas[ultima]!.href! } : {}) } }
      return ir(tela.indice + 1)
    case 'anterior':
      if (tela.modo !== 'guiando') return nada
      return tela.indice <= 1 ? nada : ir(tela.indice - 1)
    case 'agora-nao':
      if (tela.modo === 'fechado') return nada
      return { tela: FECHADO, efeito: { gravar: ['pulado', null] } }
    case 'fechar':
      if (tela.modo === 'fechado') return nada
      if (tela.modo === 'boas-vindas') return { tela: FECHADO, efeito: { gravar: ['pulado', null] } }
      return { tela: FECHADO, efeito: { gravar: ['em_andamento', paradas[tela.indice]!.chave] } }
    case 'saiu-da-pagina':
      if (tela.modo !== 'guiando') return nada
      return { tela: FECHADO, efeito: { gravar: ['em_andamento', paradas[tela.indice]!.chave] } }
  }
}

/**
 * A tecla vira ação do tour só quando não é da tela: num campo editável, com
 * um diálogo aberto ou com a tecla já usada pela página, o tour não reage
 * (a seta digitada num campo trocava de tela; o Esc de um diálogo pulava o tour).
 */
export function teclaDoTour(
  modo: ModoDoTour,
  ev: { key: string; defaultPrevented: boolean; editavel: boolean; dialogoAberto: boolean },
): AcaoDoTour | null {
  if (modo === 'fechado' || ev.defaultPrevented || ev.editavel || ev.dialogoAberto) return null
  if (ev.key === 'Escape') return { tipo: 'fechar' }
  if (modo === 'guiando' && ev.key === 'ArrowRight') return { tipo: 'proximo' }
  if (modo === 'guiando' && ev.key === 'ArrowLeft') return { tipo: 'anterior' }
  return null
}

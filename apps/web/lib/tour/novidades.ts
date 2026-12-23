import type { EstadoDoTour } from './estado'
import type { ParadaDoTour } from './paradas'

/**
 * As novidades do sistema, para quem já concluiu ou pulou o tour (o Heitor,
 * 23/12: "seria bom"). Uma por entrega que muda o que a pessoa faz; correção
 * pequena não entra (decisão do Claude, aprovada no desenho). `paradas` são
 * chaves de `PARADAS`: o "Ver" abre o tour só nelas. Em ordem de data, uma por
 * dia (`tests/novidades-do-tour.test.ts` trava).
 */
export const NOVIDADES: readonly { data: string; texto: string; paradas: readonly string[] }[] = [
  { data: '2026-12-23', texto: 'Campanhas por WhatsApp e públicos', paradas: ['notificacoes', 'publicos', 'templates'] },
]

export const ultimaNovidade = (): string => NOVIDADES[NOVIDADES.length - 1]!.data

/**
 * O cartão "Novidades" e as telas que mudaram, só as que estão no menu da
 * pessoa. Vazio quando não há o que mostrar. `desde` ausente = a leitura do
 * estado falhou: não mostra.
 */
export function paradasDasNovidades(
  paradas: readonly ParadaDoTour[],
  desde: string | undefined,
  estado: EstadoDoTour,
): ParadaDoTour[] {
  if (!desde || (estado !== 'concluido' && estado !== 'pulado')) return []
  const noMenu = new Set(paradas.map(p => p.chave))
  const novas = NOVIDADES.filter(n => n.data > desde && n.paradas.some(c => noMenu.has(c)))
  if (!novas.length) return []
  const chaves = new Set(novas.flatMap(n => n.paradas))
  return [
    { chave: 'novidades', titulo: 'Novidades', texto: novas.map(n => n.texto).join('. '), caminho: null, href: null, marcas: [], imagem: '' },
    ...paradas.filter(p => chaves.has(p.chave)),
  ]
}

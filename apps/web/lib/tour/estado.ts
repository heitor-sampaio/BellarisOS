/**
 * O estado do tour do sistema, por pessoa (o Heitor, 14/12; desenho em
 * docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md).
 *
 * Abre sozinho só para quem está em "não visto": abriu, passa a "em
 * andamento", e daí não abre sozinho nunca mais, por nenhum caminho. A Ajuda
 * reabre: "em andamento" retoma da parada guardada; concluído e pulado
 * recomeçam. Puro: o navegador também usa (a leitura do banco é `ler-estado`).
 */
export const ESTADOS_DO_TOUR = ['nao_visto', 'em_andamento', 'concluido', 'pulado'] as const
export type EstadoDoTour = (typeof ESTADOS_DO_TOUR)[number]

export function abreSozinho(estado: EstadoDoTour, o: { suporte: boolean; cliente: boolean }): boolean {
  return estado === 'nao_visto' && !o.suporte && !o.cliente
}

export function indiceParaRetomar(estado: EstadoDoTour, parada: string | null, chaves: readonly string[]): number {
  if (estado !== 'em_andamento' || !parada) return 0
  return Math.max(0, chaves.indexOf(parada))
}

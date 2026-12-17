import { listaDeTitulos } from '@/lib/documentos/aceite'

/**
 * O rótulo curto junto do botão desligado (o Heitor, 17/12, fora da lista da
 * Conferência 2: "Corrigir"; princípio 7): "Falta: como devolver e o motivo."
 * Nada a dizer quando não falta nada.
 */
export function textoDoQueFalta(itens: readonly string[]): string | null {
  return itens.length ? `Falta: ${listaDeTitulos(itens)}.` : null
}

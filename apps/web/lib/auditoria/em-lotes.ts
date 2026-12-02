import 'server-only'
import { ler, type FalhaDoSupabase } from '@/lib/db'

/**
 * Quantos valores vão num `.in(…)` da leitura da Auditoria. A lista vai na URL
 * do PostgREST: com cerca de 1.000 ids (os nomes de uma página do CSV numa
 * rede de 1.000 fichas) ela passava do limite, o `ler` lançava e o "Baixar
 * CSV" respondia 500 (D1 da 62ª simulação; AD-02, AD-29).
 */
export const LOTE_DE_IDS = 150

/**
 * Lê os registros de uma lista de valores (ids, instantes) em lotes de
 * `LOTE_DE_IDS`, um lote por vez, e junta o que cada lote trouxe. `montar`
 * recebe o lote e devolve a consulta com o `.in(coluna, lote)` — e com o
 * filtro da rede, como toda consulta. Lista vazia não consulta nada.
 */
export async function lerEmLotes<T>(
  valores: readonly string[],
  montar: (lote: string[]) => PromiseLike<{ data: T[] | null; error: FalhaDoSupabase | null }>,
  oQue: string,
): Promise<T[]> {
  const unicos = [...new Set(valores)]
  const lidos: T[] = []
  for (let i = 0; i < unicos.length; i += LOTE_DE_IDS) {
    lidos.push(...((await ler(montar(unicos.slice(i, i + LOTE_DE_IDS)), oQue)) ?? []))
  }
  return lidos
}

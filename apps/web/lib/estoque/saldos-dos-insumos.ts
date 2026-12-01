import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'

/**
 * O saldo de cada produto na unidade, na unidade da DOSE (D4 da 54ª simulação):
 * o cartão Insumos do atendimento em aberto diz "falta N no estoque" quando nem
 * os lotes nem o saldo sem lote cobrem a dose (AT-15) — antes de concluir, não
 * só no aviso depois.
 *
 * No rendimento (`current_rendimento`) quando o produto conta em consumo; senão,
 * nas embalagens vezes o fator do cartão (1 sem unidade de consumo).
 */
type Num = number | string

export function saldoEmConsumo(l: { current_stock: Num; current_rendimento: Num | null }, fator: number): number {
  if (l.current_rendimento != null) return Number(l.current_rendimento)
  return Number(l.current_stock) * (fator > 0 ? fator : 1)
}

/** Os saldos da unidade por produto. O produto sem linha não está aqui (vale zero). */
export async function saldosDosInsumos(branchId: string, fatores: Record<string, number>): Promise<Record<string, number>> {
  const admin = createAdminClient()
  type Linha = { product_id: string; current_stock: Num; current_rendimento: Num | null }
  const linhas = await lerTodas<Linha>((de, ate) => admin.from('branch_product_stock')
    .select('product_id, current_stock, current_rendimento')
    .eq('branch_id', branchId)
    .order('product_id')
    .range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: { message: string } | null }>,
  'carregar o saldo dos insumos')
  return Object.fromEntries(linhas.map(l => [l.product_id, saldoEmConsumo(l, fatores[l.product_id] ?? 1)]))
}

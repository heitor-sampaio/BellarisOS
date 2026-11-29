import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import { ehRecebimentoNoCartao, parcelaJaPaga, type RecebimentoParaABandeira } from './bandeira-depois'

/**
 * R49 (o Heitor, 28/11: "Informa depois, nas Movimentações (a proposta)"): dos
 * lançamentos da lista, os recebimentos no cartão em que a bandeira ainda se
 * informa — nenhuma parcela da operadora paga (a régua de `recusaDaBandeiraDepois`,
 * a mesma do gatilho). A tela desenha o campo só neles; a action confere de
 * novo. Servidor só (o cliente de serviço), com o filtro da rede.
 */
export async function bandeirasQueAindaMudam(
  tenantId: string, lancamentos: readonly (RecebimentoParaABandeira & { id: string })[], agora = new Date(),
): Promise<Set<string>> {
  const doCartao = [...new Set(lancamentos.filter(ehRecebimentoNoCartao).map(l => l.id))]
  const mudam = new Set(doCartao)
  if (!doCartao.length) return mudam
  const admin = createAdminClient()
  // Em lotes (o `in` vai na URL), cada um lido em páginas: uma venda pode ter muitas parcelas.
  for (let i = 0; i < doCartao.length; i += 100) {
    const lote = doCartao.slice(i, i + 100)
    const parcelas = await lerTodas<{ transaction_id: string; recebida_em: string | null; cancelada_em: string | null; estornada_em: string | null; vencimento: string | null }>(
      (de, ate) => admin.from('recebiveis_do_cartao')
        .select('transaction_id, recebida_em, cancelada_em, estornada_em, vencimento')
        .eq('tenant_id', tenantId).in('transaction_id', lote)
        .order('id').range(de, ate),
      'ler as parcelas da operadora dos recebimentos')
    for (const p of parcelas) if (parcelaJaPaga(p, agora)) mudam.delete(p.transaction_id)
  }
  return mudam
}

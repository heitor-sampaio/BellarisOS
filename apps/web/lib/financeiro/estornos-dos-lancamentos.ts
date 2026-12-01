import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import type { EstornoDoLancamento } from '@/lib/financeiro/notas-do-lancamento'

/**
 * Os estornos ligados a cada pagamento estornado em parte (`estorno_de`), com
 * o dia de cada um no fuso da unidade — para a linha das Movimentações dizer
 * "R$ 30,00 estornados em 30/11" (R69, o Heitor, 30/11: "O valor de antes, com
 * o estorno ligado (a proposta)"). Só os pagamentos que o banco diz estornados
 * em parte (`valor_antes_do_estorno` maior que o que ficou), da rede da sessão.
 */
export async function estornosDosLancamentos(
  tenantId: string,
  lancamentos: readonly { id?: unknown; amount?: unknown; valor_antes_do_estorno?: unknown; notes?: unknown }[],
  fuso: string,
): Promise<Record<string, EstornoDoLancamento[]>> {
  const ids = [...new Set(lancamentos
    .filter(t => t.valor_antes_do_estorno != null && Number(t.valor_antes_do_estorno) > Number(t.amount) && t.notes !== 'Estornada')
    .map(t => t.id as string))]
  if (!ids.length) return {}
  const admin = createAdminClient()
  const resultado: Record<string, EstornoDoLancamento[]> = {}
  // Em lotes: o `in` vai na URL.
  for (let i = 0; i < ids.length; i += 200) {
    const estornos = await ler(admin.from('financial_transactions')
      .select('estorno_de, amount, paid_at, created_at, branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenantId).in('estorno_de', ids.slice(i, i + 200))
      .eq('category', 'Estorno').eq('is_paid', true), 'ler os estornos dos pagamentos') as
      { estorno_de: string; amount: number | string; paid_at: string | null; created_at: string }[] | null
    for (const e of estornos ?? []) {
      const quando = e.paid_at ?? e.created_at
      ;(resultado[e.estorno_de] ??= []).push({ valor: Number(e.amount), dia: formatarNoFuso(quando, 'dd/MM', fuso), quando })
    }
  }
  return resultado
}

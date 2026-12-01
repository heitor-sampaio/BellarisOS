import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import type { LancamentoDoPagamento } from '@/lib/financeiro/pagamento-do-atendimento'

/**
 * Os pagamentos dos produtos vendidos na COMANDA do atendimento (A7 da 55ª;
 * PV-15, MQ-15): com eles, o "Pagamento confirmado" da tela do atendimento e o
 * "Recebido" da janela do agendamento dizem as formas da comanda inteira
 * (`formasDaComandaDoAtendimento`). Os produtos da comanda são UMA venda, e os
 * lançamentos se leem pela venda, uma vez cada (D2 da 55ª). Só os de receita,
 * sem os contra-lançamentos de estorno; o filtro do pago e do estornado é de
 * `formasDoPagamentoDoAtendimento`.
 */
export async function pagamentosDosProdutosDaComanda(
  tenantId: string, branchId: string, appointmentId: string,
): Promise<LancamentoDoPagamento[]> {
  const admin = createAdminClient()
  const itens = ((await ler(admin.from('comanda_itens').select('product_sale_id, comandas!inner(appointment_id, tenant_id)')
    .eq('comandas.appointment_id', appointmentId).eq('comandas.tenant_id', tenantId)
    .not('product_sale_id', 'is', null), 'buscar os produtos da comanda do atendimento')) ?? []) as { product_sale_id: string | null }[]
  const vendas = [...new Set(itens.map(i => i.product_sale_id).filter((v): v is string => !!v))]
  if (!vendas.length) return []
  return ((await ler(admin.from('financial_transactions')
    .select('id, payment_method, amount, cartao_vezes, cartao_bandeira, maquininha_id, is_paid, notes')
    .in('product_sale_id', vendas).eq('branch_id', branchId).eq('type', 'INCOME').is('estorno_de', null),
    'carregar o pagamento dos produtos da comanda')) ?? []) as LancamentoDoPagamento[]
}

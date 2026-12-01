'use server'

import { getTenantContext, assertPermission, alcancaUnidade, podeReceber } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { revalidatePath, revalidateTag } from 'next/cache'
import { conferirCredito } from '@/lib/creditos/credito'
import { getAtendimentosAReceber } from '@/lib/metrics/a-receber'
import { formasDoPagamentoDoAtendimento, formasDaComandaDoAtendimento, pagamentoConfirmadoEmTexto, type LancamentoDoPagamento } from '@/lib/financeiro/pagamento-do-atendimento'
import { pagamentosDosProdutosDaComanda } from '@/lib/financeiro/produtos-da-comanda'
import { nomesDasMaquininhas } from '@/lib/financeiro/vezes-da-rede'

/**
 * Como está a cobrança de um atendimento CONCLUÍDO, para a janela da agenda
 * (D5 e D9 da simulação de 2026-10-27). A janela só sabia dizer "Este
 * agendamento já foi encerrado.", e o recebimento ficava sem porta.
 *
 * - `A_RECEBER`: concluído, com preço, avulso e sem pagamento — a conta de
 *   `atendimentos_a_receber`, a mesma da ficha e do PDV;
 * - `SEM_COBRANCA`: R$ 0 (a avaliação) — nada a receber;
 * - `RESOLVIDO`: pago, ou pago em outro lugar (plano, pacote, pré-pago).
 *
 * `podeReceber` é quem recebe (o PDV em Gerenciar, PV-04), o de
 * `confirmPayment`. O A_RECEBER traz a comanda do atendimento: o recebimento
 * é no PDV (PDV7/CX3, a revisão do Heitor de 2026-11-13), e a janela leva a ela.
 */
export async function situacaoDaCobranca(appointmentId: string): Promise<{
  situacao: 'A_RECEBER' | 'SEM_COBRANCA' | 'RESOLVIDO'
  podeReceber: boolean
  /** A comanda aberta no PDV (só no A_RECEBER). */
  comanda?: { id: string | null; unidadeId: string } | null
  /**
   * A23 da 39ª (princípio 3): o recebido do atendimento, com as formas — "Pix · R$ 100,00 +
   * Débito · R$ 62,00" (`pagamentoConfirmadoEmTexto`, o mesmo da tela do atendimento). Só no
   * RESOLVIDO pago no próprio atendimento; o pago em outro lugar (plano, pacote, pré-pago) não traz.
   */
  recebido?: string
} | null> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'agenda', 'VIEW')
  const appt = await ler(createAdminClient().from('appointments')
    .select('status, price, branch_id, treatment_plan_id, branches!inner(tenant_id)')
    .eq('id', appointmentId).maybeSingle(), 'buscar o agendamento')
  const rede = (appt?.branches as unknown as { tenant_id: string } | null)?.tenant_id
  if (!appt || rede !== ctx.tenantId || !alcancaUnidade(ctx, appt.branch_id as string)) return null
  if (appt.status !== 'COMPLETED') return null

  const recebe = podeReceber(ctx)
  if (!appt.treatment_plan_id && !(Number(appt.price) > 0)) return { situacao: 'SEM_COBRANCA', podeReceber: recebe }
  const { itens } = await getAtendimentosAReceber({ tenantId: ctx.tenantId!, agendamentoId: appointmentId })
  const item = itens[0]
  if (!item) {
    const lancamentos = await ler(createAdminClient().from('financial_transactions')
      .select('id, payment_method, amount, cartao_vezes, cartao_bandeira, maquininha_id, is_paid, notes')
      .eq('appointment_id', appointmentId).eq('branch_id', appt.branch_id as string).eq('type', 'INCOME').eq('is_paid', true),
      'buscar o pagamento do atendimento') as LancamentoDoPagamento[] | null
    const vivos = (lancamentos ?? []).filter(l => l.notes !== 'Estornada')
    // A7 da 55ª (PV-15, MQ-15): pago, o recebido é o da COMANDA — o atendimento e
    // os produtos vendidos nela, a mesma forma somada (como a tela do atendimento).
    const dosProdutos = vivos.length ? await pagamentosDosProdutosDaComanda(ctx.tenantId!, appt.branch_id as string, appointmentId) : []
    const formas = vivos.length
      ? formasDaComandaDoAtendimento(formasDoPagamentoDoAtendimento([...vivos, ...dosProdutos], await nomesDasMaquininhas(ctx.tenantId!)))
      : []
    return { situacao: 'RESOLVIDO', podeReceber: recebe, ...(formas.length ? { recebido: pagamentoConfirmadoEmTexto(formas) } : {}) }
  }
  return { situacao: 'A_RECEBER', podeReceber: recebe, comanda: { id: item.comandaId, unidadeId: item.branchId } }
}

/**
 * "Abater do pacote" (D9 da simulação de 2026-10-28): o avulso CONCLUÍDO e a
 * receber vira uma sessão do pacote da cliente — a Bianca fez a drenagem
 * avulsa e comprou o pacote na saída; o "Receber" cobrava R$ 150 de novo.
 *
 * Quem recebe (`podeReceber`, o mesmo de `confirmPayment` e do PDV), no atendimento da rede
 * e de unidade ao alcance. A sessão é conferida como crédito (`conferirCredito`:
 * desta cliente, livre, na validade, o mesmo procedimento) e a função do banco
 * faz tudo numa transação, conferindo de novo sob trava.
 */
export async function abaterDoPacote(appointmentId: string, sessaoId: string): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  if (!podeReceber(ctx)) return { error: 'Seu cargo não recebe pagamentos.' }
  try {
    const admin = createAdminClient()
    const appt = await ler(admin.from('appointments')
      .select('id, client_id, procedure_id, branch_id, branches!inner(tenant_id, slug)')
      .eq('id', appointmentId).maybeSingle(), 'buscar o agendamento')
    const unidade = appt?.branches as unknown as { tenant_id: string; slug: string } | null
    if (!appt || unidade?.tenant_id !== ctx.tenantId || !alcancaUnidade(ctx, appt.branch_id as string)) {
      return { error: 'Agendamento não encontrado.' }
    }
    const credito = await conferirCredito(admin, ctx.tenantId!, appt.client_id as string, { tipo: 'PACOTE', id: sessaoId })
    if ('error' in credito) return { error: credito.error.replace('Crédito não encontrado', 'Sessão de pacote não encontrada') }
    if (credito.procedureId !== appt.procedure_id) return { error: 'A sessão do pacote é de outro procedimento.' }

    await gravar(admin.rpc('atendimento_abater_do_pacote', {
      p_agendamento: appointmentId, p_sessao: sessaoId, p_tenant: ctx.tenantId!,
      p_ator: ctx.internalUserId, p_ator_nome: ctx.userName || null,
    }), 'abater o atendimento do pacote')

    revalidatePath(`/${unidade.slug}/agenda`)
    revalidatePath(`/${unidade.slug}/agenda/${appointmentId}`)
    revalidatePath(`/${unidade.slug}/pdv`)
    revalidatePath('/admin/pdv')
    revalidateTag(`appointments:${ctx.tenantId!}`, { expire: 0 })
    return {}
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

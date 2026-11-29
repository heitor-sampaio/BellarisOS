import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import type { ConcluidosSemPagamento } from '@/lib/pdv/quem-deve'

/**
 * Os atendimentos CONCLUÍDOS a receber (D5 da simulação de 2026-10-27).
 *
 * A conta é uma só, no banco (`atendimentos_a_receber`): concluído, com
 * preço, avulso — sem plano, sem sessão de pacote, sem unidade pré-paga, que
 * já foram pagos na venda — e sem recebimento lançado. O de R$ 0 (a
 * avaliação) não entra: não tem o que receber (D9). É o mesmo conjunto que
 * `confirmar_pagamento_do_atendimento` aceita.
 *
 * Quem usa: a janela da agenda, a ficha da cliente (o resumo das comandas
 * abertas dela, CX3) e a "Nova venda" do PDV.
 */
export interface AtendimentoAReceber {
  appointmentId:    string
  branchId:         string
  branchSlug:       string
  clientId:         string | null
  clientName:       string | null
  procedureId:      string | null
  procedureName:    string | null
  professionalName: string | null
  price:            number
  scheduledAt:      string
  completedAt:      string | null
  /**
   * A comanda aberta do atendimento no PDV (CX3, a revisão do Heitor de
   * 2026-11-13: "Os 'Concluídos a receber' viram as comandas abertas do
   * PDV"). É para onde todo "Receber" leva (`rotaDaComanda`). Nula só no
   * atendimento de antes do PDV.
   */
  comandaId:        string | null
}

export interface ListaAReceber {
  itens: AtendimentoAReceber[]
  /** Da lista inteira, contado no banco — a tela não soma. */
  total: { n: number; valor: number }
}

/**
 * Os atendimentos a receber que o "A receber" da ficha CONTA
 * (`metrics_financeiro_do_cliente`): os de `atendimentos_a_receber` sem um
 * lançamento vivo em aberto do atendimento (receita, não paga, sem nota, que
 * não é estorno) — esse já está nas linhas da lista e carrega o valor. A mesma
 * régua do banco, aplicada às linhas que a ficha já leu (A15 da 44ª: o total
 * contava o atendimento, e a lista não tinha a linha dele).
 */
export function atendimentosNoEmAbertoDaCliente<T extends Pick<AtendimentoAReceber, 'appointmentId'>>(
  itens: readonly T[],
  lancamentos: readonly { appointment_id: string | null; type: string; is_paid: boolean; notes: string | null; estorno_de?: string | null }[],
): T[] {
  const comLancamentoEmAberto = new Set(lancamentos
    .filter(l => l.appointment_id && l.type === 'INCOME' && !l.is_paid && l.notes == null && l.estorno_de == null)
    .map(l => l.appointment_id!))
  return itens.filter(a => !comLancamentoEmAberto.has(a.appointmentId))
}

type Linha = {
  appointment_id: string; branch_id: string; branch_slug: string; client_id: string | null; client_name: string | null
  procedure_id: string | null; procedure_name: string | null; professional_name: string | null
  price: number | string; scheduled_at: string; completed_at: string | null
  total_n: number | string; total_valor: number | string | null
}

export async function getAtendimentosAReceber(args: {
  tenantId:        string
  unidadeId?:      string | null
  clienteId?:      string | null
  agendamentoId?:  string | null
  /** Só os atendimentos deste profissional (nulo: de todos). */
  profissionalId?: string | null
}): Promise<ListaAReceber> {
  const linhas = await lerTodas<Linha>((de, ate) => createAdminClient()
    .rpc('atendimentos_a_receber', {
      p_tenant:       args.tenantId,
      p_unidade:      args.unidadeId ?? null,
      p_cliente:      args.clienteId ?? null,
      p_agendamento:  args.agendamentoId ?? null,
      p_profissional: args.profissionalId ?? null,
    })
    .order('completed_at').order('appointment_id')
    .range(de, ate), 'listar os atendimentos a receber')
  const comandas = await comandasDosAtendimentos(linhas.map(l => l.appointment_id))
  return {
    itens: linhas.map(l => ({
      appointmentId:    l.appointment_id,
      branchId:         l.branch_id,
      branchSlug:       l.branch_slug,
      clientId:         l.client_id,
      clientName:       l.client_name,
      procedureId:      l.procedure_id,
      procedureName:    l.procedure_name,
      professionalName: l.professional_name,
      price:            Number(l.price),
      scheduledAt:      l.scheduled_at,
      completedAt:      l.completed_at,
      comandaId:        comandas.get(l.appointment_id) ?? null,
    })),
    total: { n: Number(linhas[0]?.total_n ?? 0), valor: Number(linhas[0]?.total_valor ?? 0) },
  }
}

/**
 * A comanda aberta (não cancelada) de cada atendimento. A lista de ids vai no
 * `.in()`, que viaja na URL: no máximo 150 de cada vez.
 */
async function comandasDosAtendimentos(ids: string[]): Promise<Map<string, string>> {
  const saida = new Map<string, string>()
  const admin = createAdminClient()
  for (let i = 0; i < ids.length; i += 150) {
    const lote = ids.slice(i, i + 150)
    const { data, error } = await admin.from('comandas').select('id, appointment_id')
      .in('appointment_id', lote).is('cancelada_em', null)
    if (error) throw new Error(`[metrics] ler as comandas dos atendimentos a receber: ${error.message}`)
    for (const c of (data ?? []) as { id: string; appointment_id: string }[]) saida.set(c.appointment_id, c.id)
  }
  return saida
}

/**
 * Só o TOTAL dos concluídos a receber ("Reforça", item 4 da 5ª simulação,
 * 2026-11-02): o mesmo conjunto de `atendimentos_a_receber`, contado no banco,
 * sem trazer a lista — o Financeiro (rede e unidade) mostra "Atendimentos
 * concluídos sem pagamento" separado dos lançamentos em aberto. Sem
 * `unidadeId`, a rede inteira (inclusive a unidade desativada). Com `tags`
 * (os Relatórios, TF-05; D3 da 45ª), só as clientes com TODAS as tags marcadas
 * — a régua dos Relatórios; sem tag, a chamada é a de antes.
 */
export async function getTotalDosAtendimentosAReceber(args: {
  tenantId: string; unidadeId?: string | null; profissionalId?: string | null; tags?: string[]
}): Promise<ConcluidosSemPagamento> {
  const admin = createAdminClient()
  const { data, error } = await (args.tags?.length
    // A mesma conta, recortada pela tag no banco (`atendimentos_a_receber_com_as_tags`).
    ? admin.rpc('atendimentos_a_receber_com_as_tags', {
        p_tenant: args.tenantId, p_unidade: args.unidadeId ?? null, p_profissional: args.profissionalId ?? null, p_tags: args.tags,
      })
    : admin.rpc('atendimentos_a_receber', {
        p_tenant: args.tenantId, p_unidade: args.unidadeId ?? null, p_cliente: null,
        p_agendamento: null, p_profissional: args.profissionalId ?? null,
      }))
    .order('completed_at').order('appointment_id')
    .range(0, 0)
  if (error) throw new Error(`[metrics] somar os atendimentos a receber: ${error.message}`)
  const l = ((data ?? []) as Linha[])[0]
  const n = Number(l?.total_n ?? 0)
  // A10 da 45ª (princípio 7): com UM atendimento, quem deve e a comanda dele —
  // a linha "Concluídos sem pagamento" diz o nome e leva à comanda.
  const unico = n === 1 && l?.appointment_id
    ? { cliente: l.client_name ?? null, comandaId: (await comandasDosAtendimentos([l.appointment_id])).get(l.appointment_id) ?? null, branchId: l.branch_id }
    : null
  return { n, valor: Number(l?.total_valor ?? 0), unico }
}

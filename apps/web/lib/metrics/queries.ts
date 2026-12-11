import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import { conversaoDasOportunidades, ticketMedio, type EstoqueNoResultado } from './resultado'
import type { FatiaDoResultado } from './evolucao'
import { paramDeTags } from './tags-do-relatorio'
import { fusoDoRecorte } from '@/lib/unidades/fuso-da-unidade'

/**
 * Acesso às funções de agregação do Postgres (migration 20260909000001).
 *
 * Toda soma/contagem de indicador passa por aqui. Antes cada tela fazia um
 * `select` sem limite e somava em JavaScript — o PostgREST corta em 1000
 * linhas, então os números encolhiam em silêncio conforme a base crescia.
 *
 * `branchIds = null` significa "toda a rede do tenant".
 */

export type MetricsCore = {
  revenueCash:           number
  revenuePending:        number
  expensesCash:          number
  serviceRevenue:        number
  appointmentsCompleted: number
  appointmentsTotal:     number
  appointmentsCancelled: number
  appointmentsNoShow:    number
  scheduledMinutes:      number
  /** Só na REDE (o Heitor, 18/11: "o cliente é da rede"): nulo no recorte de uma unidade da rede de duas ou mais. */
  newClients:            number | null
  commissionsOpen:       number
  commissionsPaid:       number
  /** Concluídos COBRADOS (preço > 0): o denominador do ticket médio (2026-10-27). */
  appointmentsCharged:   number
}

export const EMPTY_CORE: MetricsCore = {
  revenueCash: 0, revenuePending: 0, expensesCash: 0, serviceRevenue: 0,
  appointmentsCompleted: 0, appointmentsTotal: 0, appointmentsCancelled: 0,
  appointmentsNoShow: 0, scheduledMinutes: 0, newClients: 0,
  commissionsOpen: 0, commissionsPaid: 0, appointmentsCharged: 0,
}

export type BranchMetrics = {
  branchId:              string
  branchName:            string
  branchSlug:            string
  isActive:              boolean
  revenueCash:           number
  revenuePending:        number
  expensesCash:          number
  serviceRevenue:        number
  appointmentsCompleted: number
  appointmentsTotal:     number
  appointmentsCancelled: number
  appointmentsNoShow:    number
  scheduledMinutes:      number
  /** Nulo: "Novos clientes" por unidade não existe (só na rede de uma unidade, em que a unidade é a rede). */
  newClients:            number | null
  commissionsOpen:       number
  commissionsPaid:       number
  transactionsCount:     number
  appointmentsCharged:   number
}

/**
 * Um ponto da série do banco. `fuso`: o fuso em que o banco montou a fatia
 * (`fuso_do_recorte` das unidades pedidas): a fatia se lê nele (D1 da 54ª).
 */
export type SeriesPoint       = { bucket: string; revenue: number; expenses: number; fuso?: string }
export type ProcedureMetrics  = { procedureId: string; name: string; appointments: number; revenue: number; repeatVisits: number; avgRating: number | null; ratingCount: number }
export type ProfessionalMetrics = { professionalId: string; name: string; appointments: number; revenue: number; commission: number; avgRating: number | null; ratingCount: number }
export type ClientMetrics     = { clientId: string; name: string; totalSpent: number; appointments: number }
export type FunnelStage       = { stageId: string; name: string; position: number; outcome: 'OPEN' | 'WON' | 'LOST'; leads: number; converted: number }

const n = (v: unknown): number => (v == null ? 0 : Number(v))
const nullableN = (v: unknown): number | null => (v == null ? null : Number(v))

type Args = {
  tenantId: string
  branchIds?: string[] | null
  from: Date
  to: Date
  /** Escopa tudo a um profissional (dashboard do profissional que atende). */
  professionalId?: string | null
  /**
   * O filtro de Tags dos Relatórios (só as abas de pessoas, `tagsDaAba`): a
   * cliente da linha tem TODAS (E, sem distinguir a caixa). Vai só às funções
   * que o aceitam (`paramDeTags`) — não entra em `baseArgs`.
   */
  tags?: string[] | null
}

function baseArgs({ tenantId, branchIds, from, to }: Args) {
  return {
    p_tenant:     tenantId,
    p_branch_ids: branchIds ?? null,
    p_from:       from.toISOString(),
    p_to:         to.toISOString(),
  }
}

/**
 * O erro do PostgREST era descartado em todas as telas, então drift de schema
 * virava "R$ 0,00" silencioso em vez de falha visível. Aqui ele é registrado.
 */
/**
 * Falha de indicador PARA a tela — não vira zero.
 *
 * Isto registrava e seguia: o wrapper devolvia `EMPTY_CORE` ou lista vazia, e
 * um RPC quebrado aparecia como "R$ 0,00" com cara de dado (§13.1). O nome
 * ficou porque é chamado em todo wrapper; o comportamento é o de `ler`.
 */
function logRpcError(fn: string, error: { message: string } | null): void {
  if (error) {
    console.error(`[metrics] ${fn} falhou: ${error.message}`)
    throw new Error(`Não consegui calcular os indicadores (${fn}): ${error.message}`)
  }
}

export async function getCore(args: Args): Promise<MetricsCore> {
  const { data, error } = await createAdminClient().rpc('metrics_core', {
    ...baseArgs(args), p_professional_id: args.professionalId ?? null,
    ...paramDeTags(args.tags),
  })
  logRpcError('metrics_core', error)
  const row = (data as Record<string, unknown>[] | null)?.[0]
  if (!row) return { ...EMPTY_CORE }
  return {
    revenueCash:           n(row.revenue_cash),
    revenuePending:        n(row.revenue_pending),
    expensesCash:          n(row.expenses_cash),
    serviceRevenue:        n(row.service_revenue),
    appointmentsCompleted: n(row.appointments_completed),
    appointmentsTotal:     n(row.appointments_total),
    appointmentsCancelled: n(row.appointments_cancelled),
    appointmentsNoShow:    n(row.appointments_no_show),
    scheduledMinutes:      n(row.scheduled_minutes),
    newClients:            row.new_clients == null ? null : n(row.new_clients),
    commissionsOpen:       n(row.commissions_open),
    commissionsPaid:       n(row.commissions_paid),
    appointmentsCharged:   n(row.appointments_charged),
  }
}

export async function getByBranch(
  { tenantId, from, to }: Omit<Args, 'branchIds'>,
): Promise<BranchMetrics[]> {
  const { data, error } = await createAdminClient().rpc('metrics_by_branch', {
    p_tenant: tenantId, p_from: from.toISOString(), p_to: to.toISOString(),
  })
  logRpcError('metrics_by_branch', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    branchId:              String(r.branch_id),
    branchName:            String(r.branch_name),
    branchSlug:            String(r.branch_slug),
    isActive:              Boolean(r.is_active),
    revenueCash:           n(r.revenue_cash),
    revenuePending:        n(r.revenue_pending),
    expensesCash:          n(r.expenses_cash),
    serviceRevenue:        n(r.service_revenue),
    appointmentsCompleted: n(r.appointments_completed),
    appointmentsTotal:     n(r.appointments_total),
    appointmentsCancelled: n(r.appointments_cancelled),
    appointmentsNoShow:    n(r.appointments_no_show),
    scheduledMinutes:      n(r.scheduled_minutes),
    newClients:            r.new_clients == null ? null : n(r.new_clients),
    commissionsOpen:       n(r.commissions_open),
    commissionsPaid:       n(r.commissions_paid),
    transactionsCount:     n(r.transactions_count),
    appointmentsCharged:   n(r.appointments_charged),
  }))
}

export async function getSeries(
  args: Args & { granularity?: 'hour' | 'day' | 'week' | 'month' },
): Promise<SeriesPoint[]> {
  const [{ data, error }, fuso] = await Promise.all([
    createAdminClient().rpc('metrics_series', {
      ...baseArgs(args), p_granularity: args.granularity ?? 'day',
      p_professional_id: args.professionalId ?? null,
      // A Visão geral e o Financeiro dos Relatórios com o filtro de Tags (Q05, revisão de 24/11).
      ...paramDeTags(args.tags),
    }),
    // D1 da 54ª: o fuso em que o banco monta a fatia (`fuso_do_recorte` das
    // unidades pedidas), para a tela ler a fatia nele, não no do portal.
    fusoDoRecorte(args.tenantId, args.branchIds),
  ])
  logRpcError('metrics_series', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    bucket:   String(r.bucket),
    revenue:  n(r.revenue),
    expenses: n(r.expenses),
    fuso,
  }))
}

export async function getTopProcedures(args: Args & { limit?: number }): Promise<ProcedureMetrics[]> {
  const { data, error } = await createAdminClient().rpc('metrics_top_procedures', {
    ...baseArgs(args), p_limit: args.limit ?? 5,
    p_professional_id: args.professionalId ?? null,
  })
  logRpcError('metrics_top_procedures', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    procedureId:  String(r.procedure_id),
    name:         String(r.procedure_name),
    appointments: n(r.appointments),
    revenue:      n(r.revenue),
    repeatVisits: n(r.repeat_visits),
    avgRating:    nullableN(r.avg_rating),
    ratingCount:  n(r.rating_count),
  }))
}

export async function getTopProfessionals(args: Args & { limit?: number }): Promise<ProfessionalMetrics[]> {
  const { data, error } = await createAdminClient().rpc('metrics_top_professionals', {
    ...baseArgs(args), p_limit: args.limit ?? 5,
    p_professional_id: args.professionalId ?? null,
  })
  logRpcError('metrics_top_professionals', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    professionalId: String(r.professional_id),
    name:           String(r.professional_name),
    appointments:   n(r.appointments),
    revenue:        n(r.revenue),
    commission:     n(r.commission),
    avgRating:      nullableN(r.avg_rating),
    ratingCount:    n(r.rating_count),
  }))
}

export async function getTopClients(args: Args & { limit?: number }): Promise<ClientMetrics[]> {
  const { data, error } = await createAdminClient().rpc('metrics_top_clients', {
    ...baseArgs(args), p_limit: args.limit ?? 10,
    p_professional_id: args.professionalId ?? null,
  })
  logRpcError('metrics_top_clients', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    clientId:     String(r.client_id),
    name:         String(r.client_name),
    totalSpent:   n(r.total_spent),
    appointments: n(r.appointments),
  }))
}

/**
 * D16 da 28ª: as clientes que mais VOLTARAM no recorte — os atendimentos
 * concluídos, só quem tem ao menos um (o "Ranking — Recorrência"). Era o
 * ranking de gasto reordenado.
 */
export async function getRecorrenciaDasClientes(args: Args & { limit?: number }): Promise<{ clientId: string; name: string; appointments: number }[]> {
  const { data, error } = await createAdminClient().rpc('metrics_recorrencia_das_clientes', {
    ...baseArgs(args), p_limit: args.limit ?? 5,
    p_professional_id: args.professionalId ?? null,
  })
  logRpcError('metrics_recorrencia_das_clientes', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    clientId:     String(r.client_id),
    name:         String(r.client_name),
    appointments: n(r.appointments),
  }))
}

/** O ticket médio de um recorte: o pago pelas clientes, quantas pagaram e a divisão. */
export interface TicketMedio { pagoPelasClientes: number; clientesQuePagaram: number; valor: number | null }

/**
 * Ticket médio = o que as clientes pagaram ÷ as clientes que pagaram
 * (`metrics_ticket_medio`, decisão do Heitor de 2026-10-29), no recorte e,
 * com `professionalId` ("só os meus" do FINANCEIRO), o dinheiro dela. O total
 * e cada unidade: a cliente que pagou em duas unidades conta uma vez no total.
 */
export async function getTicketMedio(args: Args): Promise<{ total: TicketMedio; porUnidade: Record<string, TicketMedio> }> {
  const { data, error } = await createAdminClient().rpc('metrics_ticket_medio', {
    ...baseArgs(args), p_professional_id: args.professionalId ?? null,
    ...paramDeTags(args.tags),
  })
  logRpcError('metrics_ticket_medio', error)
  const linha = (r: Record<string, unknown> | undefined): TicketMedio => {
    const pagoPelasClientes = n(r?.pago), clientesQuePagaram = n(r?.clientes)
    return { pagoPelasClientes, clientesQuePagaram, valor: ticketMedio({ pagoPelasClientes, clientesQuePagaram }) }
  }
  const linhas = (data as Record<string, unknown>[] | null) ?? []
  return {
    total: linha(linhas.find(r => r.branch_id == null)),
    porUnidade: Object.fromEntries(linhas.filter(r => r.branch_id != null).map(r => [String(r.branch_id), linha(r)])),
  }
}

/**
 * A43 da 12ª simulação (a Ivone): todo o A PAGAR em aberto, de qualquer
 * vencimento — o espelho de `getAReceberEmAberto` para a despesa
 * (`metrics_a_pagar_em_aberto`). O cartão "A pagar" diz o número e leva à lista.
 */
export async function getAPagarEmAberto(args: { tenantId: string; branchIds?: string[] | null }): Promise<{ total: number; porUnidade: Record<string, number> }> {
  const { data, error } = await createAdminClient().rpc('metrics_a_pagar_em_aberto', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds ?? null,
  })
  logRpcError('metrics_a_pagar_em_aberto', error)
  const linhas = (data as Record<string, unknown>[] | null) ?? []
  return {
    total: n(linhas.find(r => r.branch_id == null)?.valor),
    porUnidade: Object.fromEntries(linhas.filter(r => r.branch_id != null).map(r => [String(r.branch_id), n(r.valor)])),
  }
}

/**
 * "Em aberto, todos os vencimentos" (D-14, decisão do Heitor de 2026-10-29):
 * TODO o a receber em aberto, de qualquer vencimento — o conjunto do "A
 * receber" de `metrics_em_aberto`, sem a janela (`metrics_a_receber_em_aberto`).
 * No total e por unidade; com `professionalId` (o financeiro "só os meus"),
 * o ligado aos atendimentos dela.
 */
export async function getAReceberEmAberto(args: { tenantId: string; branchIds?: string[] | null; professionalId?: string | null }): Promise<{ total: number; porUnidade: Record<string, number> }> {
  const { data, error } = await createAdminClient().rpc('metrics_a_receber_em_aberto', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds ?? null, p_professional_id: args.professionalId ?? null,
  })
  logRpcError('metrics_a_receber_em_aberto', error)
  const linhas = (data as Record<string, unknown>[] | null) ?? []
  return {
    total: n(linhas.find(r => r.branch_id == null)?.valor),
    porUnidade: Object.fromEntries(linhas.filter(r => r.branch_id != null).map(r => [String(r.branch_id), n(r.valor)])),
  }
}

/**
 * As parcelas do estoque no resultado (`metrics_resultado`, decisão do Heitor
 * de 2026-10-29): a compra de estoque paga (fica no caixa, sai do lucro) e o
 * insumo consumido (custo do movimento, entra no lucro), no total e por
 * unidade. Com `professionalId` (o financeiro "só os meus"), o dos
 * atendimentos dela — a compra, então, é zero.
 */
export async function getResultadoDoEstoque(args: Args): Promise<{ total: EstoqueNoResultado; porUnidade: Record<string, EstoqueNoResultado> }> {
  const admin = createAdminClient()
  const params = { ...baseArgs(args), p_professional_id: args.professionalId ?? null, ...paramDeTags(args.tags) }
  // E as taxas da maquininha e as comissões (o Heitor, 2026-11-04: "pode
  // descontar as duas"), com a despesa do fechamento das comissões, que sai
  // do lucro (`metrics_custos_da_venda`).
  const [{ data, error }, { data: custos, error: erroCustos }] = await Promise.all([
    admin.rpc('metrics_resultado', params),
    admin.rpc('metrics_custos_da_venda', params),
  ])
  logRpcError('metrics_resultado', error)
  logRpcError('metrics_custos_da_venda', erroCustos)
  const linhas = (data as Record<string, unknown>[] | null) ?? []
  const linhasDosCustos = (custos as Record<string, unknown>[] | null) ?? []
  const custoDa = (branchId: unknown) => linhasDosCustos.find(r => (r.branch_id ?? null) === (branchId ?? null))
  const linha = (r: Record<string, unknown> | undefined, branchId: unknown): EstoqueNoResultado => {
    const c = custoDa(branchId)
    return {
      compraDeEstoque: n(r?.compra_de_estoque), consumoDeInsumo: n(r?.consumo_de_insumo),
      taxasDaMaquininha: n(c?.taxas_da_maquininha), comissoes: n(c?.comissoes), despesaDeComissoes: n(c?.despesa_de_comissoes),
    }
  }
  const unidades = new Set([...linhas, ...linhasDosCustos].filter(r => r.branch_id != null).map(r => String(r.branch_id)))
  return {
    total: linha(linhas.find(r => r.branch_id == null), null),
    porUnidade: Object.fromEntries([...unidades].map(id => [id, linha(linhas.find(r => String(r.branch_id) === id), id)])),
  }
}

/** As mesmas parcelas por fatia, para o gráfico de evolução (`metrics_series_do_resultado`). */
export async function getSeriesDoResultado(
  args: Args & { granularity?: 'hour' | 'day' | 'week' | 'month' },
): Promise<FatiaDoResultado[]> {
  const admin = createAdminClient()
  const params = { ...baseArgs(args), p_granularity: args.granularity ?? 'day', p_professional_id: args.professionalId ?? null, ...paramDeTags(args.tags) }
  const [{ data, error }, { data: custos, error: erroCustos }, fuso] = await Promise.all([
    admin.rpc('metrics_series_do_resultado', params),
    admin.rpc('metrics_series_dos_custos_da_venda', params),
    // D1 da 54ª: o fuso em que o banco monta a fatia (o do recorte).
    fusoDoRecorte(args.tenantId, args.branchIds),
  ])
  logRpcError('metrics_series_do_resultado', error)
  logRpcError('metrics_series_dos_custos_da_venda', erroCustos)
  // As duas séries pela fatia (o mesmo instante, do banco): cada uma tem as que tiveram movimento.
  const porFatia = new Map<string, FatiaDoResultado>()
  const fatia = (bucket: unknown) => {
    const k = new Date(String(bucket)).toISOString()
    let f = porFatia.get(k)
    if (!f) { f = { bucket: String(bucket), compraDeEstoque: 0, consumoDeInsumo: 0, taxasDaMaquininha: 0, comissoes: 0, despesaDeComissoes: 0, fuso }; porFatia.set(k, f) }
    return f
  }
  for (const r of (data as Record<string, unknown>[] | null) ?? []) {
    const f = fatia(r.bucket); f.compraDeEstoque = n(r.compra_de_estoque); f.consumoDeInsumo = n(r.consumo_de_insumo)
  }
  for (const r of (custos as Record<string, unknown>[] | null) ?? []) {
    const f = fatia(r.bucket); f.taxasDaMaquininha = n(r.taxas_da_maquininha); f.comissoes = n(r.comissoes); f.despesaDeComissoes = n(r.despesa_de_comissoes)
  }
  return [...porFatia.values()]
}

/**
 * Quem mais tem comissão LANÇADA no período, ordenado pela comissão. O
 * dashboard reordenava o top 5 por atendimentos — quem mais ganhou podia nem
 * estar nele.
 */
export async function getRankingDeComissao(args: Args & { limit?: number }): Promise<{ professionalId: string; name: string; commission: number }[]> {
  const { data, error } = await createAdminClient().rpc('metrics_ranking_comissao', {
    ...baseArgs(args), p_limit: args.limit ?? 5,
  })
  logRpcError('metrics_ranking_comissao', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    professionalId: String(r.professional_id),
    name:           String(r.professional_name),
    commission:     n(r.commission),
  }))
}

/**
 * Margem por procedimento (o catálogo, não um período): preço − (insumos ao
 * custo da unidade de CONSUMO + mão de obra + outros custos). A conta é do
 * banco (`metrics_margem_procedimentos`); até 2026-10-21 a página fazia, com o
 * preço da embalagem inteira — a Toxina saía com −3858%.
 */
export async function getMargemPorProcedimento(args: {
  tenantId: string; limit?: number
  /**
   * Sobra da F40 (9ª): recortada a UMA unidade, o preço e a mão de obra dela
   * (`metrics_margem_procedimentos_na_unidade`); sem ela, o catálogo da rede.
   */
  unidadeId?: string | null
}): Promise<{ name: string; price: number; cost: number; marginPct: number }[]> {
  const fn = args.unidadeId ? 'metrics_margem_procedimentos_na_unidade' : 'metrics_margem_procedimentos'
  const { data, error } = await createAdminClient().rpc(fn, args.unidadeId
    ? { p_tenant: args.tenantId, p_unidade: args.unidadeId, p_limit: args.limit ?? 5 }
    : { p_tenant: args.tenantId, p_limit: args.limit ?? 5 })
  logRpcError(fn, error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    name:      String(r.procedure_name),
    price:     n(r.price),
    cost:      n(r.cost),
    marginPct: n(r.margin_pct),
  }))
}

/**
 * As movimentações do financeiro (os lançamentos da LISTA: data de referência
 * no período, sem o saldo zerado), por unidade e no total — o mesmo número na
 * coluna e no rodapé (`metrics_movimentacoes`, 2026-10-21; eram duas contas).
 */
export async function getMovimentacoes(args: Args): Promise<{ porUnidade: Record<string, number>; total: number }> {
  const { data, error } = await createAdminClient().rpc('metrics_movimentacoes', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds ?? null, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
  })
  logRpcError('metrics_movimentacoes', error)
  const linhas = (data as { branch_id: string | null; n: unknown }[] | null) ?? []
  return {
    porUnidade: Object.fromEntries(linhas.filter(l => l.branch_id).map(l => [l.branch_id as string, n(l.n)])),
    total:      n(linhas.find(l => l.branch_id === null)?.n),
  }
}

/** A despesa em aberto do período (vencimento no período), sem estorno — o "A pagar". */
export async function getAPagar(args: Args): Promise<number> {
  const { data, error } = await createAdminClient().rpc('metrics_a_pagar', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds ?? null, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
  })
  logRpcError('metrics_a_pagar', error)
  return n(data)
}

/** O que vence num dia (Brasília): o próximo vencimento depois do período. */
export interface ProximoVencimento { dia: string; valor: number }
export interface EmAberto {
  /** Em aberto no período, pelo VENCIMENTO (data de referência). */
  aReceber: number
  aPagar:   number
  /**
   * R105 (o Heitor, 10/12: "A nota separa o sem vencimento"): as duas partes do
   * `aReceber` — o que vence no período (com vencimento) e o sem vencimento,
   * que conta pelo dia em que foi criado (FN-09).
   */
  aReceberVence:         number
  aReceberSemVencimento: number
  /** O primeiro vencimento DEPOIS do período, e quanto vence nele. */
  proximoAReceber: ProximoVencimento | null
  proximoAPagar:   ProximoVencimento | null
}

/**
 * "A receber" e "A pagar" do período pelo vencimento, e o próximo vencimento
 * de cada lado (`metrics_em_aberto`, A34 da simulação de 2026-10-27): "A pagar
 * R$ 0" em "Este mês" com R$ 300 vencendo em 05/11 parecia conta sumida.
 * `to` é o FIM do período (fullTo), como nas listas.
 */
export async function getEmAberto(args: Args): Promise<EmAberto> {
  const { data, error } = await createAdminClient().rpc('metrics_em_aberto', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds ?? null, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
  })
  logRpcError('metrics_em_aberto', error)
  const r = ((data as Record<string, unknown>[] | null) ?? [])[0] ?? {}
  const proximo = (dia: unknown, valor: unknown) => dia ? { dia: String(dia), valor: n(valor) } : null
  return {
    aReceber: n(r.a_receber), aPagar: n(r.a_pagar),
    aReceberVence: n(r.a_receber_vence), aReceberSemVencimento: n(r.a_receber_sem_vencimento),
    proximoAReceber: proximo(r.proximo_receber_dia, r.proximo_receber_valor),
    proximoAPagar:   proximo(r.proximo_pagar_dia, r.proximo_pagar_valor),
  }
}

export interface LinhaDoFechamento { forma: string; entradas: number; saidas: number; saldo: number; lancamentos: number }
export interface FechamentoDoDia {
  /** Uma linha por forma de pagamento (CASH, PIX…; SEM_FORMA = pago com pontos/sem forma). */
  formas: LinhaDoFechamento[]
  total:  LinhaDoFechamento
  /**
   * O dinheiro em espécie que deve estar na gaveta: o fundo de troco do dia
   * (quando informado — ven-03, 2026-11-02) + o saldo de CASH do dia.
   */
  esperadoDinheiro: number
  /** O saldo em espécie do DIA (entradas − saídas em dinheiro), sem o fundo. */
  saldoDinheiro: number
  /** O fundo de troco informado para o dia; nulo sem fundo (segue como antes). */
  fundoDeTroco: number | null
}

/**
 * O dia da unidade por forma de pagamento (`metrics_fechamento_do_dia`,
 * 2026-10-21): entradas pela regra de receita (metrics_movimentos_pagos), saídas
 * pagas, e o estorno no dia em que foi feito — o de um pagamento de outro dia é
 * saída de hoje e não muda o dia do pagamento (F59; D2/D3 da 12ª). O total vem do banco.
 */
export async function getFechamentoDoDia(args: { tenantId: string; branchId: string; from: Date; to: Date; dia?: string }): Promise<FechamentoDoDia> {
  const admin = createAdminClient()
  const [{ data, error }, fundo] = await Promise.all([
    admin.rpc('metrics_fechamento_do_dia', {
      p_tenant: args.tenantId, p_branch: args.branchId, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
    }),
    // O fundo de troco do dia (ven-03): opcional; sem ele, o esperado é só o dia.
    args.dia
      ? admin.from('fundos_de_troco').select('valor')
          .eq('tenant_id', args.tenantId).eq('branch_id', args.branchId).eq('dia', args.dia).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  logRpcError('metrics_fechamento_do_dia', error)
  if (fundo.error) throw new Error(`Não consegui ler o fundo de troco: ${fundo.error.message}`)
  const linhas = ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    forma: String(r.forma), entradas: n(r.entradas), saidas: n(r.saidas), saldo: n(r.saldo), lancamentos: n(r.lancamentos),
  }))
  const total = linhas.find(l => l.forma === 'TOTAL') ?? { forma: 'TOTAL', entradas: 0, saidas: 0, saldo: 0, lancamentos: 0 }
  return {
    formas: linhas.filter(l => l.forma !== 'TOTAL').sort((x, y) => y.entradas - x.entradas),
    total,
    ...comFundo(linhas.find(l => l.forma === 'CASH')?.saldo ?? 0, fundo.data ? n((fundo.data as { valor: unknown }).valor) : null),
  }
}

/** O esperado na gaveta: o fundo + o saldo do dia, em centavos (a conta mora aqui, não na tela). */
function comFundo(saldoDinheiro: number, fundoDeTroco: number | null) {
  const centavos = Math.round(saldoDinheiro * 100) + Math.round((fundoDeTroco ?? 0) * 100)
  return { saldoDinheiro, fundoDeTroco, esperadoDinheiro: centavos / 100 }
}

export interface AvisosDoFechamento {
  /** As taxas da maquininha estimadas do dia (só informativo: não saem do saldo). */
  taxas: number
  /** Lançamentos do dia pagos DEPOIS do último fechamento (zero sem fechamento). */
  movimentosDepois: number
  /**
   * F16-2: as vendas no cartão do dia SEM taxa da maquininha cadastrada para a
   * forma, as vezes e a bandeira delas — saíram sem desconto da operadora (0%).
   * `metrics_vendas_sem_taxa_do_fechamento`; o Pix sem taxa não entra.
   */
  vendasSemTaxa: { metodo: string; vezes: number; bandeira: string | null; vendas: number; valor: number }[]
}

/**
 * Os números dos avisos do Fechamento do dia (J-49, 2026-10-30;
 * `metrics_avisos_do_fechamento`): as taxas da maquininha de cada recebimento
 * do dia (a tabela de Configurações → Comissões, `comissao_taxa_pct`) e o
 * movimento depois do último fechamento (`desde`).
 */
export async function getAvisosDoFechamento(args: {
  tenantId: string; branchId: string; from: Date; to: Date; desde: string | null
}): Promise<AvisosDoFechamento> {
  const janela = { p_tenant: args.tenantId, p_branch: args.branchId, p_from: args.from.toISOString(), p_to: args.to.toISOString() }
  const [{ data, error }, semTaxa] = await Promise.all([
    createAdminClient().rpc('metrics_avisos_do_fechamento', { ...janela, p_desde: args.desde }),
    createAdminClient().rpc('metrics_vendas_sem_taxa_do_fechamento', janela),
  ])
  logRpcError('metrics_avisos_do_fechamento', error)
  logRpcError('metrics_vendas_sem_taxa_do_fechamento', semTaxa.error)
  const r = ((data as Record<string, unknown>[] | null) ?? [])[0] ?? {}
  const vendasSemTaxa = ((semTaxa.data as Record<string, unknown>[] | null) ?? []).map(x => ({
    metodo: String(x.metodo), vezes: n(x.vezes), bandeira: (x.bandeira as string | null) ?? null,
    vendas: n(x.vendas), valor: n(x.valor),
  }))
  return { taxas: n(r.taxas), movimentosDepois: n(r.movimentos_depois), vendasSemTaxa }
}

/** As taxas da maquininha estimadas e as vendas sem taxa cadastrada, num recorte. */
export interface TaxasDoPeriodo {
  /** As taxas da maquininha estimadas (só para conferência: não saem do saldo). */
  taxas:         number
  /** F16-2: as vendas no cartão sem taxa cadastrada (saíram sem desconto da operadora). */
  vendasSemTaxa: AvisosDoFechamento['vendasSemTaxa']
}

/**
 * CX6 do plano de adaptação (2026-11-14): os dois avisos que eram do
 * Fechamento do dia — as taxas da maquininha estimadas e a venda sem taxa
 * cadastrada — no PERÍODO do Financeiro e nas unidades dele. A conta é a do
 * Fechamento (`metrics_avisos_do_fechamento`, `metrics_vendas_sem_taxa_do_fechamento`),
 * uma unidade por vez; o total da rede soma aqui, em centavos — a tela não soma.
 */
export async function getTaxasDoPeriodo(args: {
  tenantId: string; branchIds: string[]; from: Date; to: Date
}): Promise<{ total: TaxasDoPeriodo; porUnidade: Record<string, TaxasDoPeriodo> }> {
  const porUnidade = Object.fromEntries(await Promise.all(args.branchIds.map(async id => {
    const a = await getAvisosDoFechamento({ tenantId: args.tenantId, branchId: id, from: args.from, to: args.to, desde: null })
    return [id, { taxas: a.taxas, vendasSemTaxa: a.vendasSemTaxa }] as const
  })))
  const c = (v: number) => Math.round(v * 100)
  let taxas = 0
  const semTaxa = new Map<string, TaxasDoPeriodo['vendasSemTaxa'][number]>()
  for (const u of Object.values(porUnidade)) {
    taxas += c(u.taxas)
    for (const v of u.vendasSemTaxa) {
      const chave = `${v.metodo}|${v.vezes}|${v.bandeira ?? ''}`
      const ja = semTaxa.get(chave)
      semTaxa.set(chave, ja
        ? { ...ja, vendas: ja.vendas + v.vendas, valor: (c(ja.valor) + c(v.valor)) / 100 }
        : { ...v })
    }
  }
  const vendasSemTaxa = [...semTaxa.values()].sort((x, y) =>
    x.metodo.localeCompare(y.metodo) || x.vezes - y.vezes || (x.bandeira ?? '').localeCompare(y.bandeira ?? ''))
  return { total: { taxas: taxas / 100, vendasSemTaxa }, porUnidade }
}

export interface ComposicaoFinanceira {
  /** Receita paga por forma de pagamento (método do banco: PIX, CASH…). */
  formas:   { chave: string; valor: number }[]
  receitas: { chave: string; valor: number }[]
  despesas: { chave: string; valor: number }[]
}

/**
 * Receita por forma de pagamento e receita/despesa por categoria, no período
 * (`metrics_financeiro_composicao`, a regra de metrics_receitas_pagas: cada
 * lado do estorno no seu dia — F59). A tela do financeiro somava a lista e contava a
 * contra-transação do estorno como despesa (simulação de 2026-10-20).
 */
export async function getComposicaoFinanceira(args: Args): Promise<ComposicaoFinanceira> {
  const { data, error } = await createAdminClient().rpc('metrics_financeiro_composicao', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds ?? null, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
  })
  logRpcError('metrics_financeiro_composicao', error)
  const linhas = ((data as { grupo: string; chave: string; valor: unknown }[] | null) ?? [])
  const de = (g: string) => linhas.filter(l => l.grupo === g).map(l => ({ chave: String(l.chave), valor: n(l.valor) }))
    .sort((a, b) => b.valor - a.valor)
  return { formas: de('FORMA'), receitas: de('RECEITA'), despesas: de('DESPESA') }
}

export type CommissionEntry = {
  id: string; professionalId: string; professionalName: string
  amount: number; isPaid: boolean; referenceAt: string
  /** O tipo do lançamento (LIBERACAO, AJUSTE, ESTORNO): o estorno diz "A descontar", não "A pagar" (CF-14). */
  kind: string
}

/**
 * Extrato de comissões do período (a referência é o LANÇAMENTO, `released_at`).
 * Em páginas (2026-10-22): uma linha por comissão, e o PostgREST corta em 1000
 * — o total do card ficava baixo e os profissionais do fim do alfabeto sumiam.
 */
export async function getCommissionsDetail(args: Args): Promise<CommissionEntry[]> {
  const admin = createAdminClient()
  const data = await lerTodas<Record<string, unknown>>(
    (de, ate) => admin.rpc('metrics_commissions_detail', baseArgs(args))
      .order('professional_name').order('reference_at', { ascending: false }).order('id').range(de, ate),
    'carregar as comissões do período',
  )
  return data.map(r => ({
    id:               String(r.id),
    professionalId:   String(r.professional_id),
    professionalName: r.professional_name ? String(r.professional_name) : 'Profissional',
    amount:           n(r.amount),
    isPaid:           Boolean(r.is_paid),
    referenceAt:      String(r.reference_at),
    kind:             r.kind === 'ESTORNO' ? 'ESTORNO' : String(r.kind ?? 'LIBERACAO'),
  }))
}

export type Retention = {
  /** Clientes distintos atendidos no período. */
  clientsServed:    number
  /** Destes, os que já tinham sido atendidos ANTES do período. */
  returningClients: number
  /** Destes, os que foram atendidos pela primeira vez no período. */
  firstTimeClients: number
}

/**
 * Retenção de verdade: quem já era cliente antes do período e voltou nele.
 * O que a tela chamava de "taxa de retenção" era a proporção de clientes com
 * 2+ atendimentos dentro da própria janela — em "hoje" isso tende a zero por
 * construção, e não mede retenção.
 */
export async function getRetention(args: Args): Promise<Retention> {
  // `professionalId` ("só os meus" da agenda): as clientes que ELA atendeu; "voltou" é quem a
  // CLÍNICA já tinha atendido antes, por qualquer profissional (2026-10-29).
  const { data, error } = await createAdminClient().rpc('metrics_retention', { ...baseArgs(args), p_professional_id: args.professionalId ?? null, ...paramDeTags(args.tags) })
  logRpcError('metrics_retention', error)
  const row = (data as Record<string, unknown>[] | null)?.[0]
  return {
    clientsServed:    n(row?.clients_served),
    returningClients: n(row?.returning_clients),
    firstTimeClients: n(row?.first_time_clients),
  }
}

/** Novos clientes por bucket, no fuso do negócio e dentro da janela. */
export async function getNewClientsSeries(
  args: Args & { granularity?: 'hour' | 'day' | 'month' },
): Promise<{ bucket: string; count: number; fuso: string }[]> {
  const [{ data, error }, fuso] = await Promise.all([
    createAdminClient().rpc('metrics_new_clients_series', {
      ...baseArgs(args), p_granularity: args.granularity ?? 'day',
      // "Só os meus": as novas que têm agendamento não cancelado com ela.
      p_professional_id: args.professionalId ?? null,
      ...paramDeTags(args.tags),
    }),
    // D1 da 54ª: o fuso em que o banco monta a fatia (o do recorte).
    fusoDoRecorte(args.tenantId, args.branchIds),
  ])
  logRpcError('metrics_new_clients_series', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    bucket: String(r.bucket),
    count:  n(r.count),
    fuso,
  }))
}

/**
 * O painel comercial (relatório, aba Comercial), agregado no banco
 * (`metrics_comercial`, 2026-10-22): leads da REDE criados no período e
 * atendimentos COMERCIAIS das unidades marcados no período. Era contado na
 * tela sobre as listas — até 1000 linhas de cada — e saía subcontado.
 */
export type PainelComercial = {
  /** As oportunidades criadas no período, de TODOS os funis da rede. */
  totalLeads: number
  /** Destas, as numa etapa de ganho (WON) — a conversão é da oportunidade (2026-10-29). */
  ganhos: number
  /** A rede tem etapa de ganho em algum funil (sem nenhuma, a conversão é "—"). */
  temGanho: boolean
  /** Ganhas ÷ oportunidades (`conversaoDasOportunidades`); nula sem etapa de ganho. */
  conversaoPct: number | null
  /** As que já são de cliente — informativo, não é conversão. */
  convertidos: number
  agendados: number; considerados: number; realizados: number
  porDono: { dono: string | null; leads: number; ganhos: number; conversaoPct: number | null; agendamentos: number }[]
}

export async function getPainelComercial(args: { tenantId: string; branchIds: string[]; from: Date; to: Date; ownerId?: string | null; tags?: string[] | null }): Promise<PainelComercial> {
  const { data, error } = await createAdminClient().rpc('metrics_comercial', {
    p_tenant: args.tenantId, p_branch_ids: args.branchIds, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
    // CRM "só os meus": os leads dela e os sem dono (o recorte do quadro); os agendamentos que ela marcou.
    p_owner: args.ownerId ?? null,
    // Tags: as da PESSOA da oportunidade (`metrics_tags_da_pessoa_da_oportunidade`); os atendimentos comerciais, as da cliente.
    ...paramDeTags(args.tags),
  })
  logRpcError('metrics_comercial', error)
  const r = (data ?? {}) as Record<string, unknown>
  const temGanho = r.tem_ganho === true
  const totalLeads = n(r.total_leads), ganhos = n(r.ganhos)
  return {
    totalLeads, ganhos, temGanho,
    conversaoPct: conversaoDasOportunidades({ total: totalLeads, ganhos, temGanho }),
    convertidos: n(r.convertidos),
    agendados: n(r.agendados), considerados: n(r.considerados), realizados: n(r.realizados),
    porDono: ((r.ranking as Record<string, unknown>[] | null) ?? []).map(d => ({
      dono: d.dono == null ? null : String(d.dono),
      leads: n(d.leads), ganhos: n(d.ganhos), agendamentos: n(d.agendamentos),
      // A "Conv." do vendedor: a mesma conta, sobre as oportunidades dele.
      conversaoPct: conversaoDasOportunidades({ total: n(d.leads), ganhos: n(d.ganhos), temGanho }),
    })),
  }
}

/**
 * Os motivos das oportunidades PERDIDAS no período (`leads.perdido_em`), da
 * rede inteira — os leads são da rede, como no funil. Perdida sem motivo (o
 * Copilot e as automações movem sem perguntar) vem como "Sem motivo".
 */
export async function getMotivosDePerda(args: { tenantId: string; from: Date; to: Date; ownerId?: string | null; tags?: string[] | null }): Promise<{ motivo: string; total: number }[]> {
  const { data, error } = await createAdminClient().rpc('metrics_motivos_de_perda', {
    p_tenant: args.tenantId, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
    p_owner: args.ownerId ?? null,
    ...paramDeTags(args.tags),
  })
  logRpcError('metrics_motivos_de_perda', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({ motivo: String(r.motivo), total: n(r.total) }))
}

/**
 * A conversão por ORIGEM do lead (A20 da 7ª simulação, 2026-11-05): as mesmas
 * oportunidades do painel comercial (criadas no período, funis ativos, o "só
 * os meus" com os sem dono), por `leads.source`. A conversão é a de sempre,
 * `conversaoDasOportunidades` — sem etapa de ganho na rede, "—".
 */
export async function getConversaoPorOrigem(args: { tenantId: string; from: Date; to: Date; ownerId?: string | null; temGanho: boolean; tags?: string[] | null }): Promise<{ origem: string; leads: number; ganhos: number; conversaoPct: number | null }[]> {
  const { data, error } = await createAdminClient().rpc('metrics_conversao_por_origem', {
    p_tenant: args.tenantId, p_from: args.from.toISOString(), p_to: args.to.toISOString(),
    p_owner: args.ownerId ?? null,
    ...paramDeTags(args.tags),
  })
  logRpcError('metrics_conversao_por_origem', error)
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => {
    const leads = n(r.leads), ganhos = n(r.ganhos)
    return { origem: String(r.origem), leads, ganhos, conversaoPct: conversaoDasOportunidades({ total: leads, ganhos, temGanho: args.temGanho }) }
  })
}

/**
 * Etapas de UM funil.
 *
 * Sem `funnelId` a função do banco usa o funil padrão da rede. Desde que existe
 * mais de um funil, empilhar todos no mesmo gráfico misturaria etapas que não
 * se sucedem — "Novo" de vendas somado com "Novo" de recuperação.
 */
export async function getLeadFunnel(
  args: Args & { funnelId?: string | null; ownerId?: string | null },
): Promise<FunnelStage[]> {
  const { data, error } = await createAdminClient().rpc('metrics_lead_funnel', {
    // `ownerId`: o CRM "só os meus" — os leads da pessoa e os sem dono, como o quadro.
    ...baseArgs(args), p_funnel: args.funnelId ?? null, p_owner: args.ownerId ?? null,
    ...paramDeTags(args.tags),
  })
  logRpcError('metrics_lead_funnel', error)
  return etapasDoFunil(data)
}

/**
 * O funil de AGORA, como o quadro de Oportunidades o mostra: todos os leads
 * nas etapas do funil, sem período, e com "só os meus" (`ownerId`) os da
 * pessoa e os sem dono — o mesmo recorte da lista do quadro. A mesma função
 * (e a mesma conta de `converted`) do dashboard e dos Relatórios: o quadro
 * contava só a etapa de ganho e somava no navegador (D10, 2026-10-28).
 */
export async function getFunilDoQuadro(args: {
  tenantId: string; funnelId: string; ownerId?: string | null
}): Promise<FunnelStage[]> {
  const { data, error } = await createAdminClient().rpc('metrics_lead_funnel', {
    p_tenant: args.tenantId, p_branch_ids: null, p_from: null, p_to: null,
    p_funnel: args.funnelId, p_owner: args.ownerId ?? null,
  })
  logRpcError('metrics_lead_funnel', error)
  return etapasDoFunil(data)
}

function etapasDoFunil(data: unknown): FunnelStage[] {
  return ((data as Record<string, unknown>[] | null) ?? []).map(r => ({
    stageId:   String(r.stage_id),
    name:      String(r.stage_name),
    position:  n(r.stage_position),
    outcome:   (r.stage_outcome as FunnelStage['outcome']) ?? 'OPEN',
    leads:     n(r.leads),
    converted: n(r.converted),
  }))
}

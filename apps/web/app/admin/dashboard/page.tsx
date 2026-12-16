import { temRecurso, can, podeVerRelatorio } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { ParcelasVencidas } from '@/components/shared/parcelas-vencidas'
import { getAReceberVencido } from '@/lib/metrics/vencidas'
import { umaUnidadeSo } from '@/lib/unidades/uma-so'
import { unidadesParaLer, periodoDaTela, nomeNaTela } from '@/lib/unidades/da-tela'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { configDaRede } from '@/lib/fidelidade/leitura'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { getAdsConfig, resolveAdsProvider } from '@/lib/ads/factory'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import type {
  BranchStat,
  TodayBranchStat,
  AlertPendingPlan,
  AlertLowStock,
} from '@/components/admin/admin-dashboard-view'
import { AdminDashboardDynamic as AdminDashboardView } from '@/components/admin/admin-dashboard-dynamic'
import { addDaysTZ } from '@/lib/datetime'
import { agendamentosDeHojeNasUnidades } from '@/lib/metrics/agenda-de-hoje-da-rede'
import {
  resolvePeriod, percent, EMPTY_CORE,
  getByBranch, getSeries, getTopProcedures, getTopProfessionals,
  getTopClients, getRecorrenciaDasClientes, getLeadFunnel, getRankingDeComissao, getMargemPorProcedimento, getTicketMedio, getSeriesDoResultado,
} from '@/lib/metrics'
import { getDemografia, getGiroDeEstoque, type Demografia } from '@/lib/metrics/demografia'
import { seedDefaultFunnel } from '@/lib/crm/funis'
import { ler, lerTodas, contar } from '@/lib/db'
import { resumoDoFunil, rankingDasAvaliacoes } from '@/lib/metrics/resultado'
import { pontosDaEvolucao } from '@/lib/metrics/evolucao'
import { contaAteAgora, rotuloDoAnterior } from '@/lib/metrics/period'
import { fusoDoRecorte } from '@/lib/unidades/fuso-da-unidade'
import { recortePessoal } from '@/lib/metrics/escopo'
import { getCoreDosModulos } from '@/lib/metrics/dos-modulos'
import { abertosDeAntes, SEM_ABERTOS_DE_ANTES } from '@/lib/metrics/abertos-de-antes'
import { AbertosDeAntes } from '@/components/branch/abertos-de-antes'
import { lerEmAndamento } from '@/lib/agenda/ler-em-andamento'
import { EmAndamentoAgora } from '@/components/shared/em-andamento-agora'
import { etapasDoQueOCargoVe } from '@/lib/dashboard/etapas-do-ciclo'
import { ClientesDoPeriodo, ReativarClientes, deQuemSaoAsClientes } from '@/components/shared/quadros-de-clientes'
import { intervaloDosAnuncios } from '@/lib/ads/periodo'
import { getClientesParaReativarDoRecorte, getClientesAtivos } from '@/lib/metrics/unidade'
import { maisClientesParaReativar } from '@/actions/reativar-clientes'
import { diasDesdeAUltimaVisita } from '@/lib/clientes/ultima-visita'
import { lotesVencendoDoRecorte } from '@/lib/estoque/lotes'
import type { LoteNoDashboard } from '@/components/shared/lotes-vencendo'
import { funilDoDashboard } from '@/lib/crm/funil-do-dashboard'
import { rankingDaRecorrencia } from '@/lib/metrics/recorrencia'
import { itensDoQuadro } from '@/lib/estoque/abaixo-do-minimo'
import { linhasDoCritico, type LinhaDoQuadro, type ProdutoDoQuadro } from '@/lib/estoque/quadro-do-minimo'
import { situacaoDoEstoque, contarSituacoes } from '@/lib/estoque/situacao'




// -- Linhas como os selects as pedem ---------------------------------
type Num = number | string | null
type AgendamentoDeHoje = { id: string; status: string; branch_id: string }
type PlanoPendente = {
  id: string; branch_id: string; created_at: string
  clients: { name: string } | null; branches: { name: string; slug: string } | null
}
type SaldoLido = {
  product_id: string; current_stock: Num; min_stock: Num; current_rendimento: Num | null; branch_id: string
  products: { name: string; is_active: boolean; unit: string; consumption_unit: string | null; units_per_package: Num | null; min_stock?: Num | null } | null
  branches: { name: string; slug: string } | null
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string; funil?: string; unidade?: string }>
}) {
  const { period: rawPeriod, from: rawFrom, to: rawTo, funil: rawFunil, unidade: rawUnidade } = await searchParams

  const ctx   = await portalDaRede()

  // A mesma trava do `admin/layout.tsx`, repetida DE PROPÓSITO: layout e página
  // renderizam em paralelo, e o `redirect` do layout decide a resposta mas não
  // impede esta página de rodar as consultas dela. O dashboard é a única tela
  // da rede sem `assertPermission` (toda a equipe da rede o vê), então é ele
  // que precisa mandar embora quem não é da rede. Visto no E2E de portais: o
  // cliente final fazia esta página consultar o banco com `tenantId` nulo.
  if (ctx.isClient) redirect('/auth/redirect') // a cliente volta à home dela (A43), não ao login
  if (ctx.branchId !== null && !ctx.isNetworkAdmin) redirect('/')

  const perm = ctx.permissions
  const canFinancial  = perm.financial  !== 'NONE'
  const canAgenda     = perm.agenda     !== 'NONE'
  const canClients    = perm.clients    !== 'NONE'
  const canStock      = perm.stock      !== 'NONE'
  const canProcedures = perm.procedures !== 'NONE'
  const canTeam       = perm.team       !== 'NONE'
  const canReports    = perm.reports    !== 'NONE'
  const canCrm        = perm.crm        !== 'NONE'
  const canMarketing  = perm.marketing  !== 'NONE'
  // O DINHEIRO do dashboard (faturamento, custo, lucro, ticket, a evolução, o
  // ranking de unidades, os rankings de receita e de margem, o valor gasto
  // das clientes, o LTV por CEP) só vai a quem tem o Financeiro ou a aba
  // Financeiro dos Relatórios — a régua da F7 nos Relatórios e no Copilot (D2
  // da 6ª simulação; CLAUDE.md §11: "o time comercial vê o funil sem ver o
  // faturamento") — ou, na vista pessoal (abaixo), o DELA. Sem isso, o dado nem
  // sai do servidor: as props vão vazias.
  const veDinheiroDeTodos = can(ctx, 'financial', 'VIEW') || podeVerRelatorio(ctx, 'financeiro')
  // D13 da 9ª: o aviso das parcelas vencidas é de quem vê o Financeiro.
  const veVencidas = can(ctx, 'financial', 'VIEW')

  // A vista pessoal (lib/metrics/escopo; sem o "só os meus", 2026-11-23):
  // quem tem o módulo vê os números de todos, nas unidades ao alcance.
  // - O DINHEIRO: quem ATENDE e não vê o dinheiro de todos (nem o Financeiro,
  //   nem a aba Financeiro dos Relatórios) vê o DELA — a receita, a evolução
  //   (só a receita), o ticket, os rankings de valor, o gasto das clientes, o
  //   LTV por CEP e o giro (o insumo é custo). O que não se atribui a ela não é
  //   consultado nem mostrado: o custo, o lucro, a margem do catálogo, a
  //   comissão das outras e o ranking de unidades.
  // - A AGENDA: o dashboard da rede não tem os cartões "Meus…" da agenda (são
  //   do da unidade); os quadros de outro módulo que ela tem (Procedimentos,
  //   Equipe, Clientes) são os de todos.
  const dinheiroDela   = veDinheiroDeTodos ? null : recortePessoal(ctx).financeiro
  const veDinheiro     = veDinheiroDeTodos || dinheiroDela !== null
  const recorte        = { agenda: null, financeiro: dinheiroDela }
  const recorteProprio = dinheiroDela !== null
  // Queries "core" (analytics internos) só rodam se o cargo tem algum módulo core.
  const needsCore = canFinancial || canAgenda || canClients || canStock || canProcedures || canTeam || canReports || recorteProprio

  const admin = createAdminClient()
  // D2 da 76ª (PG-02): a dica da receita dos atendimentos fala de voucher e pontos só com a fidelidade ligada.
  const fidelidadeLigada = temRecurso(ctx, 'fidelidade') ? (await configDaRede(ctx.tenantId!, admin)).enabled : false
  const now   = new Date()

  // -- Unidades -------------------------------------------------------
  // Falha de consulta não é rede sem unidade — o erro sobe em vez de virar um
  // dashboard vazio com cara de rede nova.
  // F72 (D1 e D2 da 14ª; H6, C45): as unidades de LEITURA — a desativada com
  // movimento no período ou com o que ficou (agenda, estoque, a receber,
  // comissão) entra no "Hoje", no estoque, no Giro e no `?unidade=`, com o
  // selo. Fechada a Pampulha, o "Hoje" caía de 10 para 6 e o Giro pela metade.
  const todasAsUnidades = await unidadesParaLer<{ city: string | null; state: string | null; zip_code: string | null }>(ctx.tenantId!, {
    periodo: await periodoDaTela(ctx.tenantId!, rawPeriod, rawFrom, rawTo), colunas: 'city, state, zip_code',
  })
  // D-19: a clínica de uma unidade só não vê ranking nem "por unidade" — uma nos
  // NÚMEROS (F72): a desativada com dado no período ainda conta.
  const umaUnidade = umaUnidadeSo(todasAsUnidades.length)
  // `?unidade=<id|slug>` recorta a rede a uma unidade (J-54, 2026-10-30): é o
  // drill-down da rede (CLAUDE.md §6), que o dashboard ignorava. A abrangência
  // vence o pedido (ctx.branchId ?? unidade); valor desconhecido cai na rede
  // inteira — a desativada com o que ficou é alcançável (F72, com o selo). Com
  // uma unidade só, não há o que recortar.
  const pedida = umaUnidade ? null : todasAsUnidades.find(b => b.id === rawUnidade || b.slug === rawUnidade)?.id ?? null
  const unidadeId = ctx.branchId ?? pedida
  const branches  = unidadeId ? todasAsUnidades.filter(b => b.id === unidadeId) : todasAsUnidades
  const unidadeRecortada = unidadeId && !umaUnidade && branches[0] ? branches[0].name : null
  const recorteDesativado = !!unidadeRecortada && branches[0]?.ativa === false
  const branchIds = branches.map(b => b.id)
  const fuso = await fusoDoRecorte(ctx.tenantId, branchIds)
  // C45 (F68): o TOTAL da rede inteira inclui a unidade desativada — o "Por
  // unidade" a mostra quando ela teve movimento no período, e o total não
  // fechava com a soma das linhas. Recortado a uma unidade, só ela.
  const idsDosNumeros = unidadeId
    ? branchIds
    : ((await ler(admin.from('branches').select('id').eq('tenant_id', ctx.tenantId!), 'ler as unidades da rede')) ?? []).map(b => b.id as string)

  // -- Período selecionado -------------------------------------------
  // Janela e comparação resolvidas no fuso do RECORTE (F62: a unidade, o
  // dela; a rede, o comum das unidades — com fusos diferentes, o de Brasília), com o período
  // anterior de mesma duração decorrida (antes o mês parcial era comparado
  // com o mês anterior inteiro, e todo delta nascia negativo).
  const periodInfo  = resolvePeriod(rawPeriod, rawFrom, rawTo, now, fuso)
  const period      = periodInfo.key
  const startDate   = periodInfo.from
  const endDate     = periodInfo.to
  const prevStart   = periodInfo.prevFrom
  const prevEnd     = periodInfo.prevTo
  const periodLabel = periodInfo.label

  // O seletor da tela oferece um subconjunto dos períodos; qualquer outro
  // valor vindo da URL cai em "month", que é o padrão exibido.
  const SELECTOR_PERIODS = ['today', '7d', '15d', 'month', 'all', 'custom'] as const
  const selectorPeriod = (SELECTOR_PERIODS as readonly string[]).includes(period)
    ? (period as typeof SELECTOR_PERIODS[number])
    : 'month'

  // O "Hoje" (os agendamentos de hoje) é o dia de cada unidade, no relógio
  // dela: `agendamentosDeHojeNasUnidades` (D5 da 26ª).

  const vencidasDoRecorte = veVencidas && branchIds.length
    ? (await getAReceberVencido({ tenantId: ctx.tenantId!, branchIds })).total : null

  if (branchIds.length === 0) {
    return (
      <div style={{ padding: 40, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
        Nenhuma unidade ativa cadastrada.
      </div>
    )
  }

  // -- Queries paralelas ---------------------------------------------
  const janela       = { tenantId: ctx.tenantId!, branchIds: idsDosNumeros, from: startDate, to: endDate }
  const daAgenda     = janela
  const doDinheiro   = { ...janela, professionalId: dinheiroDela }
  /** O ranking pedido no recorte do dinheiro — o mesmo da agenda fora da vista pessoal. */
  const noDinheiro = <T,>(daAgendaJa: Promise<T>, pedir: () => Promise<T>) => (recorteProprio ? pedir() : daAgendaJa)

  const topProceduresDaAgenda     = needsCore ? getTopProcedures({ ...daAgenda, limit: 5 }) : Promise.resolve([])
  const topProfessionalsDaAgenda  = needsCore ? getTopProfessionals({ ...daAgenda, limit: 5 }) : Promise.resolve([])
  const topClientsDaAgenda        = needsCore ? getTopClients({ ...daAgenda, limit: 10 }) : Promise.resolve([])
  // O lucro da evolução desconta o insumo consumido e deixa a compra de
  // estoque no caixa (2026-10-29). Só existe fora da vista pessoal (nela, a
  // evolução é só a receita dela).
  const seriesDoResultadoP = needsCore && !recorteProprio
    ? getSeriesDoResultado({ ...janela, granularity: period === 'today' ? 'hour' : 'day' })
    : Promise.resolve([])
  // IND-02 (varredura de 18/11): a lista vem com 20, mas o NÚMERO de planos
  // aguardando é o total — com 31, o alerta dizia 20.
  const totalDePlanosP = needsCore ? (() => {
    const q = admin.from('treatment_plans')
      .select('id', { count: 'exact', head: true })
      .in('branch_id', branchIds)
      .eq('status', 'PROPOSED')
    return contar(q, 'contar os planos aguardando checkout')
  })() : Promise.resolve(0)
  const demografiaDaAgenda        = needsCore ? getDemografia({ tenantId: ctx.tenantId!, branchIds: idsDosNumeros, to: endDate }) : Promise.resolve({ total: 0, idades: [], cidades: [], ceps: [] } as Demografia)

  const [
    core,
    prevCore,
    branchMetrics,
    seriesData,
    procedureStats,
    procedureStatsDoDinheiro,
    professionalStats,
    professionalStatsDoDinheiro,
    clientStatsDaAgenda,
    clientStats,
    todayApptsRaw,
    pendingPlansRaw,
    bpsRaw,
    margensDosProcedimentos,
    stockTurnover,
    demografia,
    demografiaDoDinheiro,
    ticket,
  ] = needsCore ? await Promise.all([

    // Núcleo agregado no Postgres: o dinheiro do recorte do dinheiro (o dela,
    // na vista pessoal) e a agenda (atendimentos, novos clientes, minutos) de todos.
    getCoreDosModulos({ ...janela, recorte }),
    getCoreDosModulos({ ...janela, from: prevStart, to: prevEnd, recorte }),
    // Por unidade: o ranking de unidades (dinheiro e agenda de cada unidade,
    // fora da vista pessoal) e a ocupação por unidade.
    getByBranch({ tenantId: ctx.tenantId!, from: startDate, to: endDate })
      .then(linhas => unidadeId ? linhas.filter(l => l.branchId === unidadeId) : linhas),
    // A série é dinheiro: com o financeiro dela, a receita DELA (só a receita).
    getSeries({ ...doDinheiro, granularity: period === 'today' ? 'hour' : 'day' }),
    // Os rankings que CONTAM seguem a agenda; os de VALOR, o dinheiro.
    topProceduresDaAgenda,
    // O de VALOR é a receita PAGA dos atendimentos (D3 da 5ª) e vem por
    // execuções do banco: pede-se uma lista larga e ordena-se pela receita
    // aqui (ordenar não é somar).
    getTopProcedures({ ...doDinheiro, limit: 50 }),
    topProfessionalsDaAgenda,
    getTopProfessionals({ ...doDinheiro, limit: 50 }),
    // D16 da 28ª: a recorrência é quem mais voltou (os concluídos), não o ranking de gasto.
    getRecorrenciaDasClientes({ ...daAgenda, limit: 5 }),
    noDinheiro(topClientsDaAgenda, () => getTopClients({ ...doDinheiro, limit: 10 })),

    // Agendamentos de hoje (exceto cancelados e no-show). D5 da 26ª ("O dia é
    // o da unidade no consolidado"): cada unidade no dia do relógio dela — o
    // "Hoje" da rede é a soma do "Hoje" das unidades.
    agendamentosDeHojeNasUnidades({ tenantId: ctx.tenantId!, branchIds, agora: now, fusoDoRecorte: fuso }),

    // Planos de tratamento aguardando checkout.
    (() => {
      const q = admin.from('treatment_plans')
        .select('id, branch_id, created_at, clients(name), branches(name, slug)')
        .in('branch_id', branchIds)
        .eq('status', 'PROPOSED')
      return ler(q.order('created_at', { ascending: true }).limit(20), 'carregar os planos aguardando checkout')
    })(),

    // Estoque: TODOS os saldos do recorte e os produtos ativos da rede — sem
    // estoque é não ter saldo positivo no recorte, e o produto sem nenhuma
    // linha conta (D10; a mesma conta da tela de estoque, contarSituacoes).
    // Era `min_stock > 0 ou current_stock = 0`, e o negativo e o sem linha
    // sumiam: "Estoque Saudável" com o Gel em −1.
    Promise.all([
      lerTodas((de, ate) => admin.from('branch_product_stock')
        .select('product_id, current_stock, min_stock, current_rendimento, branch_id, products(name, is_active, unit, consumption_unit, units_per_package, min_stock), branches(name, slug)')
        .in('branch_id', branchIds)
        .order('current_stock', { ascending: true }).order('product_id').order('branch_id')
        .range(de, ate), 'carregar os saldos de estoque'),
      lerTodas((de, ate) => admin.from('products')
        .select('id, name, is_active, min_stock, unit, consumption_unit, units_per_package')
        .eq('tenant_id', ctx.tenantId!).eq('is_active', true)
        .order('id').range(de, ate), 'carregar os produtos ativos'),
    ]).then(([saldos, produtos]) => ({ saldos, produtos })),

    // Margem por procedimento — contada no banco, com o custo da unidade de
    // consumo do insumo (era o da embalagem, feito aqui na página).
    // Sobra da F40 (9ª): recortada a UMA unidade (o ?unidade=, a unidade fixa ou a
    // clínica de uma só), o preço e a mão de obra dela.
    recorteProprio ? Promise.resolve([]) : getMargemPorProcedimento({ tenantId: ctx.tenantId!, limit: 5, unidadeId: branchIds.length === 1 ? branchIds[0] : null }),

    // Giro do período: consumo em procedimentos, ao custo do MOVIMENTO (não
    // ao custo atual do produto, que mudaria o giro a cada compra). Fim do
    // PERÍODO e não "agora": o consumo que acabou de ser baixado nasce com o
    // relógio do Postgres, que está à frente do relógio do app. Somado no
    // banco: em JS, passando de 1000 movimentos, subcontava.
    // O insumo é CUSTO: segue o dinheiro — na vista pessoal, o gasto nos
    // atendimentos dela.
    getGiroDeEstoque({ branchIds: idsDosNumeros, from: startDate, to: periodInfo.fullTo, professionalId: dinheiroDela }),

    // Demografia — os clientes da rede, contada no banco: o total, idade, cidade e CEP. O LTV por CEP é
    // dinheiro: vem do recorte do dinheiro. Antes vinha a base inteira e era
    // cortada em 1000.
    demografiaDaAgenda,
    noDinheiro(demografiaDaAgenda, () => getDemografia({ tenantId: ctx.tenantId!, branchIds: idsDosNumeros, to: endDate, professionalId: dinheiroDela })),

    // Ticket médio = o pago pelas clientes ÷ as que pagaram (2026-10-29): o
    // total e o de cada unidade, numa chamada — dinheiro.
    getTicketMedio(doDinheiro),
  ]) : [
    { ...EMPTY_CORE }, { ...EMPTY_CORE }, [], [], [], [], [], [], [], [],
    [], [], { saldos: [], produtos: [] }, [], 0, { total: 0, idades: [], cidades: [], ceps: [] } as Demografia,
    { total: 0, idades: [], cidades: [], ceps: [] } as Demografia, null,
  ]

  // D12 da 13ª simulação: o total de clientes do cabeçalho é SEMPRE o da
  // rede (as ativas): a vendedora que não atende via "0 clientes" com 11 na lista.
  // D10 da 15ª: sem um módulo do núcleo o total não se lê — e sem o dado não
  // se mostra número (princípio 4): nulo, o cabeçalho não diz "0 clientes".
  const totalClientsEver = needsCore ? (await getClientesAtivos({ tenantId: ctx.tenantId! })).total : null

  const todayAppts = (todayApptsRaw ?? []) as AgendamentoDeHoje[]

  // -- KPIs consolidados ---------------------------------------------
  const totalRevenue      = core.revenueCash
  const prevRevenue       = prevCore.revenueCash
  const totalAppointments = core.appointmentsCompleted
  const prevAppointments  = prevCore.appointmentsCompleted
  const newClients        = core.newClients
  const prevClientsCount  = prevCore.newClients

  // Ticket médio = a média de quanto cada CLIENTE gasta (pago ÷ clientes que
  // pagaram; lib/metrics, 2026-10-29). Nulo = nenhuma cliente pagou: "—",
  // não R$ 0,00 (C48 da F68).
  const ticketMedio = ticket?.total.valor ?? null
  const clientesQuePagaram = ticket?.total.clientesQuePagaram ?? 0

  // -- Por unidade ----------------------------------------------------
  // Unidade desativada só entra se teve movimento no período (simulação de 2026-10-20).
  // Conferência 2 (FV-01): na vista pessoal o dinheiro por unidade é o de TODOS; não sai do servidor.
  const branchStats: BranchStat[] = (recorteProprio ? [] : branchMetrics).filter(b => b.isActive || b.revenueCash || b.revenuePending || b.expensesCash || b.appointmentsTotal).map(b => ({
    id:           b.branchId,
    // F72: a desativada diz que é (o selo no nome da linha).
    name:         nomeNaTela({ name: b.branchName, ativa: b.isActive }),
    slug:         b.branchSlug,
    revenue:      b.revenueCash,
    appointments: b.appointmentsCompleted,
    ticketMedio:  ticket?.porUnidade[b.branchId]?.valor ?? 0,
    // D15 da 28ª (TM-02): a conta da coluna — quantas clientes pagaram nesta unidade.
    clientesQuePagaram: ticket?.porUnidade[b.branchId]?.clientesQuePagaram ?? 0,
  }))

  // -- Hoje por unidade -----------------------------------------------
  const todayByBranch: TodayBranchStat[] = branches
    .map(branch => {
      const bToday = todayAppts.filter(a => a.branch_id === branch.id)
      if (bToday.length === 0) return null
      return {
        id:         branch.id,
        name:       nomeNaTela(branch),
        slug:       branch.slug,
        total:      bToday.length,
        scheduled:  bToday.filter(a => a.status === 'SCHEDULED').length,
        confirmed:  bToday.filter(a => a.status === 'CONFIRMED' || a.status === 'ARRIVED').length,
        inProgress: bToday.filter(a => a.status === 'IN_PROGRESS').length,
        completed:  bToday.filter(a => a.status === 'COMPLETED').length,
      }
    })
    .filter(Boolean) as TodayBranchStat[]

  // -- Alertas -------------------------------------------------------
  const pendingPlans: AlertPendingPlan[] = ((pendingPlansRaw ?? []) as unknown as PlanoPendente[]).map(p => ({
    id:         p.id,
    clientName: p.clients?.name ?? 'Cliente',
    branchName: p.branches?.name ?? '—',
    branchSlug: p.branches?.slug ?? '',
    createdAt:  p.created_at,
  }))
  const pendingPlansTotal = await totalDePlanosP

  const allBps = (bpsRaw.saldos ?? []) as unknown as SaldoLido[]

  // A situação de cada saldo pela regra da tela de estoque (J-43): no
  // rendimento, com "No mínimo" separado de "Abaixo do mínimo".
  const comSituacao = allBps.map(b => {
    const saldo = { embalagens: Number(b.current_stock), rendimento: b.current_rendimento != null ? Number(b.current_rendimento) : null, minimo: Number(b.min_stock) }
    const medidas = { unit: b.products?.unit ?? '', consumption_unit: b.products?.consumption_unit ?? null, units_per_package: b.products?.units_per_package ?? null }
    return { b, saldo, medidas, situacao: situacaoDoEstoque(saldo, medidas) }
  })
  // D22 da 31ª: cada linha é um produto numa unidade; o número da lista é o de
  // TODAS as linhas — a página manda só as 20 primeiras, e o número dizia 20.
  // ES-20/ES-30 (a lacuna do D3 da 54ª): com mínimo (o do cadastro conta), e o
  // produto que nunca entrou na unidade (ativa) entra "Sem estoque" — a conta do
  // quadro da unidade (itensDoQuadro), o mínimo "(do cadastro)" incluído.
  const linhasDoEstoqueCritico = itensDoQuadro(linhasDoCritico(
    allBps as unknown as LinhaDoQuadro[],
    bpsRaw.produtos as unknown as Array<ProdutoDoQuadro & { id: string }>,
    branches.filter(b => b.ativa !== false),
  ))
  const totalDoEstoqueCritico = linhasDoEstoqueCritico.length
  const lowStockItems: AlertLowStock[] = linhasDoEstoqueCritico.slice(0, 20)

  // -- Indicador de saúde do estoque --------------------------------
  // Por PRODUTO no recorte, a mesma conta da tela de estoque (D10): sem
  // estoque é nenhum saldo positivo — o negativo e o produto ativo sem
  // nenhuma linha contam.
  const saldosDoProduto = new Map<string, typeof comSituacao>()
  for (const s of comSituacao) {
    const lista = saldosDoProduto.get(s.b.product_id) ?? []
    lista.push(s)
    saldosDoProduto.set(s.b.product_id, lista)
  }
  const { semEstoque: zeroStockCount, baixo: lowStockCount } = contarSituacoes(
    (bpsRaw.produtos as { id: string; unit: string; consumption_unit: string | null; units_per_package: Num | null }[]).map(p => ({
      saldos:  (saldosDoProduto.get(p.id) ?? []).map(s => s.saldo),
      medidas: { unit: p.unit ?? '', consumption_unit: p.consumption_unit, units_per_package: p.units_per_package },
    })),
  )
  const stockStatus: 'critical' | 'warning' | 'healthy' =
    zeroStockCount > 0 ? 'critical' : lowStockCount > 0 ? 'warning' : 'healthy'
  // Despesas do período. Simétrico à receita: só o que foi efetivamente pago
  // (antes a receita exigia is_paid e a despesa não, então o "lucro" misturava
  // caixa de um lado com competência do outro).
  const totalCost = core.expensesCash

  // -- Gráfico de evolução -------------------------------------------
  // Buckets vêm prontos do Postgres, já no fuso do negócio. A soma das barras
  // fecha com o KPI do período — antes as fatias eram remontadas em JS sobre
  // o fuso do servidor e divergiam do total.
  const granularity: 'hour' | 'day' = period === 'today' ? 'hour' : 'day'

  const evolutionData = pontosDaEvolucao(seriesData, { granularidade: granularity, de: startDate, ate: endDate }, await seriesDoResultadoP, fuso)

  // -- Aproveitamento da agenda por unidade ---------------------------
  // Renomeado de "ocupação": o denominador é o total marcado, não a
  // capacidade instalada. É taxa de comparecimento, e o rótulo agora diz isso.
  const branchOccupancy = branchMetrics.filter(b => b.isActive || b.revenueCash || b.revenuePending || b.expensesCash || b.appointmentsTotal).map(b => ({
    // D13 da 35ª (UN-13): o selo da desativada, como o "Por unidade".
    name:         nomeNaTela({ name: b.branchName, ativa: b.isActive }),
    slug:         b.branchSlug,
    completed:    b.appointmentsCompleted,
    cancelled:    b.appointmentsCancelled,
    noShow:       b.appointmentsNoShow,
    total:        b.appointmentsTotal,
    occupancyPct: percent(b.appointmentsCompleted, b.appointmentsTotal) ?? 0,
  })).filter(b => b.total > 0).sort((a, b) => b.occupancyPct - a.occupancyPct)

  // -- Analytics avançados -------------------------------------------
  // Rankings vêm agregados do Postgres. Antes eram montados em JS sobre a
  // lista de atendimentos do período — que o PostgREST cortava em 1000 linhas.
  const barPct = (value: number, max: number) => (max > 0 ? (value / max) * 100 : 0)

  // 1. Top procedimentos por atendimentos
  // O pago no período sem execução nele (concluído antes, pago agora) vem com
  // 0 execuções: fica de fora do ranking que conta.
  const procedureStatsFeitos = procedureStats.filter(p => p.appointments > 0)
  const maxProcCount  = procedureStatsFeitos[0]?.appointments ?? 0
  const topProcedures = procedureStatsFeitos.map(p => ({
    name: p.name, count: p.appointments, pct: barPct(p.appointments, maxProcCount),
  }))

  // 1a. Top procedimentos por receita de serviço
  const byProcRevenue    = procedureStatsDoDinheiro.filter(p => p.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 5)
  const maxProcRevenue   = byProcRevenue[0]?.revenue ?? 0
  const topProceduresByRevenue = byProcRevenue.map(p => ({
    name: p.name, revenue: p.revenue, pct: barPct(p.revenue, maxProcRevenue),
  }))

  // 1b. Recorrência: retornos do mesmo cliente no período
  const topRecurring = [...procedureStatsFeitos]
    .map(p => ({ name: p.name, repeatVisits: p.repeatVisits }))
    .sort((a, b) => b.repeatVisits - a.repeatVisits)

  // 2. Top profissionais por atendimentos
  const professionalStatsFeitos = professionalStats.filter(p => p.appointments > 0)
  const maxProfCount     = professionalStatsFeitos[0]?.appointments ?? 0
  const topProfessionals = professionalStatsFeitos.map(p => ({
    name: p.name, count: p.appointments, pct: barPct(p.appointments, maxProfCount),
  }))

  const byProfRevenue  = professionalStatsDoDinheiro.filter(p => p.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 5)
  const maxProfRevenue = byProfRevenue[0]?.revenue ?? 0
  const topProfessionalsByRevenue = byProfRevenue.map(p => ({
    name: p.name, revenue: p.revenue, pct: barPct(p.revenue, maxProfRevenue),
  }))

  // Comissões por profissional. Quanto cada um ganha é do FINANCEIRO, e de
  // todos: o ranking vivia dentro da seção de equipe, e quem só via a equipe
  // via o de todo mundo. E ordena pela comissão
  // de verdade — antes era o top 5 por atendimentos, reordenado.
  // Na vista pessoal, a comissão das outras não aparece.
  const verComissoesDaEquipe = canFinancial && !recorteProprio
  const rankingDeComissao = verComissoesDaEquipe && needsCore
    ? await getRankingDeComissao({ ...janela, limit: 5 })
    : []
  const maxProfComm = rankingDeComissao[0]?.commission ?? 0
  const topProfessionalsByCommission = rankingDeComissao.map(p => ({
    name: p.name, amount: p.commission, pct: barPct(p.commission, maxProfComm),
  }))

  // 3. Margem por procedimento (lib/metrics: insumos, mão de obra e outros custos).
  const procedureMargins = margensDosProcedimentos ?? []

  // 4. Avaliações — entram com UMA nota, e a linha diz quantas (D11 da 6ª
  // simulação: o mínimo de 3, escondido, deixava "Sem avaliações no período"
  // com as notas gravadas). A conta é de lib/metrics (rankingDasAvaliacoes).
  const avaliacoesDosProfissionais = rankingDasAvaliacoes(professionalStats)
  const avaliacoesDosProcedimentos = rankingDasAvaliacoes(procedureStats)
  const bestRatedPros        = avaliacoesDosProfissionais.melhores
  const worstRatedPros       = avaliacoesDosProfissionais.piores
  const bestRatedProcedures  = avaliacoesDosProcedimentos.melhores
  const worstRatedProcedures = avaliacoesDosProcedimentos.piores

  // 5. Clientes — "Atend." agora é a contagem de atendimentos concluídos, não
  // a de transações financeiras (que inclui venda de produto e parcelas).
  const topClients = clientStats.slice(0, 5).map(c => ({
    id: c.clientId, name: c.name, totalSpent: c.totalSpent, appointmentCount: c.appointments,
  }))

  const byRecurrence   = rankingDaRecorrencia(clientStatsDaAgenda)
  const maxClientCount = byRecurrence[0]?.appointments ?? 0
  const topClientsByRecurrence = byRecurrence.map(c => ({
    name: c.name, count: c.appointments, pct: barPct(c.appointments, maxClientCount),
  }))

  // 8. Distribuição de clientes por faixa etária
  // As faixas vêm contadas do banco (`metrics_demografia`); aqui só a ordem.
  const sortedAgeGroups = demografia.idades
    .map(i => [i.faixa, i.n] as const)
    .sort(([, a], [, b]) => b - a)
  // Percentual sobre o TOTAL de clientes classificados — é a legenda de uma
  // pizza. Antes era sobre o maior grupo, então a maior faixa mostrava sempre
  // 100% e a soma da legenda não fechava em 100%.
  const totalAgeClassified = sortedAgeGroups.reduce((s, [, count]) => s + count, 0)
  const clientAgeGroups = sortedAgeGroups.map(([label, count]) => ({
    label, count, pct: percent(count, totalAgeClassified) ?? 0,
  }))

  // 9. Top 5 cidades por número de clientes
  const maxCityCount  = demografia.cidades[0]?.n ?? 1
  const topClientsByLocation = demografia.cidades.map(c => ({ city: c.cidade, count: c.n, pct: (c.n / maxCityCount) * 100 }))

  // -- Hotmap: dados brutos para geocoding client-side ------------------
  // O geocoding (BrasilAPI + Nominatim) é feito pelo componente HotmapSection
  // no browser para não bloquear o SSR do dashboard.
  const hotmapRawBranches = branches.map(b => ({
    id:      b.id as string,
    // D13 da 35ª (UN-13): o selo da desativada no mapa também.
    name:    nomeNaTela(b),
    slug:    b.slug as string,
    cityKey: [b.city, b.state].filter(Boolean).join(', '),
    // D15: a unidade pelo CEP dela (duas na mesma cidade caíam no mesmo ponto).
    cep:     (b.zip_code as string | null) ?? null,
  }))

  // Clientes e LTV por CEP vêm somados do banco. O LTV é o de
  // `metrics_top_clients` desde sempre — a mesma regra do dinheiro, não uma
  // segunda cópia dela.
  const hotmapRawCepCounts: Record<string, number> = {}
  const hotmapRawCepLtv: Record<string, number> = {}
  // Quantas clientes por CEP: a agenda (as clientes); o LTV: o dinheiro — com o
  // vista pessoal, o que as clientes pagaram pelos atendimentos dela.
  for (const c of demografia.ceps) hotmapRawCepCounts[c.cep] = c.n
  for (const c of demografiaDoDinheiro.ceps) if (c.ltv > 0) hotmapRawCepLtv[c.cep] = c.ltv

  // -- Comercial: funil de leads por estágio + conversão (gate crm) --------
  // O funil vem do banco e inclui os leads da REDE (branch_id null). A rede
  // pode ter mais de um funil, então o gráfico mostra UM: o escolhido em
  // `?funil=`, ou o padrão. Empilhar todos misturaria etapas que não se
  // sucedem — "Novo" de vendas somado com "Novo" de recuperação.
  const funnels = canCrm ? await seedDefaultFunnel(ctx.tenantId!) : []
  const funisAtivos = funnels.filter(f => f.archived_at === null)
  // A30 da 20ª: sem `?funil=`, o padrão vazio cede ao primeiro com oportunidade.
  const lerFunil = (funnelId: string) => getLeadFunnel({
    tenantId: ctx.tenantId!, branchIds: null,
    from: startDate, to: endDate,
    funnelId,
  })
  const { funil: funilAtivo, etapas } = canCrm
    ? await funilDoDashboard({ funis: funisAtivos, pedido: rawFunil, lerFunil, total: e => resumoDoFunil(e).total })
    : { funil: undefined, etapas: null }
  const funnelStages = etapas ?? []

  const leadFunnel     = funnelStages.map(s => ({ name: s.name, count: s.leads }))
  // A conta da conversão é UMA (lib/metrics), a mesma do quadro de Oportunidades (D10).
  const resumoFunil    = resumoDoFunil(funnelStages)
  const leadsTotal     = resumoFunil.total
  const leadsGanhos    = resumoFunil.ganhos
  const conversionRate = resumoFunil.conversaoPct

  // -- Marketing: alcance/gasto (Meta Ads, tempo real) + campanhas (gate marketing) --
  let marketing: {
    connected: boolean; comAnuncios: boolean; spend: number | null; reach: number | null
    activeCampaigns: number; totalCampaigns: number; notifActive: number
  } | null = null
  if (canMarketing) {
    // Anúncios fora do plano ou fora do ar (14/12): o quadro não consulta a Meta nem pede a conexão.
    const comAnuncios = temRecurso(ctx, 'anuncios')
    // C47 (F68): o MESMO período da tela — o mês, 15 dias e o personalizado
    // iam como "últimos 30 dias" —, e o gasto e o alcance da CONTA: o alcance
    // são pessoas únicas, e somar o das campanhas contava a mesma pessoa várias vezes.
    const intervalo = intervaloDosAnuncios(periodInfo, fuso)
    let spend: number | null = null, reach: number | null = null, activeCampaigns = 0, totalCampaigns = 0, connected = false
    try {
      const cfg = comAnuncios ? await getAdsConfig(ctx.tenantId!, 'meta_ads') : null
      if (cfg) {
        connected = true
        const provedor  = resolveAdsProvider(cfg)
        const campaigns = await provedor.getCampaigns(intervalo)
        // Sem o resumo da conta, "—" (não um número somado na tela).
        const resumo = await provedor.getResumoDaConta?.(intervalo).catch(() => null) ?? null
        spend           = resumo?.spend ?? null
        reach           = resumo?.reach ?? null
        activeCampaigns = campaigns.filter(c => c.status === 'ACTIVE').length
        totalCampaigns  = campaigns.length
      }
    } catch { /* integração indisponível → connected=false */ }
    const notifActive = await contar(admin
      .from('notification_campaigns').select('id', { count: 'exact', head: true })
      .eq('tenant_id', ctx.tenantId!).eq('status', 'ACTIVE'), 'contar as campanhas ativas')
    marketing = { connected, comAnuncios, spend, reach, activeCampaigns, totalCampaigns, notifActive }
  }

  // A volta à rede guarda o período e o funil escolhidos.
  const daRede = new URLSearchParams()
  if (rawPeriod) daRede.set('period', rawPeriod)
  if (rawFrom)   daRede.set('from', rawFrom)
  if (rawTo)     daRede.set('to', rawTo)
  if (rawFunil)  daRede.set('funil', rawFunil)
  const hrefDaRede = `/admin/dashboard${daRede.size ? `?${daRede}` : ''}`

  // H3 ("a dona vê tudo, sempre"): o aviso dos atendimentos de dias anteriores
  // ainda abertos e dos agendados sem chegada, das unidades do recorte — só
  // existia no dashboard da unidade. Quem vê a agenda.
  const abertos = canAgenda ? await abertosDeAntes(ctx, branches.map(b => b.id as string)) : SEM_ABERTOS_DE_ANTES
  // "Em andamento" (o Heitor, 25/11): as unidades do recorte juntas, a quem tem a Agenda.
  const emAndamentoAgora = canAgenda ? await lerEmAndamento({ tenantId: ctx.tenantId!, unidades: branchIds, agora: now }) : []

  // A41 da 7ª simulação: o lote que vence em 30 dias, a quem tem o Estoque — a
  // mesma conta do cartão "Validade em 30 dias" do Estoque.
  const lotesVencendo: LoteNoDashboard[] = canStock
    ? (await lotesVencendoDoRecorte(ctx.tenantId!, branchIds)).map(l => {
        const b = branches.find(x => x.id === l.unidadeId)
        return { id: l.id, produto: l.produto, numero: l.numero, validade: l.validade, quantidade: l.quantidade, embalagem: l.embalagem, saldo: l.saldo,
          unidade: branches.length > 1 ? (b?.name as string | undefined) ?? null : null,
          href: '/admin/estoque' + (b?.slug ? '?unidade=' + String(b.slug) : '') }
      })
    : []

  // F7b (H3): o "Reativar clientes" e o "Clientes no mês" só existiam no
  // dashboard da unidade. A cliente é da REDE (o Heitor, 18/11): as sumidas
  // são as da rede inteira (sem visita em nenhuma unidade há 90 dias), com a
  // unidade da última visita, também no ?unidade=.
  const noventaDias = addDaysTZ(now, -90, fuso)
  // A regra é UMA, a do Copilot também (r3-f13-10): getClientesParaReativarDoRecorte.
  const paraReativar = !canClients
    ? { total: 0, comVisita: 0, recentesSemVisita: 0, lista: [] as { id: string; name: string; ultimaVisita: string | null; unidade: string | null; antesDoSistema?: boolean; clienteDesde?: string | null }[] }
    : await getClientesParaReativarDoRecorte({
        tenantId: ctx.tenantId!,
        unidade: branches.length === 1 ? { id: branches[0]!.id as string, name: branches[0]!.name as string } : null,
        desde: noventaDias,
      })
  const quadrosDeClientes = canClients ? (
    <div className="grid-stack-md" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <ClientesDoPeriodo
        titulo="Clientes no período"
        // A10 da 13ª: o quadro diz o seu recorte. "Novos clientes" só na rede (o
        // Heitor, 18/11): no ?unidade= o número não existe, e o quadro fala dos agendamentos dela.
        subtitulo={`${core.newClients === null ? 'Os agendamentos da unidade' : 'Novas clientes e agendamentos da rede'} · ${periodLabel}${contaAteAgora(periodInfo) ? ', até agora' : ''}`}
        ateAgora={contaAteAgora(periodInfo)}
        // A32 da 24ª: sem a Agenda, sem as etapas da agenda (eram zeros).
        etapas={etapasDoQueOCargoVe([
          ...(core.newClients === null ? [] : [{ label: 'Novos clientes', count: core.newClients, color: 'var(--brand)' }]),
          { label: 'Agendamentos',      count: core.appointmentsTotal,     color: 'var(--brand-2)' },
          { label: 'Concluídos',        count: core.appointmentsCompleted, color: 'var(--brand-3)' },
          { label: 'Cancelados/faltas', count: core.appointmentsCancelled + core.appointmentsNoShow, color: 'var(--border)' },
        ], canAgenda)}
      />
      <ReativarClientes
        clientes={paraReativar.lista.map(c => ({
          id: c.id, name: c.name, unidade: c.unidade, antesDoSistema: c.antesDoSistema, clienteDesde: c.clienteDesde,
          // Dias de calendário no fuso do recorte, como a lista de Clientes.
          diasSemVir: diasDesdeAUltimaVisita(c.ultimaVisita, now, fuso),
        }))}
        total={paraReativar.total}
        comVisita={paraReativar.comVisita} recentesSemVisita={paraReativar.recentesSemVisita}
        deQuem={deQuemSaoAsClientes()}
        hrefAgendar="/admin/agenda"
        // A18 da 43ª: o "Ver mais" abre o resto do recorte no próprio quadro (era a lista de Clientes inteira).
        carregarMais={maisClientesParaReativar} unidade={unidadeId}
      />
    </div>
  ) : null

  return (
    <>
      <RealtimeRefresher tables={['financeiro_sinais']} topicos={['agenda', 'estoque']} />
      <AdminDashboardView
        permissions={ctx.permissions}
        semCargo={!!ctx.semCargo}
        fidelidadeLigada={fidelidadeLigada}
        mudaAConfigDaRede={mexeNaConfigDaRede(ctx)}
        quadrosDeClientes={quadrosDeClientes}
        avisoDosAbertos={<>
          <EmAndamentoAgora itens={emAndamentoAgora} agora={now.toISOString()}
            base={can(ctx, 'atendimento', 'VIEW') ? '/admin/agenda' : null} mostrarUnidade={branches.length > 1} />
          <AbertosDeAntes base="/admin/agenda" abertos={abertos.abertos} semChegada={abertos.semChegada} abreNaAgenda={!can(ctx, 'atendimento', 'VIEW')} mostrarUnidade={branches.length > 1} />
          {/* D13 da 9ª: as parcelas vencidas, a quem vê o financeiro inteiro. */}
          {vencidasDoRecorte && <ParcelasVencidas vencidas={vencidasDoRecorte}
            href={`/admin/financeiro?aba=a-receber&aberto=vencidas${unidadeId ? `&unidade=${unidadeId}` : ''}#movimentacoes`} />}
        </>}
        // D8 da 48ª: os avisos acima contam no "Tudo em ordem".
        avisosDoTopo={{
          parcelasVencidas: vencidasDoRecorte?.quantidade ?? 0,
          abertosDeAntes: abertos.abertos.total, semChegada: abertos.semChegada.total,
        }}
        userName={ctx.userName}
        leadFunnel={leadFunnel}
        funnels={funisAtivos.map(f => ({ id: f.id, name: f.name }))}
        activeFunnelId={funilAtivo?.id ?? ''}
        leadsTotal={leadsTotal}
        leadsGanhos={leadsGanhos}
        conversionRate={conversionRate}
        funilTemGanho={resumoFunil.temGanho}
        marketing={marketing}
        monthLabel={periodLabel}
        currentPeriod={selectorPeriod}
        // A7 da 54ª: o lado do "vs" diz o período com que se compara.
        comparadoCom={rotuloDoAnterior(periodInfo, fuso, now)}
        fusoDoRecorte={fuso}
        customFrom={rawFrom}
        customTo={rawTo}
        granularity={granularity}
        veDinheiro={veDinheiro}
        totalRevenue={veDinheiro ? totalRevenue : 0}
        totalCost={veDinheiro ? totalCost : 0}
        totalAppointments={totalAppointments}
        newClients={newClients}
        // R61 (o Heitor, 30/11): o ticket vai também a quem não tem o Financeiro, como nos Relatórios.
        ticketMedio={ticketMedio}
        clientesQuePagaram={clientesQuePagaram}
        totalClientsEver={totalClientsEver}
        branchCount={branches.length}
        // Recortada a uma unidade, os quadros "por unidade" saem como na
        // clínica de uma unidade só — e o título diz qual.
        umaUnidade={umaUnidade || !!unidadeRecortada}
        unidadeRecortada={unidadeRecortada}
        recorteDesativado={recorteDesativado}
        hrefDaRede={hrefDaRede}
        prevRevenue={veDinheiro ? prevRevenue : 0}
        prevAppointments={prevAppointments}
        prevNewClients={prevClientsCount ?? 0}
        branchStats={veDinheiro ? branchStats : []}
        todayTotal={todayAppts.length}
        todayByBranch={todayByBranch}
        pendingPlans={pendingPlans}
        pendingPlansTotal={pendingPlansTotal}
        lowStockItems={lowStockItems}
        totalDoEstoqueCritico={totalDoEstoqueCritico}
        lotesVencendo={lotesVencendo}
        agora={new Date().toISOString()}
        stockStatus={stockStatus}
        zeroStockCount={zeroStockCount}
        lowStockCount={lowStockCount}
        stockTurnover={stockTurnover}
        evolutionData={veDinheiro ? evolutionData : []}
        branchOccupancy={branchOccupancy}
        topProcedures={topProcedures}
        topProceduresByRevenue={veDinheiro ? topProceduresByRevenue : []}
        topRecurring={topRecurring}
        topProfessionals={topProfessionals}
        topProfessionalsByRevenue={veDinheiro ? topProfessionalsByRevenue : []}
        topProfessionalsByCommission={topProfessionalsByCommission}
        verComissoesDaEquipe={verComissoesDaEquipe}
        recorteProprio={recorteProprio}
        procedureMargins={veDinheiro ? procedureMargins : []}

        bestRatedPros={bestRatedPros}
        worstRatedPros={worstRatedPros}
        bestRatedProcedures={bestRatedProcedures}
        worstRatedProcedures={worstRatedProcedures}
        topClients={veDinheiro ? topClients : []}
        topClientsByRecurrence={topClientsByRecurrence}
        clientAgeGroups={clientAgeGroups}
        topClientsByLocation={topClientsByLocation}
        hotmapRawBranches={hotmapRawBranches}
        hotmapRawCepCounts={hotmapRawCepCounts}
        hotmapRawCepLtv={veDinheiro ? hotmapRawCepLtv : {}}
      />
    </>
  )
}

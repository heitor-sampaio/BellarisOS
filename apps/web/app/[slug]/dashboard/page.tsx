import Link from 'next/link'
import { unidadesParaLer } from '@/lib/unidades/da-tela'
import { Dica } from '@/components/shared/dica'
import { DEFINICOES } from '@/lib/metrics/definicoes'
import { baseDaOcupacao, descontosDaOcupacao, foraSemOQueOcupaAqui, minutosAgendadosNoPeriodo } from '@/lib/metrics/ocupacao'
import { aindaHojeNaAgenda, agendaDoPeriodo } from '@/lib/metrics/agenda-do-dia'
import { podemOcuparDesde } from '@/lib/appointments/core'
import { lerEmAndamento } from '@/lib/agenda/ler-em-andamento'
import { EmAndamentoAgora } from '@/components/shared/em-andamento-agora'
import { NotaDoFuso } from '@/components/shared/fuso'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { notFound, redirect } from 'next/navigation'
import { capacidadeEmMinutos, normalizarHorario, type BlocoOcupado } from '@/lib/agenda/horario'
import { blocosDosBloqueios } from '@/lib/agenda/horario-livre'
import { bloqueiosDoPeriodo } from '@/lib/agenda/bloqueios'
import { alcancaUnidade, can, temRecurso } from '@/lib/auth'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedBranchBySlug, filtroDeQuemAtendeNaUnidade } from '@/lib/cached-queries'
import { ALL_MODULES, MODULE_LABELS } from '@/lib/permissions'
import type { AppModule } from '@estetica-os/types'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { RevenueBarChart } from '@/components/branch/revenue-bar-chart'
import { DashboardEmptyState } from '@/components/shared/dashboard-empty-state'
import { format } from 'date-fns'
import { diasDesdeAUltimaVisita } from '@/lib/clientes/ultima-visita'
import { ptBR } from 'date-fns/locale'
import { getClientesParaReativarDoRecorte } from '@/lib/metrics/unidade'
import { maisClientesParaReativar } from '@/actions/reativar-clientes'
import { startOfDayTZ, endOfDayTZ, addDaysTZ, naParede } from '@/lib/datetime'
import { fusoDaUnidade, fusoDaRede, fusosDasUnidades } from '@/lib/unidades/fuso-da-unidade'
import { horaNaUnidadeDele } from '@/lib/unidades/hora-da-unidade'
import {
  resolvePeriod, rotuloDoAnterior, delta, occupancyPct,
  getCore, getSeries, getTopProcedures, getTicketMedio, EMPTY_CORE,
} from '@/lib/metrics'
import { recortePessoal, unidadesDoQueEDela, nomesDasUnidades } from '@/lib/metrics/escopo'
import { totaisDoResumoDasComissoes } from '@/lib/metrics/comissoes'
import { inicioDosMeses, mesesDoFaturamento, variacaoDoSemestre } from '@/lib/metrics/evolucao'
import { configDeComissaoDaRede, resumoDasComissoes } from '@/lib/comissoes/leitura'
import { unidadesDasMinhasComissoes } from '@/lib/comissoes/unidades-das-minhas'
import { periodosRecentes } from '@/lib/comissoes/periodo'
import { getCoreDosModulos } from '@/lib/metrics/dos-modulos'
import { ChevronRight, ClipboardList } from 'lucide-react'
import { ler, lerTodas, contar } from '@/lib/db'
import { abertosDeAntes, SEM_ABERTOS_DE_ANTES } from '@/lib/metrics/abertos-de-antes'
import { AbertosDeAntes } from '@/components/branch/abertos-de-antes'
import { ParcelasVencidas } from '@/components/shared/parcelas-vencidas'
import { getAReceberVencido } from '@/lib/metrics/vencidas'
import { LotesVencendo } from '@/components/shared/lotes-vencendo'
import { EstoqueAbaixoDoMinimo } from '@/components/shared/estoque-abaixo-do-minimo'
import { itensAbaixoDoMinimo } from '@/lib/estoque/abaixo-do-minimo'
import { lotesVencendoDoRecorte } from '@/lib/estoque/lotes'
import { etapasDoQueOCargoVe } from '@/lib/dashboard/etapas-do-ciclo'
import { AvatarDaCliente as Avatar, ClientesDoPeriodo, ReativarClientes, deQuemSaoAsClientes } from '@/components/shared/quadros-de-clientes'
import { ROTULO_DO_STATUS } from '@/lib/agenda/rotulo-do-status'

// O avatar da cliente é o dos quadros de clientes (um desenho só, F7b).

// --- Status chips -------------------------------------------------
const STATUS_STYLE: Record<string, { label: string; bg: string; color: string }> = {
  SCHEDULED:   { label: ROTULO_DO_STATUS.SCHEDULED, bg: 'var(--bg-app)',      color: 'var(--text-muted)' },
  CONFIRMED:   { label: 'Confirmado',  bg: 'var(--brand-soft)',  color: 'var(--brand)'      },
  ARRIVED:     { label: 'Check-in',    bg: 'var(--success-soft)', color: 'var(--success)'    },
  IN_PROGRESS: { label: 'Em atend.',   bg: 'var(--warning-soft)',color: 'var(--warning)'    },
  COMPLETED:   { label: 'Concluído',   bg: 'var(--success-soft)',color: 'var(--success)'    },
  CANCELLED:   { label: 'Cancelado',   bg: 'var(--bg-app)',      color: 'var(--text-faint)' },
  NO_SHOW:     { label: 'Não veio',    bg: 'var(--bg-app)',      color: 'var(--text-faint)' },
}
function StatusChip({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.SCHEDULED!
  return (
    <span style={{
      display: 'inline-block', padding: '3px 9px',
      borderRadius: 99, fontSize: 'var(--text-overline)', fontWeight: 700, whiteSpace: 'nowrap',
      background: s.bg, color: s.color,
      border: status === 'SCHEDULED' ? '1px solid var(--border)' : 'none',
    }}>
      {s.label}
    </span>
  )
}

// A7 da 30ª (princípio 3): com os centavos — as comissões de R$ 192,50 apareciam
// como "R$ 193 lançados". O dashboard da rede já os mostra.
function formatBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

// -----------------------------------------------------------------
export default async function BranchDashboardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const ctx      = await portalDaUnidade(slug)

  // O dashboard é a única tela da unidade sem `assertPermission` — de
  // propósito: toda a equipe o vê, até o cargo que não abre mais nada. Mas o
  // layout de `[slug]` deixa o CLIENTE passar (é por ele que se chega ao
  // portal do cliente), e aqui o cliente chegava: a página quebrava no
  // `tenantId` nulo em vez de mandá-lo embora. Não vazava nada — por acidente.
  if (ctx.isClient) redirect(`/${slug}/cliente`)

  const branch = await getCachedBranchBySlug(slug, ctx.tenantId!)
  if (!branch) notFound()
  // A unidade tem de ser uma das da pessoa (CLAUDE.md §6: layout e página
  // renderizam em paralelo — o redirect do layout decide a resposta, mas as
  // consultas desta página rodavam mesmo assim, com o cliente de serviço).
  if (!alcancaUnidade(ctx, branch.id)) redirect('/')

  const branchId = branch.id
  const now = new Date()
  // O relógio da unidade (F62): o "hoje", o mês e os 6 meses saem nele.
  const fuso = await fusoDaUnidade(ctx.tenantId, branchId)
  // D3 da 26ª: o dela em OUTRA unidade, na "Agenda de hoje", diz a hora no relógio de lá.
  const fusos = await fusosDasUnidades(ctx.tenantId)
  const admin = createAdminClient()

  const perm = ctx.permissions
  const canFinancial  = perm.financial  !== 'NONE'
  const canAgenda     = perm.agenda     !== 'NONE'
  const canProcedures = perm.procedures !== 'NONE'
  const canClients    = perm.clients    !== 'NONE'
  const canCheckout   = canProcedures
  // A vista pessoal (lib/metrics/escopo; sem o "só os meus", 2026-11-23):
  // quem tem o módulo vê os números da unidade; quem ATENDE sem a Agenda vê os
  // "Meus agendamentos hoje" e os "Meus atendimentos", e sem o Financeiro, o
  // "Meu faturamento" e as "Minhas comissões". Os quadros de outro módulo que
  // ela tem (Procedimentos, Clientes) são os da unidade.
  const recorte = recortePessoal(ctx)
  const proId = recorte.agenda
  const dinheiroDela = recorte.financeiro
  const professionalOnly = proId !== null
  const mostraAgenda   = canAgenda || professionalOnly
  const mostraDinheiro = canFinancial || dinheiroDela !== null
  // D10 da 13ª simulação: o "Meus…" é o que é DELA em todas as unidades em que
  // atende (como a Minha agenda e "Minhas comissões") — não só o desta. Só as
  // unidades de LEITURA (F72: a desativada em que ainda há o que é dela — a
  // comissão a receber, o horário marcado — conta); a do endereço vem primeiro.
  const ativasDaRede = await unidadesParaLer(ctx.tenantId!)
  const nomeDaUnidade = new Map(ativasDaRede.map(b => [b.id, b.name]))
  const soAsAtivas = (ids: string[]) => ids.filter(id => id === branchId || nomeDaUnidade.has(id))
  const unidadesDaAgenda   = soAsAtivas(unidadesDoQueEDela(ctx, branchId, 'agenda'))
  const unidadesDoDinheiro = soAsAtivas(unidadesDoQueEDela(ctx, branchId, 'financial'))
  /** " · nas 2 unidades", quando o número dela soma mais de uma. */
  const nasUnidades = (ids: string[]) => (ids.length > 1 ? ` · nas ${ids.length} unidades` : '')

  const hasAnyWidget = mostraDinheiro || mostraAgenda || canProcedures || canClients

  // Janelas no fuso do negócio. Antes eram montadas no fuso do processo (UTC
  // em produção), então "hoje" e "este mês" começavam 3h cedo demais.
  const period     = resolvePeriod('month', undefined, undefined, now, fuso)
  const todayStart = startOfDayTZ(now, fuso)
  const todayEnd   = endOfDayTZ(now, fuso)
  const sixMonthsAgo = inicioDosMeses(now, fuso, unidadesDoDinheiro.map(id => fusos[id] ?? fuso))
  const thirtyDaysAgo = addDaysTZ(now, -30, fuso)
  const ninetyDaysAgo = addDaysTZ(now, -90, fuso)

  // O mês até agora; o núcleo junta o dinheiro de um recorte e a agenda do outro.
  const janela = { tenantId: ctx.tenantId!, branchIds: [branchId], from: period.from, to: period.to }
  const doDinheiro = { ...janela, branchIds: unidadesDoDinheiro, professionalId: dinheiroDela }

  const [
    core,
    prevCore,
    monthSeries,
    pendingCheckouts,
    todayAppts,
    profissionaisDaUnidade,
    procedureStats,
    paraReativar,
    ticket,
  ] = await Promise.all([
    // O núcleo é uma chamada só, agregada no Postgres: receita, atendimentos,
    // novos clientes e comissões saem coerentes entre si por construção.
    (mostraDinheiro || mostraAgenda || canClients)
      ? getCoreDosModulos({ ...janela, recorte, unidadesDaAgenda, unidadesDoDinheiro })
      : Promise.resolve({ ...EMPTY_CORE }),

    // O anterior só serve à variação do FATURAMENTO: o recorte do dinheiro.
    mostraDinheiro
      ? getCore({ ...doDinheiro, from: period.prevFrom, to: period.prevTo })
      : Promise.resolve({ ...EMPTY_CORE }),

    mostraDinheiro
      ? getSeries({
          tenantId: ctx.tenantId!, branchIds: unidadesDoDinheiro,
          from: sixMonthsAgo, to: period.to, granularity: 'month', professionalId: dinheiroDela,
        })
      : Promise.resolve([]),

    canCheckout
      ? (() => {
          const q = admin.from('treatment_plans').select('id', { count: 'exact', head: true })
            .eq('branch_id', branchId).eq('status', 'PROPOSED')
          return contar(q, 'contar os planos a receber')
        })()
      : Promise.resolve(0),

    // Agenda do dia: a lista em si, não uma agregação. Quem se sobrepõe ao dia,
    // de qualquer duração (`podemOcuparDesde`, 25/11): o atendimento longo que
    // começou ontem também acontece hoje. Em páginas: o "de qualquer duração"
    // traz os longos de antes, e nada se corta calado.
    mostraAgenda
      ? lerTodas((de, ate) => {
          let q = admin.from('appointments')
            .select('id, client_id, branch_id, professional_id, scheduled_at, duration_min, status, completed_at, price, clients(name), procedures(name), users!appointments_professional_id_fkey(name)')
            // "Meus agendamentos hoje": os dela nas unidades em que atende (D10).
            .in('branch_id', unidadesDaAgenda)
            .or(podemOcuparDesde(todayStart.getTime()))
            .lte('scheduled_at', todayEnd.toISOString())
          if (proId) q = q.eq('professional_id', proId)
          return q.order('scheduled_at').order('id').range(de, ate)
        }, 'carregar a agenda do dia')
      : Promise.resolve([]),

    canAgenda
      // Os profissionais e o horário de cada um: a capacidade da ocupação.
      ? ler(admin.from('users').select('id, name, horario')
          // Os da unidade e os da rede, que atendem em todas (D1, 2026-10-28).
          .eq('tenant_id', ctx.tenantId!).or(filtroDeQuemAtendeNaUnidade(branchId))
          .eq('provides_services', true).eq('is_active', true), 'carregar os profissionais')
      : Promise.resolve([]),

    canProcedures
      ? getTopProcedures({
          tenantId: ctx.tenantId!, branchIds: [branchId],
          from: thirtyDaysAgo, to: now, limit: 4,
        })
      : Promise.resolve([]),

    // Sem visita há 90 dias: o total e os três há mais tempo sem vir, contados
    // no banco. Eram três selects sem limite (clientes, visitas e todos os
    // atendimentos dos inativos) somados aqui — cortavam em 1000 (§13.1).
    // r2-ind-03 (o Heitor: "na clínica de uma unidade, a clínica e a unidade
    // são a mesma coisa"): com UMA unidade, todas as clientes ativas da
    // clínica.
    // A regra é UMA, a do /admin e a do Copilot também (r3-f13-10).
    canClients
      ? getClientesParaReativarDoRecorte({
          tenantId: ctx.tenantId!, unidade: { id: branchId, name: branch.name }, desde: ninetyDaysAgo,
        })
      : Promise.resolve({ total: 0, lista: [], comVisita: 0, recentesSemVisita: 0 }),

    // Ticket médio = o pago pelas clientes ÷ as que pagaram (2026-10-29). Vai a
    // toda fileira de cartões, como nos Relatórios (R61, o Heitor, 30/11); na
    // vista pessoal do dinheiro, o dela.
    (mostraDinheiro || mostraAgenda)
      ? getTicketMedio(doDinheiro)
      : Promise.resolve(null),
  ])

  // Na vista pessoal do dinheiro, o destaque é "Minhas comissões" (A52 da 6ª
  // simulação): a comissão a pagar do período de fechamento da rede — o MESMO
  // número da tela de comissões (resumoDasComissoes).
  const minhasComissoes = dinheiroDela && temRecurso(ctx, 'comissoes')
    ? await (async () => {
        const config = await configDeComissaoDaRede(ctx.tenantId!)
        const periodo = periodosRecentes(config.periodo, now, 1, await fusoDaRede(ctx.tenantId))[0]!
        // As mesmas unidades das Minhas comissões (D1 da 44ª): toda unidade de
        // leitura da rede com comissão dela, inclusive a desativada de onde saiu.
        const unidadesDasComissoes = (await unidadesDasMinhasComissoes({
          tenantId: ctx.tenantId!, profissionalId: dinheiroDela, lidas: ativasDaRede,
          jaDela: id => unidadesDoDinheiro.includes(id), primeira: branchId,
        })).map(u => u.id)
        const linhas = await resumoDasComissoes({
          tenantId: ctx.tenantId!, branchIds: unidadesDasComissoes, inicio: periodo.inicio, fim: periodo.fim, profissionalId: dinheiroDela,
        })
        const totais = totaisDoResumoDasComissoes(linhas)
        return { periodo: periodo.rotulo, aPagar: totais.aPagar, lancado: totais.liberado, unidades: unidadesDasComissoes }
      })()
    : null

  // -- KPIs ------------------------------------------------------
  const monthRevenue       = core.revenueCash
  const monthCompletedCount = core.appointmentsCompleted
  const rawDelta           = delta(monthRevenue, prevCore.revenueCash)
  const revDelta           = rawDelta
    ? { value: rawDelta.value.toFixed(1).replace('.', ','), up: rawDelta.up }
    : null

  // Ticket médio = a média de quanto cada CLIENTE gasta: o pago pelas clientes
  // no mês ÷ as clientes que pagaram (decisão do Heitor, 2026-10-29; lib/metrics).
  // Entra tudo que ela pagou — atendimento, pacote, plano, pré-pago.
  const avgTicket = ticket?.total.valor ?? 0
  const clientesQuePagaram = ticket?.total.clientesQuePagaram ?? 0

  // A leitura traz também o que começou antes e pode ocupar hoje (25/11). Os
  // NÚMEROS do topo ("Agendamentos hoje", "aguardando", "ainda hoje") contam
  // pelo dia de início, como sempre; a LISTA é o que acontece hoje
  // (`agendaDoPeriodo`: o que continua de ontem entra, com o início real); e
  // a ocupação, o que cada um ocupa HOJE (o trecho de hoje, lib/metrics).
  const lidos         = (todayAppts ?? []) as unknown as {
    id: string; branch_id: string; professional_id: string | null; scheduled_at: string; duration_min: number | null; status: string; completed_at: string | null
    clients: unknown; procedures: unknown
  }[]
  const comecamHoje   = lidos.filter(a => new Date(a.scheduled_at).getTime() >= todayStart.getTime())
  const validToday    = comecamHoje.filter(a => !['CANCELLED', 'NO_SHOW'].includes(a.status))
  const aindaHoje     = aindaHojeNaAgenda(comecamHoje, now)
  const todayCount    = validToday.length
  const awaitingCount = validToday.filter(a => a.status === 'SCHEDULED').length
  const agendaDeHoje  = agendaDoPeriodo(lidos, todayStart, todayEnd).filter(a => !['CANCELLED', 'NO_SHOW'].includes(a.status))
  // "Em andamento" no topo da Agenda de hoje (o Heitor, 25/11): a regra única
  // (lib/agenda/em-andamento), nas unidades da agenda da tela; na vista pessoal, só os dela.
  const emAndamentoAgora = mostraAgenda
    ? await lerEmAndamento({ tenantId: ctx.tenantId!, unidades: unidadesDaAgenda, profissional: proId, agora: now })
    : []
  // Com quem atende (o Heitor, 17/12, fora da lista): os dela que se sobrepõem contam a sobreposição uma vez.
  const ocupamAqui    = lidos.map(a => ({ start: a.scheduled_at, durationMin: a.duration_min ?? 0, status: a.status, completedAt: a.completed_at, profissionalId: a.professional_id }))
  const scheduledMin  = minutosAgendadosNoPeriodo(ocupamAqui, todayStart, todayEnd)

  // Capacidade do DIA (a agenda mostrada é a de hoje), não do mês.
  // A capacidade do DIA (a agenda mostrada é a de hoje), pelo HORÁRIO da
  // unidade e de cada profissional — a mesma conta da agenda (lib/agenda/horario).
  const professionalsCount = (profissionaisDaUnidade ?? []).length
  const profissionais = (profissionaisDaUnidade ?? []) as { id: string; name: string; horario: unknown }[]
  // O que eles têm agendado HOJE em outra unidade (o da rede atende em todas —
  // D1) sai da capacidade daqui (decisão do Heitor, 2026-10-28). Quem se
  // sobrepõe a hoje, de qualquer duração (25/11: era "desde a véspera", e o de
  // mais de 24 h lá fora não saía da capacidade daqui).
  const ocupadoFora: Record<string, BlocoOcupado[]> = {}
  if (profissionais.length) {
    const fora = await lerTodas((de, ate) => admin.from('appointments')
      .select('professional_id, scheduled_at, duration_min, branch_id')
      .in('professional_id', profissionais.map(p => p.id))
      .neq('branch_id', branchId)
      .not('status', 'in', '("CANCELLED","NO_SHOW")')
      .or(podemOcuparDesde(todayStart.getTime()))
      .lte('scheduled_at', todayEnd.toISOString())
      .order('scheduled_at').order('id').range(de, ate), 'carregar a agenda dos profissionais nas outras unidades')
    // A unidade de cada um (A9 da 13ª): a base da ocupação diz onde ela está.
    const nomes = (fora ?? []).length
      ? new Map(((await ler(admin.from('branches').select('id, name').eq('tenant_id', ctx.tenantId!), 'ler as unidades da rede')) ?? []).map(b => [b.id as string, b.name as string]))
      : new Map<string, string>()
    for (const a of (fora ?? []) as { professional_id: string; scheduled_at: string; duration_min: number; branch_id: string }[]) {
      // A13 da 16ª: a agenda de uma unidade fora do alcance não se cita pelo nome.
      (ocupadoFora[a.professional_id] ??= []).push({ inicio: a.scheduled_at, minutos: a.duration_min, onde: alcancaUnidade(ctx, a.branch_id) ? (nomes.get(a.branch_id) ?? 'outra unidade') : 'outra unidade' })
    }
    // O tempo BLOQUEADO de cada uma (D15 da 8ª simulação) também sai da
    // capacidade: "430 min de 4.230 min disponíveis" contava as 23 h e meia da
    // Iara bloqueada. Os blocos se fundem com os de fora (nada conta duas vezes).
    const bloqueios = await bloqueiosDoPeriodo(ctx.tenantId!, {
      de: todayStart.toISOString(), ate: todayEnd.toISOString(), profissionais: profissionais.map(p => p.id),
    }, admin)
    for (const p of profissionais) {
      const dela = blocosDosBloqueios(bloqueios.filter(b => b.professionalId === p.id))
      if (dela.length) (ocupadoFora[p.id] ??= []).push(...dela)
    }
  }
  const horarios = {
    unidade:       normalizarHorario((await ler(admin.from('branches').select('horario').eq('id', branchId).maybeSingle(), 'buscar o horário da unidade') as { horario?: unknown } | null)?.horario),
    profissionais: profissionais.map(p => normalizarHorario(p.horario)),
    // O de fora e o bloqueio que caem sobre um agendamento dela AQUI não saem da
    // capacidade: a hora já conta nos minutos agendados (o Heitor, 17/12, fora da lista).
    ocupadoFora:   profissionais.map(p => foraSemOQueOcupaAqui(ocupadoFora[p.id] ?? [], ocupamAqui.filter(a => a.profissionalId === p.id))),
  }
  const capacityMin = capacidadeEmMinutos(horarios.unidade, horarios.profissionais, todayStart, todayEnd, horarios.ocupadoFora, fuso)
  // A9 da 13ª: o que saiu da capacidade de hoje (a outra unidade, o bloqueio), dito na base.
  const descontosDoDia = descontosDaOcupacao(horarios.unidade,
    profissionais.map((p, i) => ({ nome: p.name, horario: horarios.profissionais[i] ?? null, blocos: horarios.ocupadoFora[i] ?? [] })), todayStart, todayEnd, fuso)
  // C48 (F68): dia sem capacidade (ninguém atende hoje) não tem ocupação — "—", não 0%.
  const occupancy   = occupancyPct(scheduledMin, horarios, todayStart, todayEnd, fuso)

  // -- Gráfico dos últimos 6 meses -------------------------------
  const chartData = mesesDoFaturamento(monthSeries, now, fuso)
  // A variação do semestre: o último mês FECHADO contra o primeiro, com os
  // meses no selo (C46 da F68; a conta é de lib/metrics).
  const semestre = variacaoDoSemestre(chartData)

  // -- Top procedimentos -----------------------------------------
  // O pago sem execução no período vem com 0 (D3 da 5ª): não é "realizado".
  const topProcs = procedureStats.filter(p => p.appointments > 0).map(p => ({ name: p.name, count: p.appointments }))
  const maxProc  = topProcs[0]?.count ?? 1

  // -- Funil ------------------------------------------------------
  // Todas as etapas no mesmo recorte (o mês) e no mesmo universo. Antes o
  // funil misturava "novos no mês" com "agendados hoje", e a barra usava
  // "novos clientes" como base — o que estourava 100%.
  // "Clientes no mês" conta até AGORA (revisto pelo Heitor, 2026-10-29): o que
  // está agendado ainda não aconteceu, e não se sabe se vai. É o núcleo do mês
  // até agora, o mesmo dos cartões. De 2026-10-28 a 10-29 fechava no fim do
  // mês (D12), com os horários de mais tarde e o cancelado de amanhã.
  // O quadro é do módulo Clientes: na vista pessoal da agenda (os cartões com
  // o núcleo dela), ele pede o da unidade.
  const doQuadro = canClients && professionalOnly ? await getCore(janela) : core
  // DB-01 (VP-01; o Heitor, 23/11: "as vistas pessoais resolvem"): quem atende
  // sem a Agenda vê as etapas da Agenda com os números DELA (o núcleo dela).
  const agendaDoQuadro = professionalOnly ? core : doQuadro
  const funnel = [
    // "Novos clientes" só na rede (o Heitor, 18/11: "o cliente é da rede"): na
    // unidade da rede de duas ou mais o número não existe (nulo) e a etapa sai.
    ...(doQuadro.newClients === null ? [] : [{ label: 'Novos clientes', count: doQuadro.newClients, color: 'var(--brand)' }]),
    // A12 da 16ª: a conta é até agora; a etapa diz também os de hoje que ainda vêm.
    { label: 'Agendamentos',      count: agendaDoQuadro.appointmentsTotal,     color: 'var(--brand-2)',
      nota: aindaHoje > 0 ? `${aindaHoje} ainda hoje` : undefined },
    { label: 'Concluídos',        count: agendaDoQuadro.appointmentsCompleted, color: 'var(--brand-3)' },
    { label: 'Cancelados/faltas', count: agendaDoQuadro.appointmentsCancelled + agendaDoQuadro.appointmentsNoShow, color: 'var(--border)' },
  ]

  // -- Reativar clientes -----------------------------------------
  // A ordem (quem há mais tempo sem vir primeiro; quem nunca veio no fim) vem
  // do banco; aqui só os dias para o rótulo — de calendário, no fuso da
  // unidade, como a "Última visita" da lista de Clientes.
  const toReactivate = paraReativar.lista.map(c => ({
    ...c,
    daysSince: diasDesdeAUltimaVisita(c.ultimaVisita, now, fuso),
  }))
  const inactiveCount = paraReativar.total

  // Atalhos para o estado vazio (módulos que o cargo acessa)
  const BRANCH_ROUTES: Partial<Record<AppModule, string>> = {
    agenda:     `/${slug}/agenda`,
    clients:    `/${slug}/clients`,
    financial:  `/${slug}/financeiro`,
    procedures: `/${slug}/procedures`,
    stock:      `/${slug}/estoque`,
    crm:        `/${slug}/oportunidades`,
    team:       `/${slug}/team`,
    // A da 74ª: quem só tem os Relatórios ganha o atalho (era "sem acesso").
    reports:    `/${slug}/reports`,
  }
  const shortcuts = ALL_MODULES
    .filter(m => BRANCH_ROUTES[m] && perm[m] !== 'NONE')
    .map(m => ({ label: MODULE_LABELS[m], href: BRANCH_ROUTES[m]! }))

  // Os atendimentos de dias anteriores ainda abertos (J-32): quem vê a agenda.
  const abertos = canAgenda ? await abertosDeAntes(ctx, branchId, now) : SEM_ABERTOS_DE_ANTES

  // A41 da 7ª simulação: o lote que vence em 30 dias, a quem tem o Estoque — a
  // mesma conta do cartão "Validade em 30 dias" do Estoque.
  const lotesVencendo = perm.stock !== 'NONE'
    ? (await lotesVencendoDoRecorte(ctx.tenantId!, [branchId], 30, now)).map(l => ({
        id: l.id, produto: l.produto, numero: l.numero, validade: l.validade, quantidade: l.quantidade, embalagem: l.embalagem, saldo: l.saldo,
        href: `/${slug}/estoque`,
      }))
    : []

  // A39 da 10ª: o que está no mínimo ou abaixo, a quem tem o Estoque (a régua da tela de estoque).
  const abaixoDoMinimo = perm.stock !== 'NONE' ? await itensAbaixoDoMinimo([branchId]) : []

  // D13 da 9ª: as parcelas vencidas da unidade, a quem vê o Financeiro.
  const vencidas = canFinancial
    ? (await getAReceberVencido({ tenantId: ctx.tenantId!, branchIds: [branchId] })).total
    : null

  // -------------------------------------------------------------
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <RealtimeRefresher tables={['financeiro_sinais']} topicos={['agenda', 'clientes']} />

      {/* -- Row 0: Header --------------------------------------- */}
      <div>
        <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
          Dashboard
        </h1>
        <p data-tour="dashboard-periodo" style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 3 }}>
          {branch.name} · {format(naParede(now, fuso), "EEE, dd 'de' MMM yyyy", { locale: ptBR })}
          {/* A1 da 44ª (FU-04): fora de Brasília, o relógio das horas da tela. */}
          <NotaDoFuso fuso={fuso} prefixo=" · " />
        </p>
      </div>

      {/* D1 da 78ª (CG-26, a D6 da 75ª): quem está sem cargo vê o aviso também ao lado dos números da vista pessoal. */}
      {(!hasAnyWidget || ctx.semCargo) && <DashboardEmptyState userName={ctx.userName} shortcuts={shortcuts}
        semCargo={!!ctx.semCargo} semAcesso={ALL_MODULES.every(m => perm[m] === 'NONE')} />}

      <AbertosDeAntes base={`/${slug}/agenda`} abertos={abertos.abertos} semChegada={abertos.semChegada} relogioDaTela={fuso} abreNaAgenda={!can(ctx, 'atendimento', 'VIEW')} />

      {vencidas && <ParcelasVencidas vencidas={vencidas} href={`/${slug}/financeiro?aba=a-receber&aberto=vencidas#lancamentos`} />}

      {/* Os lotes que vencem em 30 dias (A41 da 7ª), a quem tem o Estoque. */}
      <LotesVencendo lotes={lotesVencendo} agora={now.toISOString()} fuso={fuso} />

      {/* A39 da 10ª: o mínimo também no dashboard da unidade, a quem tem o Estoque. */}
      <EstoqueAbaixoDoMinimo itens={abaixoDoMinimo} href={`/${slug}/estoque`} />

      {/* -- Checkout pendente ----------------------------------- */}
      {canCheckout && (pendingCheckouts ?? 0) > 0 && (
        <Link href={`/${slug}/checkout`} style={{ textDecoration: 'none' }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 14,
            padding: '14px 20px', borderRadius: 'var(--radius-card-token)',
            background: 'var(--brand-soft)', border: '1.5px solid var(--brand)',
          }}>
            <div style={{
              width: 36, height: 36, borderRadius: '50%',
              background: 'var(--brand)', flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: 'var(--shadow-brand-btn)',
            }}>
              <ClipboardList size={16} color="var(--surface)" />
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--brand)', letterSpacing: '-0.01em' }}>
                {pendingCheckouts} {(pendingCheckouts ?? 0) !== 1 ? 'planos propostos' : 'plano proposto'} — a cliente vai pensar
              </p>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--brand)', opacity: 0.75, marginTop: 2 }}>
                Veja os planos de tratamento que esperam a decisão da cliente
              </p>
            </div>
            <ChevronRight size={16} style={{ color: 'var(--brand)', flexShrink: 0 }} />
          </div>
        </Link>
      )}

      {/* -- Row 1: KPI cards ------------------------------------ */}
      {(mostraDinheiro || mostraAgenda) && (
      <div className="kpi-grid">

        {/* Vista pessoal: as comissões dela são o destaque (A52) */}
        {minhasComissoes && (
        <Link href={`/${slug}/financeiro/comissoes`} data-minhas-comissoes style={{ textDecoration: 'none', background: 'var(--brand)', borderRadius: 'var(--radius-card-token)', padding: '22px 24px', boxShadow: 'var(--shadow-brand-card)', color: 'var(--surface)' }}>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.8 }}>
            Minhas comissões · a pagar
          </p>
          <p style={{ fontSize: 'var(--text-display)', fontWeight: 800, letterSpacing: '-0.02em', marginTop: 10, lineHeight: 1 }}>
            {formatBRL(minhasComissoes.aPagar)}
          </p>
          <p style={{ fontSize: 'var(--text-xs-sz)', marginTop: 10, opacity: 0.85 }}>
            {formatBRL(minhasComissoes.lancado)} lançados em {minhasComissoes.periodo}{nasUnidades(minhasComissoes.unidades)}
          </p>
        </Link>
        )}

        {/* Faturamento — brand card (o da equipe); "Meu faturamento do mês" na vista pessoal (A41) */}
        {mostraDinheiro && (
        <div className={dinheiroDela ? 'card' : undefined} style={dinheiroDela ? undefined : { background: 'var(--brand)', borderRadius: 'var(--radius-card-token)', padding: '22px 24px', boxShadow: 'var(--shadow-brand-card)', color: 'var(--surface)' }}>
          <p className={dinheiroDela ? 'overline' : undefined} style={{ ...(dinheiroDela ? {} : { fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.8 }), display: 'flex', alignItems: 'center', gap: 4 }}>
            <span>{dinheiroDela ? 'Meu faturamento do mês' : 'Faturamento do mês'}</span>
            {/* A33 da 10ª: o que fica fora do "Meu faturamento" — era um parágrafo embaixo
                do número; mora na dica do rótulo (2026-11-16: a explicação mora na dica). */}
            {dinheiroDela
              ? <Dica rotulo={DEFINICOES.meuFaturamento.rotulo}>
                  {DEFINICOES.meuFaturamento.texto}
                  <span data-fora-do-meu-faturamento style={{ display: 'block', marginTop: 6 }}>{DEFINICOES.foraDoMeuFaturamento.texto}</span>
                </Dica>
              : <Dica rotulo={DEFINICOES.receita.rotulo}>
                  {DEFINICOES.receita.texto}
                  <span style={{ display: 'block', marginTop: 6 }}>{DEFINICOES.perdaForaDoLucro.texto}</span>
                </Dica>}
          </p>
          <p style={dinheiroDela
            ? { fontSize: 'var(--text-kpi)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)', marginTop: 10 }
            : { fontSize: 'var(--text-display)', fontWeight: 800, letterSpacing: '-0.02em', marginTop: 10, lineHeight: 1 }}>
            {formatBRL(monthRevenue)}
          </p>
          {dinheiroDela && unidadesDoDinheiro.length > 1 && (
            <p data-nas-unidades style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 8 }}>
              Em {nomesDasUnidades(unidadesDoDinheiro, nomeDaUnidade)}
            </p>
          )}
          {revDelta && (
            <p style={{ fontSize: 'var(--text-xs-sz)', marginTop: 10, opacity: 0.85, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontWeight: 700 }}>{revDelta.up ? '▲' : '▼'} {revDelta.value}%</span>
              {/* A7 da 54ª: com o que compara, curto ("01/11 até 02:30"). */}
              <span style={{ opacity: 0.75 }}>vs. {rotuloDoAnterior(period, fuso, now) ?? 'mês anterior'}</span>
            </p>
          )}
        </div>
        )}

        {/* Agendamentos hoje */}
        {mostraAgenda && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <p className="overline">{professionalOnly ? 'Meus agendamentos hoje' : 'Agendamentos hoje'}</p>
          <p style={{ fontSize: 'var(--text-kpi)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)', marginTop: 10 }}>
            {todayCount}
          </p>
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 8 }}>
            {awaitingCount} aguardando confirmação{proId ? nasUnidades(unidadesDaAgenda) : ''}
          </p>
        </div>
        )}

        {/* Ocupação (unidade) OU Meus atendimentos (profissional) */}
        {mostraAgenda && (professionalOnly ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <p className="overline" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            Meus atendimentos
            <Dica rotulo={DEFINICOES.atendimentos.rotulo}>{DEFINICOES.atendimentos.texto}</Dica>
          </p>
          <p style={{ fontSize: 'var(--text-kpi)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)', marginTop: 10 }}>
            {monthCompletedCount ?? 0}
          </p>
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 8 }}>concluídos neste mês{nasUnidades(unidadesDaAgenda)}</p>
        </div>
        ) : (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <p className="overline" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            Taxa de ocupação
            <Dica rotulo={DEFINICOES.ocupacao.rotulo}>{DEFINICOES.ocupacao.texto}</Dica>
          </p>
          <p style={{ fontSize: 'var(--text-kpi)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)', marginTop: 10 }}>
            {professionalsCount && occupancy !== null ? `${occupancy}%` : '—'}
          </p>
          <div>
            <div style={{ height: 5, borderRadius: 99, background: 'var(--bg-app)', overflow: 'hidden', marginTop: 8 }}>
              <div style={{ height: '100%', width: `${occupancy ?? 0}%`, background: (occupancy ?? 0) > 70 ? 'var(--brand)' : (occupancy ?? 0) > 40 ? 'var(--warning)' : 'var(--border)', borderRadius: 99, transition: 'width 600ms ease' }} />
            </div>
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 6 }}>
              {/* A53 da 9ª: a base da conta, de quem atende (era "340min de 2720min disponíveis"). */}
              <span data-base-da-ocupacao>{baseDaOcupacao({ agendados: scheduledMin, abertos: capacityMin, profissionais: professionalsCount, descontos: descontosDoDia })}, hoje</span>
            </p>
          </div>
        </div>
        ))}

        {/* Ticket médio */}
        {(
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <p className="overline" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span>Ticket médio</span>
            {/* A conta acompanha o número, na dica (2026-11-16): o ticket divide pelas clientes que PAGARAM. */}
            <Dica rotulo={DEFINICOES.ticket.rotulo}>
              {DEFINICOES.ticket.texto}
              <span data-conta-do-ticket style={{ display: 'block', marginTop: 6 }}>
                Pago pelas clientes ÷ {clientesQuePagaram} {clientesQuePagaram === 1 ? 'cliente que pagou' : 'clientes que pagaram'}.
              </span>
            </Dica>
          </p>
          <p style={{ fontSize: 'var(--text-kpi)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)', marginTop: 10 }}>
            {avgTicket > 0 ? formatBRL(avgTicket) : '—'}
          </p>
        </div>
        )}
      </div>
      )}

      {/* -- Row 2: Gráfico + Agenda ------------------------------ */}
      {(mostraDinheiro || mostraAgenda) && (
      <div className="rg-2">

        {/* Gráfico */}
        {mostraDinheiro && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>{dinheiroDela ? 'Meu faturamento' : 'Faturamento'}</h2>
                {/* r2-ven-15 × r2-ind-01: o "Meu faturamento" é de VENDA; o ranking por profissional, de
                    execução — dito na dica do título (2026-11-16: a explicação mora na dica). */}
                {dinheiroDela && (
                  <Dica rotulo="O que o gráfico do Meu faturamento soma">
                    <span data-o-que-o-grafico-soma>O que você vendeu (pacotes, pré-pagos e produtos) e os seus atendimentos pagos.</span>
                  </Dica>
                )}
              </div>
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
                Últimos 6 meses
              </p>
            </div>
            {semestre && semestre.valor !== 0 && (
              <div data-semestre style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: semestre.valor > 0 ? 'var(--success-bg)' : 'var(--danger-soft)', border: `1px solid ${semestre.valor > 0 ? 'var(--success-border)' : 'var(--danger-border)'}`, borderRadius: 99 }}>
                <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: semestre.valor > 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {semestre.valor > 0 ? '▲' : '▼'} {formatBRL(Math.abs(semestre.valor))} de {semestre.de} a {semestre.ate}
                </span>
              </div>
            )}
          </div>
          <RevenueBarChart data={chartData} />
        </div>
        )}

        {/* Agenda de hoje */}
        {mostraAgenda && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Agenda de hoje</h2>
            <Link href={`/${slug}/agenda`} style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 2 }}>
              Ver tudo <ChevronRight size={12} />
            </Link>
          </div>

          {/* 25/11: o que está em andamento agora, no topo (só aparece quando há algo). */}
          <EmAndamentoAgora itens={emAndamentoAgora} agora={now.toISOString()} relogioDaTela={fuso}
            base={perm.atendimento !== 'NONE' ? `/${slug}/agenda` : null}
            mostrarUnidade={unidadesDaAgenda.length > 1} style={{ margin: '0 20px 12px' }} />

          {/* 25/11: a lista é o que acontece hoje — o que continua de ontem entra, com o início real. */}
          {agendaDeHoje.length === 0 ? (
            <p style={{ padding: '16px 20px 24px', color: 'var(--text-faint)', fontSize: 'var(--text-sm-sz)', textAlign: 'center' }}>
              Sem agendamentos hoje
            </p>
          ) : (
            <div>
              {agendaDeHoje.slice(0, 5).map((a, i) => {
                const client    = a.clients    as unknown as { name: string } | null
                const procedure = a.procedures as unknown as { name: string } | null
                // D10: o dela em OUTRA unidade diz onde é.
                const daUnidade = a.branch_id ?? branchId
                const outraUnidade = daUnidade !== branchId ? (nomeDaUnidade.get(daUnidade) ?? 'outra unidade') : null
                const isLast    = i === Math.min(agendaDeHoje.length, 5) - 1
                // D3 da 26ª (princípio 3): a hora no relógio da unidade dele, e o relógio quando não é o desta.
                const hora      = horaNaUnidadeDele(a.scheduled_at, fusos[daUnidade] ?? fuso, fuso)
                return (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', borderBottom: isLast ? 'none' : '1px solid var(--hairline)' }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 800, color: 'var(--brand)', minWidth: 38, flexShrink: 0, display: 'flex', flexDirection: 'column' }}>
                      {hora.hora}
                      {/* O que continua de antes diz de que dia vem (o início real). */}
                      {a.comecouAntes && <span data-continua-de-antes style={{ fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--text-muted)' }}>{formatarNoFuso(a.scheduled_at, "'desde' dd/MM", fusos[daUnidade] ?? fuso)}</span>}
                      {hora.relogio && <span data-relogio-do-cartao style={{ fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--text-muted)' }}>{hora.relogio}</span>}
                    </span>
                    {client && <Avatar name={client.name} size={32} />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {client?.name ?? '—'}
                      </p>
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {procedure?.name ?? '—'}{outraUnidade && <span data-outra-unidade> · {outraUnidade}</span>}
                      </p>
                    </div>
                    <StatusChip status={a.status} />
                  </div>
                )
              })}
              {agendaDeHoje.length > 5 && (
                <Link href={`/${slug}/agenda`} style={{ display: 'block', padding: '10px 20px', fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none', borderTop: '1px solid var(--hairline)' }}>
                  +{agendaDeHoje.length - 5} agendamentos →
                </Link>
              )}
            </div>
          )}
        </div>
        )}
      </div>
      )}

      {/* -- Row 3: Procedimentos | Funil CRM | Reativar --------- */}
      {(canProcedures || canClients) && (
      <div className="rg-3">

        {/* Procedimentos mais procurados */}
        {canProcedures && (
        <div className="card">
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>
            Procedimentos mais procurados
          </h2>
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginBottom: 18 }}>Últimos 30 dias</p>

          {topProcs.length === 0 ? (
            <p style={{ color: 'var(--text-faint)', fontSize: 'var(--text-sm-sz)', textAlign: 'center', paddingTop: 8 }}>Sem dados</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              {topProcs.map((p, i) => (
                <div key={i}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
                    <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 8 }}>
                      {p.name}
                    </span>
                    <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: 'var(--text)', flexShrink: 0 }}>{p.count}</span>
                  </div>
                  <div style={{ height: 5, borderRadius: 99, background: 'var(--bg-app)', overflow: 'hidden' }}>
                    <div style={{
                      height: '100%',
                      width: `${Math.round((p.count / maxProc) * 100)}%`,
                      background: `rgba(195,77,107,${[1, 0.7, 0.5, 0.35][i] ?? 0.35})`,
                      borderRadius: 99,
                    }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        )}

        {/* O ciclo de clientes do mês. Chamava-se "Funil de leads", com o selo
            CRM — e não tem lead nenhum: são os clientes e os agendamentos do
            mês (a simulação de 2026-10-20 viu o caixa achar que via o CRM). */}
        {canClients && (
          <ClientesDoPeriodo
            titulo="Clientes no mês"
            // A10 da 13ª: o quadro diz o seu recorte. A cliente é da REDE (o Heitor,
            // 18/11): na unidade da rede de duas ou mais não há "novas clientes".
            // DB-01: na vista pessoal, os agendamentos são os DELA (e o subtítulo diz).
            subtitulo={professionalOnly
              ? (doQuadro.newClients === null
                ? `Os seus agendamentos${nasUnidades(unidadesDaAgenda)}, neste mês, até agora`
                : `Novas clientes da rede e os seus agendamentos${nasUnidades(unidadesDaAgenda)}, neste mês, até agora`)
              : doQuadro.newClients === null
                ? 'Os agendamentos da unidade, neste mês, até agora'
                : 'Novas clientes da rede e os agendamentos, neste mês, até agora'}
            // A32 da 24ª: sem a Agenda (nem a vista pessoal dela), sem as etapas da agenda (eram zeros).
            etapas={etapasDoQueOCargoVe(funnel, mostraAgenda)}
          />
        )}

        {/* Reativar clientes */}
        {canClients && (
          <ReativarClientes
            clientes={toReactivate.map(c => ({ id: c.id, name: c.name, diasSemVir: c.daysSince, antesDoSistema: c.antesDoSistema, clienteDesde: c.clienteDesde }))}
            total={inactiveCount}
            comVisita={paraReativar.comVisita} recentesSemVisita={paraReativar.recentesSemVisita}
            deQuem={deQuemSaoAsClientes()}
            hrefAgendar={`/${slug}/agenda`}
            // A18 da 43ª: o "Ver mais" abre o resto do recorte no próprio quadro (era a lista de Clientes inteira).
            carregarMais={maisClientesParaReativar} unidade={branchId} mostrarUnidade={false}
          />
        )}

      </div>
      )}
    </div>
  )
}

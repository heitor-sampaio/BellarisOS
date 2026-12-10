import { notFound } from 'next/navigation'
import { can, alcancaUnidade, podeReceber, vistaPessoal } from '@/lib/auth'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizarHorario, type Horario, type BlocoOcupado } from '@/lib/agenda/horario'
import { ler, lerTodas } from '@/lib/db'
import { AgendaCalendar } from '@/components/branch/agenda-calendar'
import { ProfessionalAgendaView } from '@/components/branch/professional-agenda'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { startOfMonth, endOfMonth, addMonths, subMonths } from 'date-fns'
import { selosDaFicha } from '@/lib/pre-atendimento/selos'
import { menoresDaAgenda } from '@/lib/clients/menores-da-agenda'
import { abertosDeAntes } from '@/lib/metrics/abertos-de-antes'
import { nomesDosRegistros } from '@/lib/nomes-dos-registros'
import { pagosAntes } from '@/lib/appointments/pago-antes'
import { AbertosDeAntes } from '@/components/branch/abertos-de-antes'
import { bloqueiosDoPeriodo } from '@/lib/agenda/bloqueios'
import { semOsQueJaSaoCartao } from '@/lib/agenda/ocupado-fora'
import { podemOcuparDesde } from '@/lib/appointments/core'
import { lerEmAndamento } from '@/lib/agenda/ler-em-andamento'
import { EmAndamentoAgora } from '@/components/shared/em-andamento-agora'
import {
  getCachedBranchBySlug, getCachedBranchProcedures,
  getCachedBranchProfessionals, getCachedRoomsByBranch, filtroDeQuemAtendeNaUnidade,
} from '@/lib/cached-queries'
import { unidadesParaLer, nomeNaTela } from '@/lib/unidades/da-tela'
import { MeusAtendimentosEmOutrasUnidades } from '@/components/branch/meus-de-outras-unidades'
import { quemConcluiOAtendimento } from '@/lib/equipe/quem-desfaz'
import { filtrosDaAgenda, aplicarFiltrosDaAgenda, SEM_FILTRO } from '@/lib/agenda/filtros'
import { tagsAtivasDaRede, comAsArquivadasEmUso } from '@/lib/tags/vocabulario'
import { fusosDasUnidades, fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { nomeDaSalaNoCartao } from '@/lib/agenda/sala-no-cartao'

export default async function AgendaPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ date?: string; cancelados?: string; profissional?: string; sala?: string; tags?: string }>
}) {
  const { slug } = await params
  // O dia aberto vai na URL (2026-10-21): recarregar ou mandar o link abre nele.
  const busca = await searchParams
  const dataDaUrl = busca.date
  // "Mostrar cancelados" (2026-10-21, decisão do Heitor): o cancelado e a falta
  // ficam fora da grade, e voltam — apagados, com o motivo — por este botão.
  const comCancelados = busca.cancelados === '1'
  const dataInicial = dataDaUrl && /^\d{4}-\d{2}-\d{2}$/.test(dataDaUrl) ? dataDaUrl : null
  const ctx      = await portalDaUnidade(slug)
  // A Agenda em Ver abre a agenda da unidade; a "Minha agenda" é a vista
  // pessoal (SM2): a quem atende e não tem a Agenda, só os dela, só para ver.
  const pessoal = vistaPessoal(ctx, 'agenda')
  if (!can(ctx, 'agenda', 'VIEW') && pessoal === null) throw semAcesso()

  const canManageAgenda  = ctx.permissions.agenda === 'MANAGE'
  const professionalOnly = pessoal !== null

  const branch = await getCachedBranchBySlug(slug, ctx.tenantId!)
  if (!branch) notFound()
  // A sessão só lê sinais (o Heitor, 19/11, "vai na 2"): a unidade se lê pelo
  // servidor, e a abrangência que a RLS conferia se confere aqui.
  if (!alcancaUnidade(ctx, branch.id as string)) notFound()

  const branchId = branch.id
  // D7 da 68ª: o relógio que a tela já diz (a `NotaDoFuso` do cabeçalho): o "Em andamento" não o repete.
  const fusoDaTela = await fusoDaUnidade(ctx.tenantId, branchId)

  // Quem atende aqui, as salas e o vocabulário de tags da rede (lido no
  // servidor: quem só tem a Agenda também filtra por tag) — as opções dos
  // filtros, que precisam existir ANTES da consulta da agenda.
  const [professionals, rooms, tagsDaRede] = await Promise.all([
    getCachedBranchProfessionals(branchId, ctx.tenantId!),
    getCachedRoomsByBranch(branchId, ctx.tenantId!),
    professionalOnly ? Promise.resolve([] as string[]) : comAsArquivadasEmUso(ctx.tenantId!, tagsAtivasDaRede(ctx.tenantId!)),
  ])
  // Os filtros (o Heitor, 18/11: "Então precisa arrumar"; e a regra das Tags):
  // profissional, sala e tags, na CONSULTA. Só valem entre as opções da tela.
  // A "Minha agenda" (a vista pessoal) não tem filtro: ela é a profissional,
  // e a agenda de uma pessoa cabe na tela (princípio 7).
  const filtros = professionalOnly ? SEM_FILTRO : filtrosDaAgenda(busca, {
    profissionais: ((professionals ?? []) as { id: string }[]).map(p => p.id),
    salas:         ((rooms ?? []) as { id: string }[]).map(r => r.id),
    tags:          tagsDaRede,
  })

  // Janela de 3 meses em volta do dia aberto: mês anterior + atual + próximo
  const base = dataInicial ? new Date(`${dataInicial}T12:00:00`) : new Date()
  const from = startOfMonth(subMonths(base, 1)).toISOString()
  const to   = endOfMonth(addMonths(base, 1)).toISOString()

  // Em páginas (lerTodas, 2026-10-21): o PostgREST devolve no máximo 1000
  // linhas, e numa unidade movimentada os 3 meses passam disso — a grade
  // perdia horários em silêncio. A ordem tem desempate pelo id: sem ela, as
  // páginas se sobrepõem. As tags da cliente (`clients(tags)`) vêm só para o
  // filtro de tag, na consulta; o nome dela segue saindo de nomesDosRegistros.
  const paginaDaAgenda = (de: number, ate: number) => {
    let q = createAdminClient()
      .from('appointments')
      .select(`
        id, scheduled_at, duration_min, status, price, professional_id, client_id, room_id, arrived_at, completed_at, procedure_id,
        cancellation_reason,
        procedures(name), clients(tags), rooms(name, is_active)
      `)
      .eq('branch_id', branchId)
      // Quem se sobrepõe à janela, de qualquer duração (`podemOcuparDesde`,
      // 25/11): o atendimento longo que começou antes dela também ocupa os dias
      // dela, e a grade o desenha em cada um (`agendamentosNoDia`).
      .or(podemOcuparDesde(new Date(from).getTime()))
      .lte('scheduled_at', to)
    if (!comCancelados) q = q.not('status', 'in', '("CANCELLED","NO_SHOW")')
    if (pessoal) q = q.eq('professional_id', pessoal)
    q = aplicarFiltrosDaAgenda(q, filtros)
    return q.order('scheduled_at').order('id').range(de, ate)
  }

  // A lista de clientes saiu daqui: a busca do agendamento passou a ser feita
  // no servidor, por nome ou telefone. Carregar a unidade inteira para filtrar
  // em JavaScript para de funcionar quando a base cresce — e não achava o
  // telefone mascarado de qualquer forma.
  const [
    rawAppointments,
    procedures,
    horarioRaw,
    abertos,
  ] = await Promise.all([
    lerTodas(paginaDaAgenda, 'carregar a agenda'),

    getCachedBranchProcedures(branchId, ctx.tenantId!),
    // O horário de funcionamento (2026-10-21): a grade e a ocupação da agenda.
    Promise.all([
      ler(createAdminClient().from('branches').select('horario').eq('id', branchId).maybeSingle(), 'buscar o horário da unidade'),
      // Os da unidade e os da rede, que atendem em todas (D1, 2026-10-28).
      ler(createAdminClient().from('users').select('id, horario').eq('tenant_id', ctx.tenantId!)
        .or(filtroDeQuemAtendeNaUnidade(branchId)).eq('provides_services', true), 'buscar o horário dos profissionais'),
    ]),
    // Os atendimentos de dias anteriores ainda abertos (J-32); na vista pessoal, os dela.
    abertosDeAntes(ctx, branchId),
  ])
  const avisoDosAbertos = <AbertosDeAntes base={`/${slug}/agenda`} abertos={abertos.abertos} semChegada={abertos.semChegada} relogioDaTela={fusoDaTela} abreNaAgenda={!can(ctx, 'atendimento', 'VIEW')} />
  const horarioDaUnidade = normalizarHorario((horarioRaw[0] as { horario?: unknown } | null)?.horario)
  const horariosDosProfissionais: Record<string, Horario | null> = Object.fromEntries(
    ((horarioRaw[1] ?? []) as { id: string; horario: unknown }[]).map(p => [p.id, normalizarHorario(p.horario)]),
  )

  // O que esses profissionais têm agendado em OUTRA unidade (o da rede atende
  // em todas — D1): sai da capacidade da ocupação daqui (decisão do Heitor,
  // 2026-10-28). Só o horário, sem cliente nem procedimento.
  // Na "Minha agenda" (a vista pessoal), só o dela: a ocupação de hoje desconta
  // o que ela tem em outra unidade, como a da agenda da unidade (D11).
  const idsDosProfissionais = professionalOnly
    ? (ctx.internalUserId ? [ctx.internalUserId] : [])
    : Object.keys(horariosDosProfissionais)
  // Os nomes das unidades (D9 da 35ª; UN-13, CLAUDE.md §14): as de LEITURA —
  // a desativada com o que ficou, ou com movimento na janela, leva o selo; o
  // "outra unidade" fica só para a fora do alcance. (A leitura é memorizada
  // na requisição: `todasDaRede` e `desativadaComAlgo` são `cache`.)
  const nomesParaLer = async () => new Map((await unidadesParaLer(ctx.tenantId!, { periodo: { de: new Date(from), ate: new Date(to) } }))
    .map(u => [u.id, nomeNaTela(u)] as const))
  const ocupadoFora: Record<string, BlocoOcupado[]> = {}
  if (idsDosProfissionais.length) {
    const fora = await lerTodas((de, ate) => createAdminClient().from('appointments')
      .select('id, professional_id, scheduled_at, duration_min, branch_id')
      .in('professional_id', idsDosProfissionais)
      .neq('branch_id', branchId)
      .not('status', 'in', '("CANCELLED","NO_SHOW")')
      .or(podemOcuparDesde(new Date(from).getTime()))
      .lte('scheduled_at', to)
      .order('scheduled_at').order('id').range(de, ate), 'carregar a agenda dos profissionais nas outras unidades')
    // A unidade de cada um (A9 da 13ª): a base da ocupação diz onde ela está.
    const nomes = (fora ?? []).length ? await nomesParaLer() : new Map<string, string>()
    for (const a of (fora ?? []) as { professional_id: string; scheduled_at: string; duration_min: number; branch_id: string }[]) {
      // A13 da 16ª: a agenda de uma unidade fora do alcance não se cita pelo nome.
      (ocupadoFora[a.professional_id] ??= []).push({ inicio: a.scheduled_at, minutos: a.duration_min, onde: alcancaUnidade(ctx, a.branch_id) ? (nomes.get(a.branch_id) ?? 'outra unidade') : 'outra unidade' })
    }
  }

  // Os MEUS agendamentos nas outras unidades em que atendo (decisão 2 da 8ª
  // simulação: o "atende" vira um checklist das unidades). A Talita é da Água
  // Verde e cobre o Batel: o dela no Batel aparece aqui, com a unidade, e abre
  // pela tela do atendimento deste portal. O resto do Batel, não.
  const outrasOndeAtendo = (ctx.atendeEm ?? []).filter(u => u !== branchId)
  // Os filtros valem também aqui: a profissional escolhida que não sou eu, ou
  // a sala (é desta unidade), não deixam nada desta lista; a tag recorta na consulta.
  const meusDeFora = ctx.internalUserId && outrasOndeAtendo.length
    && (!filtros.profissional || filtros.profissional === ctx.internalUserId) && !filtros.sala
    ? ((await lerTodas((de, ate) => aplicarFiltrosDaAgenda(createAdminClient().from('appointments')
        .select('id, scheduled_at, duration_min, status, price, professional_id, client_id, procedure_id, branch_id, arrived_at, completed_at, procedures(name), branches!inner(tenant_id), clients(tags)')
        .eq('branches.tenant_id', ctx.tenantId!)
        .eq('professional_id', ctx.internalUserId!)
        .in('branch_id', outrasOndeAtendo)
        .not('status', 'in', '("CANCELLED","NO_SHOW")')
        .or(podemOcuparDesde(new Date(from).getTime())).lte('scheduled_at', to), { ...filtros, profissional: null })
        .order('scheduled_at').order('id').range(de, ate), 'carregar os meus agendamentos nas outras unidades')) ?? [])
    : []
  const unidadesDaRede = meusDeFora.length ? await unidadesParaLer(ctx.tenantId!, { periodo: { de: new Date(from), ate: new Date(to) } }) : []
  const nomeDaUnidade = new Map(unidadesDaRede.map(b => [b.id, nomeNaTela(b)]))
  // 26ª (D3): o fuso da unidade de cada um de fora — a hora do cartão sai no relógio dela.
  const fusosDeFora: Record<string, string> = meusDeFora.length ? await fusosDasUnidades(ctx.tenantId) : {}
  // D10 da 9ª: quem é da rede abre o atendimento no endereço da unidade DELE
  // (era o desta tela, e a página dava 404); quem tem unidade fixa, pelo portal dela.
  const slugDaUnidade = new Map(unidadesDaRede.map(b => [b.id, b.slug]))
  const enderecoDoDeFora = (a: { id: unknown; branch_id: unknown }) =>
    ctx.branchId === null && slugDaUnidade.get(a.branch_id as string)
      ? `/${slugDaUnidade.get(a.branch_id as string)}/agenda/${a.id as string}`
      : `/${slug}/agenda/${a.id as string}`
  // O que já está à vista como cartão NA GRADE (só a Minha agenda) sai do
  // "ocupado fora" dela lá embaixo (senão conta duas vezes) — `semOsQueJaSaoCartao`.
  // A agenda inteira recebe o "ocupado fora" inteiro: tirar o de quem vê dava
  // 28% no topo e 30% no dashboard a quem atende em duas unidades (D13 da 33ª).

  // Agenda vazia é um fato; agenda que falhou é outra coisa. `appointments` tem
  // duas chaves para `users` (`professional_id` e `created_by_id`), então o
  // embed precisa dizer qual — sem isso o PostgREST recusa, o erro era
  // descartado e a unidade inteira aparecia sem nenhum atendimento.

  // O selo da ficha de saúde no bloco (2026-10-21): só o estado, do banco.
  // O nome da cliente e do profissional NÃO vem pelo join da sessão (D2 da
  // simulação de 2026-11-01): a RLS mostra a ficha só à unidade de CADASTRO e
  // o membro só à unidade dele, e a cliente de outra unidade e o profissional
  // da rede viravam "—". Os agendamentos acima já são os desta unidade, ao
  // alcance da sessão; daqui saem só os nomes de quem está neles.
  // O que já foi pago antes (D12): pré-pago, pacote, plano — a janela não o mostra como valor a cobrar.
  // A menor de idade (decisão 2 do Heitor, 2026-11-05): a marca e o responsável.
  // O bloqueio pontual (decisão 3 da 7ª): o das profissionais da grade (a
  // pessoa — a da rede vale em todas as unidades) e o das salas desta unidade.
  const idsDaGrade = professionalOnly
    ? (ctx.internalUserId ? [ctx.internalUserId] : [])
    : ((professionals ?? []) as { id: string }[]).map(p => p.id)
  const [selos, nomes, jaPagos, menores, bloqueios] = await Promise.all([
    selosDaFicha(ctx.tenantId!, (rawAppointments ?? []) as { id: string; client_id: string | null; status: string }[]),
    nomesDosRegistros(ctx.tenantId!, {
      clientes: [...(rawAppointments ?? []), ...meusDeFora].map(a => a.client_id as string | null),
      membros:  (rawAppointments ?? []).map(a => a.professional_id as string | null),
    }),
    // D4 da 21ª: e o em aberto da venda (o valor só a quem recebe).
    pagosAntes(createAdminClient(), (rawAppointments ?? []).map(a => a.id as string), { tenantId: ctx.tenantId!, mostraOValor: podeReceber(ctx) }),
    menoresDaAgenda(ctx.tenantId!, (rawAppointments ?? []).map(a => a.client_id as string | null)),
    bloqueiosDoPeriodo(ctx.tenantId!, {
      de: from, ate: to, profissionais: idsDaGrade,
      salas: professionalOnly ? [] : ((rooms ?? []) as { id: string }[]).map(r => r.id),
    }),
  ])

  // Mapeia appointments para eventos do FullCalendar
  const events = (rawAppointments ?? []).map(a => {
    const procedure    = a.procedures    as unknown as { name: string } | null
    const endDate      = new Date(new Date(a.scheduled_at).getTime() + a.duration_min * 60000)

    return {
      id:               a.id,
      start:            a.scheduled_at,
      end:              endDate.toISOString(),
      durationMin:      a.duration_min,
      status:           a.status,
      clientName:       (a.client_id && nomes.clientes[a.client_id]) || '—',
      procedureName:    procedure?.name ?? '—',
      professionalName: (a.professional_id && nomes.membros[a.professional_id]) || '—',
      professionalId:   a.professional_id ?? '',
      price:            String(a.price),
      pagoAntes:        jaPagos.get(a.id as string) ?? null,
      // A29: a cliente (para "Reagendar") e a sala, no cartão e na janela.
      clientId:         (a.client_id as string | null) ?? null,
      procedureId:      (a as { procedure_id?: string | null }).procedure_id ?? null,
      // A sala GRAVADA, ativa ou não: a desativada depois fica no cartão, com a marca (decisão do Claude, 28/11).
      roomName:         nomeDaSalaNoCartao(a.rooms as unknown as { name: string; is_active: boolean | null } | null),
      fichaDeSaude:     selos[a.id] ?? null,
      menor:            (a.client_id && menores[a.client_id as string]) || null,
      arrivedAt:        (a as { arrived_at?: string | null }).arrived_at ?? null,
      completedAt:      (a as { completed_at?: string | null }).completed_at ?? null,
      motivoDoCancelamento: (a as { cancellation_reason?: string | null }).cancellation_reason ?? null,
    }
  })

  // Quem tem agendamento AQUI e não atende mais aqui (D3 da 9ª simulação): a
  // Priscila desmarcou a Moinhos e os dela de hoje sumiram da grade, com o
  // cabeçalho dizendo "6 atendimentos" e 4 na tela. A coluna dela fica enquanto
  // houver agendamento, marcada — sem entrar no agendar (não atende aqui).
  // Daqui saem as candidatas da janela de três meses; a grade mostra só as do
  // dia ou da semana aberta (`colunasDeQuemNaoAtendeNoPeriodo`, D3 da 60ª).
  const naGrade = new Set(((professionals ?? []) as { id: string }[]).map(p => p.id))
  const semColuna = [...new Set((rawAppointments ?? []).map(a => a.professional_id as string | null).filter((x): x is string => !!x && !naGrade.has(x)))]
  const colunasDeQuemNaoAtende = semColuna.map(id => ({ id, name: nomes.membros[id] || 'Profissional', foraDoAtende: true as const }))

  // Os de fora, como cartões da "Minha agenda" (com a unidade) ou na lista
  // "Seus atendimentos em outras unidades" da agenda inteira.
  const eventosDeFora = meusDeFora.map(a => ({
    id:               a.id as string,
    start:            a.scheduled_at as string,
    end:              new Date(new Date(a.scheduled_at as string).getTime() + (a.duration_min as number) * 60000).toISOString(),
    durationMin:      a.duration_min as number,
    status:           a.status as string,
    clientName:       (a.client_id && nomes.clientes[a.client_id as string]) || '—',
    procedureName:    (a.procedures as unknown as { name: string } | null)?.name ?? '—',
    professionalName: '',
    professionalId:   (a.professional_id as string | null) ?? '',
    price:            String(a.price),
    clientId:         (a.client_id as string | null) ?? null,
    procedureId:      (a.procedure_id as string | null) ?? null,
    unidade:          nomeDaUnidade.get(a.branch_id as string) ?? 'outra unidade',
    fusoDaUnidade:    fusosDeFora[a.branch_id as string] ?? null,
    href:             enderecoDoDeFora(a),
    arrivedAt:        (a.arrived_at as string | null) ?? null,
    completedAt:      (a.completed_at as string | null) ?? null,
  }))

  if (professionalOnly) {
    const currentPro = professionals?.find(p => p.id === ctx.internalUserId)
    return (
      <div style={{ padding: '0 4px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {avisoDosAbertos}
        <ProfessionalAgendaView
          events={[...events, ...eventosDeFora].sort((x, y) => x.start.localeCompare(y.start))}
          slug={slug}
          professionalName={currentPro?.name ?? ''}
          branchName={branch.name}
          professionalId={ctx.internalUserId ?? ''}
          branchId={branchId}
          horarioDaUnidade={horarioDaUnidade}
          horarioDaProfissional={horariosDosProfissionais[ctx.internalUserId ?? ''] ?? null}
          ocupadoFora={semOsQueJaSaoCartao(ocupadoFora[ctx.internalUserId ?? ''] ?? [], meusDeFora)}
          dataInicial={dataInicial}
          bloqueios={bloqueios}
          // A vista só mostra (SM2): agendar e bloquear são da Agenda em
          // Gerenciar, que a vista pessoal não tem.
          // A28 da 12ª: as comissões à mão na agenda dela (só o menu tinha).
          comissoes={can(ctx, 'financial', 'VIEW')
            ? { href: `/${slug}/financeiro/comissoes`, rotulo: 'Comissões' }
            : vistaPessoal(ctx, 'financial') !== null ? { href: `/${slug}/financeiro/comissoes`, rotulo: 'Minhas comissões' } : null}
        />
      </div>
    )
  }

  // "Em andamento" acima da grade, no dia e na semana (o Heitor, 25/11): o que
  // acontece AGORA na unidade, qualquer que seja o dia aberto na tela.
  const agora = new Date()
  const emAndamentoAgora = await lerEmAndamento({ tenantId: ctx.tenantId!, unidades: [branchId], agora })

  return (
    <div>
      <RealtimeRefresher topicos={['agenda']} />
      {(abertos.abertos.total > 0 || abertos.semChegada.total > 0) && <div style={{ marginBottom: 16 }}>{avisoDosAbertos}</div>}
      {eventosDeFora.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <MeusAtendimentosEmOutrasUnidades slug={slug} eventos={eventosDeFora} fuso={fusosDeFora[branchId]} />
        </div>
      )}

      <AgendaCalendar
        branchId={branchId}
        branchName={branch.name}
        slug={slug}
        events={events}
        procedures={procedures ?? []}
        professionals={professionals ?? []}
        colunasDeQuemNaoAtende={colunasDeQuemNaoAtende}
        horarioDaUnidade={horarioDaUnidade}
        horariosDosProfissionais={horariosDosProfissionais}
        ocupadoForaDosProfissionais={ocupadoFora}
        rooms={rooms ?? []}
        canWrite={canManageAgenda}
        podeCadastrarCliente={can(ctx, 'clients', 'MANAGE')}
        vistaDela={professionalOnly}
        meuId={ctx.internalUserId ?? null}
        podeConcluir={can(ctx, 'atendimento', 'MANAGE')}
        abreOAtendimento={can(ctx, 'atendimento', 'VIEW')}
        // A9 da 20ª: sem iniciar e concluir (o Atendimento em Gerenciar), a janela diz quem conclui.
        quemConclui={can(ctx, 'atendimento', 'MANAGE') ? null : await quemConcluiOAtendimento(ctx.tenantId!, branchId)}
        dataInicial={dataInicial}
        comCancelados={comCancelados}
        bloqueios={bloqueios}
        filtros={filtros}
        tagsDaRede={tagsDaRede}
        emAndamento={<EmAndamentoAgora itens={emAndamentoAgora} agora={agora.toISOString()} relogioDaTela={fusoDaTela}
          base={can(ctx, 'atendimento', 'VIEW') ? `/${slug}/agenda` : null} style={{ marginBottom: 16 }} />}
      />
    </div>
  )
}

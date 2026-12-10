import { can, podeReceber, vistaPessoal } from '@/lib/auth'
import { semAcesso } from '@/lib/sem-acesso'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import type { ComponentProps } from 'react'
import { AdminAgendaView } from '@/components/admin/admin-agenda-view'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { janelaDaGrade, normalizarHorario } from '@/lib/agenda/horario'
import { selosDaFicha } from '@/lib/pre-atendimento/selos'
import { menoresDaAgenda } from '@/lib/clients/menores-da-agenda'
import { pagosAntes } from '@/lib/appointments/pago-antes'
import { dayKeyTZ, weekdayTZ, addDaysTZ, startOfDayTZ, endOfDayTZ } from '@/lib/datetime'
import { bloqueiosDoPeriodo } from '@/lib/agenda/bloqueios'
import { unidadesDoBloqueio } from '@/lib/agenda/bloqueio'
import { podemOcuparDesde } from '@/lib/appointments/core'
import { lerEmAndamento } from '@/lib/agenda/ler-em-andamento'
import { EmAndamentoAgora } from '@/components/shared/em-andamento-agora'
import { nomesDosRegistros } from '@/lib/nomes-dos-registros'
import { getCachedBranchProfessionals, getCachedRoomsByBranch } from '@/lib/cached-queries'
import { ler } from '@/lib/db'
import { unidadesParaLer, nomeNaTela } from '@/lib/unidades/da-tela'
import { fusoComum, fusoValido } from '@/lib/unidades/fuso'
import { quemConcluiOAtendimento } from '@/lib/equipe/quem-desfaz'
import { filtrosDaAgenda, aplicarFiltrosDaAgenda, bloqueioPassaNoFiltro } from '@/lib/agenda/filtros'
import { tagsAtivasDaRede, comAsArquivadasEmUso } from '@/lib/tags/vocabulario'

type AgendaView = 'day' | 'week'

export default async function AdminAgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string; unidade?: string; profissional?: string; sala?: string; tags?: string }>
}) {
  const { view: rawView, date: rawDate, unidade, ...pedidoDosFiltros } = await searchParams

  const ctx = await portalDaRede()
  // A Agenda em Ver abre a agenda inteira; a vista pessoal (SM2), a quem atende
  // e não tem a Agenda: só os dela, só para ver.
  const agendaOwner = vistaPessoal(ctx, 'agenda')
  if (!can(ctx, 'agenda', 'VIEW') && agendaOwner === null) throw semAcesso()

  const admin       = createAdminClient()
  const view        = ((rawView ?? 'day') as AgendaView)

  // -- Unidades -------------------------------------------------------
  // F72 (D2 da 14ª; H6): as unidades de LEITURA — a desativada com agenda
  // marcada (ou movimento na semana olhada) segue alcançável pelo `?unidade=`,
  // com o selo: o "Ver os agendamentos" da janela de desativar abria a outra.
  const dataPedida = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T12:00:00Z`) : null
  const todasUnidadesComHorario = await unidadesParaLer<{ horario: unknown; fuso: string | null }>(ctx.tenantId!, {
    colunas: 'horario, fuso',
    periodo: dataPedida && !Number.isNaN(dataPedida.getTime())
      ? { de: new Date(dataPedida.getTime() - 8 * 86_400_000), ate: new Date(dataPedida.getTime() + 8 * 86_400_000) }
      : undefined,
  })
  const todasUnidades = todasUnidadesComHorario.map(u => ({ id: u.id, name: nomeNaTela(u), slug: u.slug, ativa: u.ativa }))

  // `?unidade=` recorta a rede a uma unidade — é para onde o dashboard aponta ao
  // se olhar uma unidade, em vez de mandar a pessoa para o portal dela. Aceita
  // id ou slug: quem linka daqui de dentro tem o id, o dashboard tem o slug, e
  // `?unidade=centro` ainda é legível para quem olha a URL. Valor desconhecido
  // cai na rede inteira, em vez de numa tela vazia.
  const unidadeId = todasUnidades.find(b => b.id === unidade || b.slug === unidade)?.id ?? ''
  // Cada coluna leva o horário DA unidade: a grade sombreia o fechado dela e
  // marca o encaixe (A26 da 6ª simulação).
  const comHorario = (b: { id: string; name: string; slug: string; ativa: boolean }) =>
    ({ ...b, horario: normalizarHorario(todasUnidadesComHorario.find(x => x.id === b.id)?.horario), fuso: fusoValido(todasUnidadesComHorario.find(x => x.id === b.id)?.fuso) })
  const branches  = (unidadeId ? todasUnidades.filter(b => b.id === unidadeId) : todasUnidades).map(comHorario)
  const branchIds = branches.map(b => b.id)
  // A grade do dia abre no horário de funcionamento: o mais cedo e o mais tarde
  // entre as unidades mostradas, estendido pelos agendamentos (D5, 2026-10-28).
  const janela = janelaDaGrade(todasUnidadesComHorario.filter(b => branchIds.includes(b.id)).map(b => normalizarHorario(b.horario)))

  // O fuso da tela (F62): o das unidades mostradas, se é um só; senão, Brasília.
  const fusosMostrados = todasUnidadesComHorario.filter(b => branchIds.includes(b.id)).map(b => fusoValido(b.fuso))
  const fuso = fusoComum(fusosMostrados)
  const fusosMistos = new Set(fusosMostrados).size > 1

  // "Hoje" no fuso das unidades mostradas (F62: o de todas, se é um só; senão,
  // Brasília). Com `toISOString()` o dia virava às 21h em Brasília e a agenda
  // passava a abrir no dia seguinte.
  const todayStr    = dayKeyTZ(new Date(), fuso)
  const selectedStr = rawDate ?? todayStr

  // Meio-dia UTC como âncora do dia escolhido: longe das bordas, o parse não
  // escorrega para o dia anterior nem para o seguinte por causa do offset.
  const selected = new Date(selectedStr + 'T12:00:00Z')

  // -- Intervalo de datas a buscar -----------------------------------
  let startDate: Date
  let endDate: Date

  if (view === 'week') {
    // Segunda-feira da semana do dia selecionado
    const dow    = weekdayTZ(selected, fuso)         // 0=dom, 1=seg, ...
    const diff   = (dow === 0 ? -6 : 1 - dow)  // shift para segunda
    const monday = addDaysTZ(selected, diff, fuso)
    startDate    = startOfDayTZ(monday, fuso)
    endDate      = endOfDayTZ(addDaysTZ(monday, 6, fuso), fuso)
  } else {
    startDate = startOfDayTZ(selected, fuso)
    endDate   = endOfDayTZ(selected, fuso)
  }
  // Unidades em fusos diferentes (F62): o dia de cada agendamento é o da
  // unidade dele. A busca alarga 3 h para cada lado (a maior diferença entre os
  // fusos do Brasil) e a grade recorta pelo dia de cada unidade.
  if (fusosMistos) {
    startDate = new Date(startDate.getTime() - 3 * 3_600_000)
    endDate   = new Date(endDate.getTime() + 3 * 3_600_000)
  }

  if (branchIds.length === 0) {
    return (
      <div style={{ padding: 40, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
        Nenhuma unidade ativa cadastrada.
      </div>
    )
  }

  // -- Agendamentos do intervalo -------------------------------------
  // O embed de `users` precisa nomear a FK: `appointments` referencia `users`
  // duas vezes (professional_id e created_by_id) e o PostgREST recusa o embed
  // ambíguo com PGRST201. Sem checar o `error`, isso virava uma agenda vazia.
  // Na vista pessoal, só os dela (`agendaOwner`).

  // Os filtros (o Heitor, 18/11: "Então precisa arrumar"; e a regra das Tags),
  // na CONSULTA e só entre as opções da tela: quem atende nas unidades
  // mostradas ("Atende" por unidade, §9.1; na vista pessoal, o filtro de
  // profissional não existe), as salas da unidade escolhida (sem
  // unidade escolhida, as salas são de cada uma e o filtro não aparece —
  // princípio 7) e o vocabulário de tags da rede, lido no servidor.
  const umaUnidade = branches.length === 1 ? branches[0]! : null
  // Quem atende em cada unidade da tela também diz em quais colunas o bloqueio
  // da pessoa aparece (D6 da 55ª): por isso se lê também na vista pessoal.
  const [listasDeQuemAtende, salasDaUnidade, tagsDaRede] = await Promise.all([
    Promise.all(branchIds.map(id => getCachedBranchProfessionals(id, ctx.tenantId!))),
    umaUnidade ? getCachedRoomsByBranch(umaUnidade.id, ctx.tenantId!) : Promise.resolve(null),
    comAsArquivadasEmUso(ctx.tenantId!, tagsAtivasDaRede(ctx.tenantId!)),
  ])
  const quemAtende = agendaOwner ? null : [...new Map(
    listasDeQuemAtende.flatMap(l => (l ?? []) as { id: string; name: string }[]).map(p => [p.id, { id: p.id, name: p.name }]),
  ).values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const salasDaTela = umaUnidade ? ((salasDaUnidade ?? []) as { id: string; name: string }[]).map(r => ({ id: r.id, name: r.name })) : null
  const filtros = filtrosDaAgenda(pedidoDosFiltros, {
    profissionais: quemAtende ? quemAtende.map(p => p.id) : null,
    salas:         salasDaTela ? salasDaTela.map(s => s.id) : null,
    tags:          tagsDaRede,
  })

  //
  // Em páginas até o fim (2026-10-22), como a da unidade: com `.limit(1000)`,
  // a semana de uma rede movimentada perdia os últimos horários, e o dia
  // aparecia livre. A ordem tem desempate pelo id.
  // Falha para a tela: com o erro só no log, a agenda aparecia VAZIA — e agenda
  // vazia é informação ("dia livre"), não sintoma.
  const apptsRaw = await lerTodas((de, ate) => {
    let apptsQuery = admin
      .from('appointments')
      .select('id, scheduled_at, duration_min, started_at, completed_at, arrived_at, cancellation_reason, status, source, branch_id, procedure_id, client_id, professional_id, price, procedures(name), clients(name, tags), users!appointments_professional_id_fkey(name), rooms(name, is_active)')
      .in('branch_id', branchIds)
      // Quem se sobrepõe ao período, de qualquer duração (`podemOcuparDesde`,
      // 25/11): o atendimento que começou antes e continua aparece em cada dia
      // que ocupa (`agendamentosNoDia`) — sem ele o dia parecia livre.
      .or(podemOcuparDesde(startDate.getTime()))
      .lte('scheduled_at', endDate.toISOString())
    if (agendaOwner) apptsQuery = apptsQuery.eq('professional_id', agendaOwner)
    apptsQuery = aplicarFiltrosDaAgenda(apptsQuery, filtros)
    return apptsQuery.order('scheduled_at', { ascending: true }).order('id').range(de, ate)
  }, 'carregar a agenda da rede')

  // O selo da ficha de saúde no bloco (2026-10-21): só o estado, do banco.
  const brutos = (apptsRaw ?? []) as unknown as { id: string; client_id: string | null; status: string }[]
  const [selos, jaPagos, menores] = await Promise.all([
    selosDaFicha(ctx.tenantId!, brutos),
    // O que já foi pago antes (D12): a janela não o mostra como valor a cobrar.
    // D4 da 21ª: e o em aberto da venda (o valor só a quem recebe).
    pagosAntes(admin, brutos.map(a => a.id), { tenantId: ctx.tenantId!, mostraOValor: podeReceber(ctx) }),
    // A menor de idade (decisão 2 do Heitor, 2026-11-05).
    menoresDaAgenda(ctx.tenantId!, brutos.map(a => a.client_id)),
  ])
  const appointments = brutos.map(a => ({ ...a, ficha: selos[a.id] ?? null, pagoAntes: jaPagos.get(a.id) ?? null, menor: (a.client_id && menores[a.client_id]) || null })) as unknown as ComponentProps<typeof AdminAgendaView>['appointments']

  // O bloqueio pontual (decisão 3 da 7ª), com de quem é. Na vista pessoal, só os dela.
  // O da sala, na coluna da unidade dela; o da pessoa, em cada coluna em que
  // ela atende (D6 da 55ª; AG-08, Decisão C1: vale em todas as unidades dela) —
  // por isso se leem também os de quem atende aqui, feitos noutra unidade.
  const quemAtendePorUnidade = Object.fromEntries(branchIds.map((id, i) =>
    [id, ((listasDeQuemAtende[i] ?? []) as { id: string }[]).map(p => p.id)]))
  const todosOsBloqueios = await bloqueiosDoPeriodo(ctx.tenantId!, {
    de: startDate.toISOString(), ate: endDate.toISOString(), unidades: branchIds,
    profissionais: [...new Set(Object.values(quemAtendePorUnidade).flat())],
  })
  const bloqueiosVistos = (agendaOwner ? todosOsBloqueios.filter(b => b.professionalId === agendaOwner) : todosOsBloqueios)
    .filter(b => bloqueioPassaNoFiltro(b, filtros))
    .map(b => ({ ...b, unidades: unidadesDoBloqueio(b, quemAtendePorUnidade, branchIds) }))
    .filter(b => b.unidades.length > 0)
  const salasDosBloqueios = [...new Set(bloqueiosVistos.map(b => b.roomId).filter((x): x is string => !!x))]
  const [nomesDosBloqueios, salasLidas] = await Promise.all([
    nomesDosRegistros(ctx.tenantId!, { membros: bloqueiosVistos.map(b => b.professionalId) }),
    salasDosBloqueios.length
      ? ler(admin.from('rooms').select('id, name').in('id', salasDosBloqueios).in('branch_id', branchIds), 'buscar as salas bloqueadas') as Promise<{ id: string; name: string }[] | null>
      : Promise.resolve([] as { id: string; name: string }[]),
  ])
  const bloqueios = bloqueiosVistos.map(b => ({
    ...b,
    rotulo: b.roomId
      ? `${(salasLidas ?? []).find(s => s.id === b.roomId)?.name ?? 'Sala'} bloqueada · ${b.motivo}`
      : `Bloqueado · ${(b.professionalId && nomesDosBloqueios.membros[b.professionalId]) || 'Profissional'} · ${b.motivo}`,
  }))
  // "Bloquear horário" daqui com UMA unidade na tela (a clínica de uma unidade
  // vive no /admin — H3): a lista de quem atende e das salas dela.
  const umaSo = branches.length === 1 ? branches[0]! : null
  const paraBloquear = umaSo && umaSo.ativa && ctx.permissions.agenda === 'MANAGE'
    ? {
        branchId: umaSo.id,
        profissionais: ((await getCachedBranchProfessionals(umaSo.id, ctx.tenantId!)) ?? []).map(p => ({ id: p.id as string, name: p.name as string })),
        salas: ((await getCachedRoomsByBranch(umaSo.id, ctx.tenantId!)) ?? []).map(r => ({ id: r.id as string, name: r.name as string })),
      }
    : null

  // "Em andamento" acima da grade (o Heitor, 25/11): as unidades da tela juntas,
  // AGORA, qualquer que seja o dia aberto; na vista pessoal, só os dela.
  const agoraDaLeitura = new Date()
  const emAndamentoAgora = await lerEmAndamento({ tenantId: ctx.tenantId!, unidades: branchIds, profissional: agendaOwner, agora: agoraDaLeitura })

  return (
    <>
      <RealtimeRefresher topicos={['agenda']} />
      <AdminAgendaView
        view={view}
        selectedDate={selectedStr}
        todayStr={todayStr}
        branches={branches}
        todasUnidades={todasUnidades}
        unidadeId={unidadeId}
        appointments={appointments}
        janela={janela}
        podeAgendar={ctx.permissions.agenda === 'MANAGE'}
        vistaDela={agendaOwner !== null}
        meuId={ctx.internalUserId ?? null}
        podeConcluir={can(ctx, 'atendimento', 'MANAGE')}
        podeCadastrarCliente={can(ctx, 'clients', 'MANAGE')}
        abreOAtendimento={can(ctx, 'atendimento', 'VIEW')}
        // A9 da 20ª: sem iniciar e concluir (o Atendimento em Gerenciar), a janela diz quem conclui (os da unidade escolhida, ou os da rede).
        quemConclui={can(ctx, 'atendimento', 'MANAGE') ? null : await quemConcluiOAtendimento(ctx.tenantId!, unidadeId || null)}
        bloqueios={bloqueios}
        paraBloquear={paraBloquear}
        filtros={filtros}
        opcoesDosFiltros={{ profissionais: quemAtende, salas: salasDaTela, tags: tagsDaRede }}
        emAndamento={<EmAndamentoAgora itens={emAndamentoAgora} agora={agoraDaLeitura.toISOString()} relogioDaTela={fuso}
          base={can(ctx, 'atendimento', 'VIEW') ? '/admin/agenda' : null} mostrarUnidade={branches.length > 1} style={{ marginBottom: 16 }} />}
      />
    </>
  )
}

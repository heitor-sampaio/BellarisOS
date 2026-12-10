import { notFound } from 'next/navigation'
import { unidadesParaCriar } from '@/lib/unidades/da-tela'
import { nomesDasSessoesDoPlano } from '@/lib/plano-de-tratamento/nome-da-sessao-no-servidor'
import { idOu404 } from '@/lib/id-da-rota'
import { can, podeReceber, podeVerClinico, temRecurso } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { montaPlano } from '@/lib/plano-de-tratamento/quem-monta'
import { quemDesfazNoCaixa, quemCompletaOCadastro } from '@/lib/equipe/quem-desfaz'
import { textoDeQuemCompletaOCadastro } from '@/lib/equipe/textos-de-quem-pode'
import { comOCaminhoDoCadastro } from '@/lib/documentos/caminho-do-cadastro'
import { quemCancelaNosCartoes } from '@/lib/plano-de-tratamento/quem-cancela-na-ficha'
import { veOsDocumentos, dispensaDocumentos } from '@/lib/documentos/acesso'
import { getPagoComCreditoDoCliente } from '@/lib/metrics/fechamento-extra'
import { idadeEm, formatBRL } from '@estetica-os/utils'
import { responsavelDaFicha } from '@/lib/clients/menor'
import { indicacaoDaFicha } from '@/lib/clientes/indicacao-da-ficha'
import { unificacoesDaFicha } from '@/lib/clients/unificacoes'
import { historicoDoCancelamento } from '@/lib/pacotes/cancelamento'
import { linhaDoHistoricoDoPacote } from '@/lib/pacotes/de-fora'
import { pacotesEmAndamento, pacoteDaFicha, type PacoteLido } from '@/lib/clientes/pacotes-da-ficha'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { getDoCliente } from '@/lib/metrics/unidade'
import { financeiroDaFicha } from '@/lib/clientes/financeiro-da-ficha'
import { subtituloDoPagamento } from '@/lib/clientes/pagamento-na-linha-do-tempo'
import { CLIENT_DOCS_BUCKET, getSignedUrls } from '@/lib/storage'
import { ehAnexoClinico, atendimentoDoAnexo } from '@/lib/clientes/anexos'
import { fusoDaUnidade, fusosDasUnidades, fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { regrasDoPacoteDaRede, pacoteVencidoDaFicha } from '@/lib/pacotes/regras-da-rede'
import { sessoesPresas } from '@/lib/pacotes/regras'
import { ClientProfile } from '@/components/branch/client-profile'
import { pedidoLgpdDaFicha } from '@/lib/lgpd/aviso-do-pedido'
import { eventosDeConfirmacaoEChegada, eventoDaAvaliacao, eventosDeRemarcacao, comAutores, comOFusoDoAgendamento, linkDoAtendimento, horarioQueFoiAgendado, profissionalQueFoiAgendado, unidadeQueFoiAgendada, subtituloDoAgendamento, nomeDeQuemAtendia, horaQueFoiAgendada } from '@/lib/clients/historico-do-agendamento'
import { notasDosProcedimentos } from '@/lib/avaliacao/leitura'
import { historicoDosAgendamentos, remarcacoesDosAgendamentos, trocasDosAgendamentos, nomesDosProfissionais } from '@/lib/clients/autores-do-historico'
import { BUSINESS_TZ } from '@/lib/datetime'
import { marcarOsDeAntes } from '@/lib/clientes/proximos-da-ficha'
import { prePagosDoCliente } from '@/lib/pre-pago/leitura'
import { oportunidadesDoCliente } from '@/lib/crm/oportunidades-do-cliente'
import { procedimentosParaPlano } from '@/lib/checkout/procedimentos-do-plano'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import type { ProfileClient, ProfileStats, ProfileAppointment, ProfilePackage, ClientHistoryEvent } from '@/components/branch/client-profile'
import type { ClientDocumentItem } from '@/components/branch/client-documents-tab'
import { buildRecordForms, type RawMreEntry } from '@/lib/record-forms'
import { lerOsEmAndamento } from '@/lib/prontuario/em-andamento'
import { lotesDosAtendimentos } from '@/lib/prontuario/lotes-dos-atendimentos'
import { planejamentosAbriveisDasFichas } from '@/lib/injetaveis/alcance'
import { alergiasDaAnamnese, paraAnamneseGeral } from '@/lib/anamnese-geral'
import { fichaDePreAtendimento } from '@/lib/pre-atendimento/ficha'
import { createAdminClient as clienteDeServico } from '@/lib/supabase/admin'
import { documentosDoCliente, assinadosDoCliente } from '@/lib/documentos/leitura'
import { envioPelaConversaLigado } from '@/lib/documentos/link-pela-conversa'

const SUBTITULO_DO_CANAL: Record<string, string> = {
  CLINICA: 'Na tela', PAPEL: 'No papel', PORTAL: 'Pelo portal', LINK: 'Por link',
}
import { fidelidadeDoPerfil } from '@/lib/fidelidade/leitura'
import { registrarAcessoAoProntuario, acessosAoProntuario } from '@/lib/prontuario/acessos'
import { anotacoesEVersoes } from '@/lib/prontuario/anotacoes-e-versoes'
import { anotacoesDosPlanos } from '@/lib/prontuario/anotacoes-dos-planos'
import { nomeDosProcedimentos, nomeDadoAoPlano } from '@/lib/plano-de-tratamento/nome'
import { getEmAbertoDosPacotes } from '@/lib/metrics/pacote-em-aberto'
import { getFinanceiroDoPlano } from '@/lib/metrics/plano'
import { abaDaFicha } from '@/lib/clientes/aba-da-ficha'
import { assertAbreAFicha, fichaSoDoProntuario, soOProntuarioDaFicha } from '@/lib/clientes/ficha-so-do-prontuario'
import { lerAcessoPendente } from '@/lib/clients/acesso-pendente'
import type { ClientProfileProps } from '@/components/branch/client-profile'
import { podeEstornar, podeDarBaixa } from '@/lib/financeiro/so-os-meus'

const UPCOMING_STATUSES = ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS']

export default async function AdminClientProfilePage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ aba?: string | string[]; unidadeDoPlano?: string | string[] }>
}) {
  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const ctx     = await portalDaRede()
  // A ficha abre com o Clientes em Ver ou o Prontuário em Ver; sem o Clientes,
  // é só a aba Prontuário (o clínico é do Prontuário — CLAUDE.md §11, o Heitor,
  // 2026-11-23: "cada passo do atendimento, um módulo").
  assertAbreAFicha(ctx)
  const soProntuario = fichaSoDoProntuario(ctx)
  // C77 (F65): o servidor monta o que a aba ABERTA mostra — a Visão geral
  // (o topo da ficha) sempre; a linha do tempo, os links assinados dos
  // documentos, as negociações e o que é só do prontuário, na aba deles. Era
  // tudo a cada abertura, e o anexar esperava a ficha inteira se refazer.
  const sp  = await searchParams
  const aba = soProntuario ? 'fichas' : abaDaFicha(sp.aba)

  const admin = createAdminClient()

  // Cliente por id + tenant (sem trava de unidade).
  //
  // Erro de consulta não é cliente inexistente: com o erro descartado, uma
  // recusa do PostgREST virava um 404 e a ficha sumia sem explicação.
  const { data: raw, error: clientErr } = await admin
    .from('clients')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle()
  if (clientErr) throw new Error('Não foi possível carregar o cliente: ' + clientErr.message)
  if (!raw) notFound()

  const client: ProfileClient = {
    id:                raw.id,
    name:              raw.name,
    phone:             raw.phone,
    email:             raw.email ?? null,
    document:          raw.document ?? null,
    documentoTipo:     (raw.documento_tipo as ProfileClient["documentoTipo"]) ?? null,
    documentoNumero:   raw.documento_numero ?? null,
    birthDate:         raw.birth_date ?? null,
    gender:            raw.gender ?? null,
    tags:              (raw.tags as string[]) ?? [],
    notes:             raw.notes ?? null,
    isActive:          raw.is_active,
    createdAt:         raw.created_at,
    clienteDesde:      raw.cliente_desde ?? null,
    zipCode:           raw.zip_code ?? null,
    address:           raw.address ?? null,
    addressNumber:     raw.address_number ?? null,
    addressComplement: raw.address_complement ?? null,
    neighborhood:      raw.neighborhood ?? null,
    city:              raw.city ?? null,
    state:             raw.state ?? null,
    temAcesso:         !!raw.auth_id,
    // A4 da 31ª (princípios 3 e 7): o acesso que ainda espera a pessoa (a senha pelo e-mail, ou não entrou).
    acessoPendente:    soProntuario ? null : await lerAcessoPendente(admin, { authId: raw.auth_id ?? null, primeiroAcessoEm: raw.app_account_created_at ?? null }),
    // O responsável legal da menor (decisão 2 do Heitor, 2026-11-05).
    responsavel:       responsavelDaFicha(raw),
    // A indicação (decisão do Heitor, 2026-11-10): quem a indicou e quem ela indicou, com o prêmio.
    indicacao:         await indicacaoDaFicha(ctx.tenantId!, raw.id as string, raw),
  }

  const [
    appts,
    fidelidade,
    medRecord,
    pkgs,
    docsRaw,
    branchesRaw,
    activePlansRaw,
    allPlansHistRaw,
  ] = await Promise.all([
    ler(admin
      .from('appointments')
      .select('id, branch_id, scheduled_at, status, price, treatment_plan_id, created_at, completed_at, cancelled_at, confirmed_at, arrived_at, professional_id, client_confirmed_at, procedure_rating, client_rating, client_feedback, procedures(name), professional:users!professional_id(name)')
      .eq('client_id', id)
      .order('scheduled_at', { ascending: false })
      .limit(60), 'carregar os agendamentos do cliente'),

    // Nulo com o programa desligado ou sem o módulo no cargo: a ficha não mostra pontos.
    fidelidadeDoPerfil(ctx, id),

    ler(admin
      .from('medical_records')
      .select('id, general_anamnesis, entries:medical_record_entries(appointment_id, notes, intercurrences, queixas, form_data, created_at)')
      .eq('client_id', id)
      .maybeSingle(), 'carregar o prontuário'),

    ler(admin
      .from('client_packages')
      .select('id, branch_id, total_sessions, used_sessions, expires_at, purchased_at, cancelado_em, cancelamento_motivo, cancelamento, de_fora, usadas_antes, valor_referencia, branches(fuso), service_packages(name, procedure_id, price, procedures(name, duration_min)), package_sessions(status, appointment_id, preco)')
      .eq('client_id', id)
      .order('purchased_at', { ascending: false })
      .limit(10), 'carregar os pacotes'),

    ler(admin
      .from('client_documents')
      .select('id, name, category, file_path, file_name, file_size, mime_type, uploaded_by:users!uploaded_by(name), created_at, enviado_em, enviado_por_nome, momento, atendimento:appointments!client_documents_appointment_id_fkey(id, scheduled_at, branch_id, procedures(name))')
      .eq('client_id', id)
      .is('apagado_em', null)
      .order('created_at', { ascending: false }), 'carregar os documentos'),

    // Onde se vende, dá crédito e agenda: as unidades ATIVAS (lib/unidades/da-tela).
    unidadesParaCriar(ctx.tenantId!),

    ler(admin
      .from('treatment_plans')
      .select('id, status, name, treatment_plan_sessions(id, treatment_plan_session_procedures(procedure_id, price, procedures(name, duration_min)))')
      .eq('client_id', id)
      .eq('status', 'ACCEPTED')
      .order('created_at', { ascending: false })
      .limit(1), 'carregar o plano aceito'),

    ler(admin
      .from('treatment_plans')
      .select('id, status, created_at, updated_at, aceito_em, name, cancelado_em, cancelamento_motivo, cancelamento')
      .eq('client_id', id)
      .order('created_at', { ascending: false }), 'carregar o histórico de planos'),
  ])

  // A ficha é da REDE (H16; "Nada se prende a clients.branch_id", CLAUDE.md
  // §5): a unidade de cadastro não decide nada aqui (auditoria das regras,
  // 18/11). Com duas ou mais unidades, quem grava por unidade PERGUNTA (D1 e
  // A14 da 8ª simulação): a venda, o crédito, os pontos, o voucher, a sessão —
  // e o plano NOVO, que nasce na unidade em que se cria (atendimento.md, "O
  // plano nasce na unidade em que se cria"): a escolhida em "Unidade do plano"
  // (`?unidadeDoPlano=`, que também troca o catálogo do editor). Com uma só,
  // é ela.
  const unidadesAtivas = (branchesRaw ?? []) as { id: string; name: string; slug: string }[]
  const perguntaAUnidade = unidadesAtivas.length > 1
  const pedidaDoPlano = typeof sp.unidadeDoPlano === 'string' ? sp.unidadeDoPlano : null
  const unidadeDoPlano = perguntaAUnidade
    ? (unidadesAtivas.find(u => u.id === pedidaDoPlano) ?? null)
    : (unidadesAtivas[0] ?? null)
  // O CONTEXTO de links e leituras (o `slug` das actions, o catálogo): a do
  // plano, senão a primeira ativa — nunca para gravar por unidade.
  const effBranch = unidadeDoPlano ?? unidadesAtivas[0] ?? null
  const branchId  = effBranch?.id ?? ''
  const slug      = effBranch?.slug ?? ''

  // KPIs
  // O dinheiro do cliente vem do banco, pela regra do sistema (§13.1): LTV é
  // o que ele PAGOU desde sempre (sem estorno — o mesmo LTV do dashboard) e o
  // ticket é serviço dos concluídos ÷ concluídos. A ficha somava "preço dos
  // atendimentos + lançamentos pagos sem agendamento" no JS: contava estorno,
  // contava atendimento que nunca foi pago, e dividia por outra base.
  const doCliente = await getDoCliente(ctx.tenantId!, id)
  const age              = idadeEm(client.birthDate)

  const stats: ProfileStats = {
    totalSessions: doCliente.atendimentos,
    totalInvested: doCliente.ltv,
    mediaPorAtendimento: doCliente.mediaPorAtendimento,
    receitaServico: doCliente.receitaServico,
    atendimentosCobrados: doCliente.atendimentosCobrados,
    age,
  }

  // A32 da 7ª (sobra da A36 da 6ª): a sessão de plano com dois procedimentos
  // diz os dois ("Criolipólise + Drenagem"), e não só o do agendamento.
  const nomesDasSessoes = await nomesDasSessoesDoPlano(createAdminClient(), (appts ?? []).map(a => a.id as string))
  // D3 da 30ª (FU-02): a hora de cada agendamento no relógio da unidade dele.
  const fusos = await fusosDasUnidades(ctx.tenantId)
  const allAppointments: ProfileAppointment[] = (appts ?? []).map(a => ({
    id:               a.id,
    scheduledAt:      a.scheduled_at,
    price:            parseFloat(String(a.price ?? 0)),
    status:           a.status,
    procedureName:    nomesDasSessoes.get(a.id as string) ?? (a.procedures as { name?: string } | null)?.name ?? '—',
    professionalName: (a.professional as { name?: string } | null)?.name ?? '—',
    // A15 da 25ª: a unidade do agendamento (a ficha a diz na rede de duas ou mais).
    branchId:         (a.branch_id as string | null) ?? null,
    fuso:             fusos[a.branch_id as string] ?? null,
  }))

  // A16 da 31ª (AG-55): o em aberto de um dia anterior sai dos próximos (marcado; a ficha o mostra à parte).
  const upcomingAppointments = marcarOsDeAntes(allAppointments.filter(a => UPCOMING_STATUSES.includes(a.status)), new Date(), BUSINESS_TZ)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))  // próximo primeiro
  // O "Histórico de procedimentos" é o que ela FEZ (J-26): o cancelado (o
  // em duplicidade, inclusive) e a falta ficam na linha do tempo.
  const recentAppointments   = allAppointments
    .filter(a => a.status === 'COMPLETED')
    .slice(0, 30)

  let activePackage: ProfilePackage | null = null
  const pkgsArray = Array.isArray(pkgs) ? pkgs : pkgs ? [pkgs] : []
  const now = new Date()
  // O pacote cancelado (F2b) não está em andamento: fica só no histórico.
  // Itens 8 e 9 da auditoria: as regras do pacote da rede (o aviso do em aberto e o cancelar do vencido).
  const regrasDoPacote = await regrasDoPacoteDaRede(ctx.tenantId!)
  const pacoteVencido = can(ctx, 'financial', 'MANAGE')
    ? await pacoteVencidoDaFicha(ctx.tenantId!, pkgsArray as unknown as Parameters<typeof pacoteVencidoDaFicha>[1], regrasDoPacote)
    : null
  // D17 da 28ª: TODOS os pacotes em andamento (dois iguais, os dois) — cada um, um cartão na ficha.
  const pacotesDaFicha: ProfilePackage[] = pacotesEmAndamento(pkgsArray as unknown as PacoteLido[], now).map(pacoteDaFicha)
  // A41 da 11ª: o crediário do pacote ainda em aberto (só a quem recebe — o dinheiro é do caixa, A39 da 7ª).
  // A5 da 37ª: na rede que só libera depois de pago, a sessão presa não oferece "Agendar" — a quem vê a ficha.
  if ((podeReceber(ctx) || !regrasDoPacote.crediarioLibera) && pacotesDaFicha.length > 0) {
    const emAbertoDos = await getEmAbertoDosPacotes(ctx.tenantId!, pacotesDaFicha.map(p => p.id))
    for (const pacote of pacotesDaFicha) {
      const emAberto = emAbertoDos[pacote.id] ?? null
      pacote.sessoesPresas = sessoesPresas(regrasDoPacote, emAberto?.valor ?? 0)
      if (!podeReceber(ctx)) continue
      const unidade = (pkgsArray.find(p => p.id === pacote.id) as { branch_id?: string | null } | undefined)?.branch_id ?? null
      // CX1: o aviso leva ao PDV da unidade do pacote, onde as parcelas dele estão.
      pacote.emAberto = emAberto ? { ...emAberto, unidadeId: unidade, liberaAsSessoes: regrasDoPacote.crediarioLibera } : null
    }
  }
  activePackage = pacotesDaFicha[0] ?? null
  const outrosPacotes = pacotesDaFicha.slice(1)

  if (!activePackage && activePlansRaw && activePlansRaw.length > 0) {
    type RawSessProc = { procedure_id: string; price: string; procedures: { name: string; duration_min: number } | null }
    type RawSess     = { id: string; treatment_plan_session_procedures: RawSessProc[] }
    const plan       = activePlansRaw[0] as unknown as { id: string; status: string; name: string | null; treatment_plan_sessions: RawSess[] }
    const sessions   = plan.treatment_plan_sessions ?? []
    // D1 da 48ª (AT-21, princípio 3): as sessões pela fonte única (`metrics_financeiro_do_plano`):
    // a feita é a concluída OU a iniciada e interrompida; era só a concluída (0/3 com uma gasta).
    const sessoesDoPlano = (await getFinanceiroDoPlano(ctx.tenantId!, plan.id)).sessoes
    const firstProc  = sessions[0]?.treatment_plan_session_procedures?.[0] ?? null
    const allProcNames = [...new Set(sessions.flatMap(s =>
      s.treatment_plan_session_procedures.map(p => p.procedures?.name ?? '—')
    ))]
    // Pelos procedimentos (A36): era "Botox + 1 mais". D3 da 82ª (PL-19, princípio 3): o nome que a rede deu
    // vem antes; o cartão dizia "Limpeza de pele + Drenagem linfática" com o plano renomeado.
    const planName = nomeDadoAoPlano(plan.name) ?? nomeDosProcedimentos(allProcNames) ?? 'Tratamento'
    activePackage = {
      id:            plan.id,
      name:          planName,
      totalSessions: sessoesDoPlano.total,
      usedSessions:  sessoesDoPlano.feitas,
      scheduledSessions: sessoesDoPlano.agendadas,
      procedureId:   firstProc?.procedure_id ?? '',
      procedureName: planName,
      price:         Number(firstProc?.price ?? 0),
      durationMin:   firstProc?.procedures?.duration_min ?? 60,
      planId:        plan.id,
      planStatus:    plan.status,
    }
  }

  const mreEntries  = (medRecord?.entries as RawMreEntry[] | null) ?? []

  const apptNameById = new Map(allAppointments.map(a => [a.id, a.procedureName]))
  // Prontuário é dado sensível de saúde: sem o módulo, nem carrega.
  const canViewRecords = podeVerClinico(ctx)
  // Quem viu o prontuário fica registrado (lib/prontuario/acessos.ts) — só
  // quando ele vai à tela; o admin da rede vê o registro na própria ficha.
  // A30 da 15ª (minimização da LGPD, sem mudar quem vê): o prontuário só vai à
  // tela, e só se registra, na aba Prontuário (`?aba=fichas`).
  const noProntuario = canViewRecords && aba === 'fichas'
  // D5 da 54ª (Decisão B4; AT-03, UM4): o atendimento EM ANDAMENTO, no topo, para escrever o clínico
  // sem a tela do atendimento (que pede o Atendimento, UM1) — lido agora, fora do cache da ficha.
  const emAndamento = noProntuario ? await lerOsEmAndamento(admin, ctx, id, apptNameById, fusos) : []
  const idsEmAndamento = new Set(emAndamento.map(r => r.appointmentId))
  // D1 da 59ª (FU-02): o dia de cada registro no relógio da unidade do atendimento (era o de Brasília).
  const fusoDoAtendimento = new Map(allAppointments.flatMap(a => a.fuso ? [[a.id, a.fuso] as const] : []))
  const recordForms = noProntuario ? [...emAndamento, ...buildRecordForms(mreEntries.filter(e => !idsEmAndamento.has(e.appointment_id ?? '')), apptNameById, new Map(allAppointments.map(a => [a.id, a.scheduledAt])),
    new Set(allAppointments.filter(a => a.status === 'COMPLETED').map(a => a.id)), fusoDoAtendimento)] : []
  // A33 da 11ª: o lote que cada atendimento usou (a baixa), no prontuário — e o
  // caminho ao "Aplicado em" do lote, a quem abre o Estoque e as Clientes.
  const lotesDosAtendimentosDaFicha = canViewRecords && aba === 'fichas' ? await lotesDosAtendimentos(admin, ctx.tenantId!, recordForms.map(r => r.appointmentId)) : {}
  // O planejador de injetáveis retratado na ficha leva ao planejamento — se
  // ele existe e quem vê pode abri-lo (2026-10-29).
  const planejamentosQueAbrem = canViewRecords && aba === 'fichas'
    ? await planejamentosAbriveisDasFichas(admin, ctx, id, recordForms.map(r => r.ficha))
    : []
  const fichaDeSaudeDaRede = canViewRecords ? await fichaDePreAtendimento(clienteDeServico(), ctx.tenantId!) : null
  const anamneseLida = fichaDeSaudeDaRede ? paraAnamneseGeral(medRecord?.general_anamnesis ?? null, fichaDeSaudeDaRede) : null
  const generalAnamnesis = noProntuario ? anamneseLida : null
  // A exceção: o alerta de alergia, em toda aba a quem vê o prontuário — só o
  // TEXTO dela viaja, e mostrá-lo registra o acesso.
  const alergias = canViewRecords ? alergiasDaAnamnese(anamneseLida) : null
  if (noProntuario || alergias) await registrarAcessoAoProntuario(ctx, id, 'ficha')
  const acessosDoProntuario = aba === 'fichas' ? await acessosAoProntuario(ctx, id) : null

  // O financeiro da cliente — lançamentos, totais, crédito e os atendimentos a
  // receber — é UMA leitura (lib/clientes/financeiro-da-ficha.ts).
  const financeiro = await financeiroDaFicha(ctx, id)
  const { veFinanceiro, transactions, internalCredits, aReceber, comandaParaReceber, planosNaoRecebidos } = financeiro

  type RawDoc = { id: string; name: string; category: string; file_path: string; file_name: string; file_size: number | null; mime_type: string | null; uploaded_by: { name: string } | null; created_at: string; enviado_em: string | null; enviado_por_nome: string | null; momento: string | null; atendimento: { id: string; scheduled_at: string; branch_id: string | null; procedures: { name: string } | null } | null }
  // Anexo clínico (exame, laudo…) é prontuário: sem o módulo, nem sai daqui.
  const rawDocs = ((docsRaw as RawDoc[] | null) ?? []).filter(d => canViewRecords || !ehAnexoClinico(d.category))
  // A35 da 11ª: quantos anexos clínicos ficaram de fora (o recorte), para a aba
  // não dizer "Nenhum documento" quando há — só a contagem, nada do conteúdo.
  const anexosClinicosFora = canViewRecords ? 0 : ((docsRaw as RawDoc[] | null) ?? []).filter(d => ehAnexoClinico(d.category)).length
  // PR1b (a revisão de 2026-11-13): o anexo CLÍNICO mora na aba Prontuário, e
  // a aba Documentos fica com o comum (RG, comprovante, "outro", contrato).
  // O link assinado só na aba que o mostra.
  const docsComuns = rawDocs.filter(d => !ehAnexoClinico(d.category))
  // Só na aba que os mostra: em outra aba, o anexo clínico nem viaja à tela.
  const docsClinicos = canViewRecords && aba === 'fichas' ? rawDocs.filter(d => ehAnexoClinico(d.category)) : []
  const docUrlMap: Record<string, string> = aba === 'documentos' ? await getSignedUrls(CLIENT_DOCS_BUCKET, docsComuns.map(d => d.file_path))
    : aba === 'fichas' ? await getSignedUrls(CLIENT_DOCS_BUCKET, docsClinicos.map(d => d.file_path)) : {}
  const paraOItem = (d: RawDoc): ClientDocumentItem => ({
    id: d.id, name: d.name, category: d.category, fileUrl: docUrlMap[d.file_path] ?? '', fileName: d.file_name,
    fileSize: d.file_size, mimeType: d.mime_type, uploadedBy: d.uploaded_by?.name ?? null, createdAt: d.created_at,
    atendimento: atendimentoDoAnexo(d.atendimento, fusos),
    enviadoEm:   d.enviado_em,
    enviadoPor:  d.enviado_por_nome,
    momento:     d.momento,
    appointmentId: d.atendimento?.id ?? null,
  })
  const documents = docsComuns.map(paraOItem)
  const anexosClinicos = docsClinicos.map(paraOItem)
  // PR2: as anotações e as versões de antes, só na aba que as mostra.
  // A6 da 50ª (PT-02, §11): a anotação clínica dos planos, a quem tem o Prontuário — sem o Atendimento, os Tratamentos não abrem.
  const anotacoesDosPlanosDaFicha = noProntuario ? await anotacoesDosPlanos(admin, ctx, id) : []
  const anotacoesEVersoesDaFicha = canViewRecords && aba === 'fichas'
    ? await anotacoesEVersoes(admin, ctx.tenantId!, recordForms.map(r => r.appointmentId))
    : undefined

  const PAYMENT_METHOD_LABELS: Record<string, string> = {
    CASH: 'Dinheiro', PIX: 'Pix', DEBIT_CARD: 'Débito',
    CREDIT_CARD: 'Crédito', INTERNAL_CREDIT: 'Crédito interno',
  }

  const appAccountCreatedAt = raw.app_account_created_at as string | null

  type RawHistoryPlan  = { id: string; status: string; created_at: string; updated_at: string | null; aceito_em?: string | null; name: string | null; cancelado_em: string | null; cancelamento_motivo: string | null; cancelamento: unknown }

  let evIdx = 0
  const uid = (prefix: string) => `${prefix}-${evIdx++}`
  const history: ClientHistoryEvent[] = []

  history.push({ id: uid('cc'), date: raw.created_at, type: 'CLIENT_CREATED', title: 'Cliente cadastrado', subtitle: null, amount: null, link: null })

  if (appAccountCreatedAt) {
    history.push({ id: uid('aa'), date: appAccountCreatedAt, type: 'APP_ACCOUNT', title: 'Primeiro acesso ao app', subtitle: null, amount: null, link: null })
  }

  // F17-3: as notas que a cliente deu a cada procedimento, dos atendimentos que ela confirmou.
  // Abrir a tela do atendimento é do Atendimento em Ver (UM1, 23/11): sem ele, o
  // histórico e o anexo do atendimento ficam sem o link (o texto continua).
  const abreOAtendimento = can(ctx, 'atendimento', 'VIEW')
  const naLinhaDoTempo = aba === 'historico'
  const notasDasAvaliacoes = !naLinhaDoTempo ? new Map<string, never[]>() : await notasDosProcedimentos(admin,
    ((appts ?? []) as { id: string; client_confirmed_at?: string | null }[]).filter(a => a.client_confirmed_at).map(a => a.id))
  // F64: a hora do agendamento no relógio da unidade DELE (a ficha é da clínica, H5).
  // D5 da 52ª (princípio 3): o "Agendamento" diz como foi agendado — o horário, quem atendia e o
  // relógio da unidade de então —, não o remarcado nem o trocado.
  const idsDosAgendamentos = (appts ?? []).map(a => a.id as string)
  const [remarcacoes, trocas] = !naLinhaDoTempo ? [[], []] : await Promise.all([
    remarcacoesDosAgendamentos(admin, idsDosAgendamentos), trocasDosAgendamentos(admin, idsDosAgendamentos),
  ])
  const unidadeDaEpoca = new Map((appts ?? []).map(a => [a.id as string,
    unidadeQueFoiAgendada(a.id, (a as { branch_id?: string | null }).branch_id ?? null, trocas)] as [string, string | null]))
  const quemAtendia = new Map((appts ?? []).map(a => [a.id as string,
    profissionalQueFoiAgendado(a.id, (a as { professional_id?: string | null }).professional_id ?? null, trocas)] as [string, { id: string | null } | null]))
  const nomesDeQuemAtendia = !naLinhaDoTempo ? new Map<string, string>()
    : await nomesDosProfissionais(admin, ctx.tenantId!, [...new Set([...quemAtendia.values()].map(q => q?.id).filter((id): id is string => !!id))])
  const fusoDoAgendamento = new Map<string, string>()
  // D3 da 74ª: o relógio da tela, para a hora agendada dizer o dela quando é outro.
  const fusoDaTela = naLinhaDoTempo ? await fusoDaRede(ctx.tenantId) : null
  for (const b of naLinhaDoTempo ? new Set([...(appts ?? []).map(a => (a as { branch_id?: string | null }).branch_id ?? null), ...unidadeDaEpoca.values()]) : []) {
    fusoDoAgendamento.set(b ?? '', await fusoDaUnidade(ctx.tenantId, b))
  }
  for (const a of (appts ?? [])) {
    const proc   = (a.procedures as { name?: string } | null)?.name ?? '—'
    const prof   = (a.professional as { name?: string } | null)?.name ?? '—'
    const label  = proc
    history.push(...eventosDeConfirmacaoEChegada(
      { id: a.id, procedureName: proc, confirmed_at: a.confirmed_at ?? null, arrived_at: a.arrived_at ?? null }, linkDoAtendimento(abreOAtendimento, '/admin', a.id)))
    // A avaliação que a cliente deixou no app, com o comentário (J-26).
    const avaliacao = eventoDaAvaliacao({ id: a.id, procedureName: proc, client_confirmed_at: a.client_confirmed_at,
      procedure_rating: a.procedure_rating, client_rating: a.client_rating, client_feedback: a.client_feedback,
      notas_dos_procedimentos: notasDasAvaliacoes.get(a.id) ?? [] }, linkDoAtendimento(abreOAtendimento, '/admin', a.id))
    if (avaliacao) history.push(avaliacao)

    if (a.status === 'COMPLETED' && a.completed_at) {
      history.push({ id: uid('ac'), date: a.completed_at, type: 'APPOINTMENT_COMPLETED', title: `Atendimento: ${label}`, subtitle: `com ${prof}`, amount: parseFloat(String(a.price ?? 0)), link: linkDoAtendimento(abreOAtendimento, '/admin', a.id), agendamentoId: a.id })
    } else if (a.status === 'CANCELLED' && a.cancelled_at) {
      history.push({ id: uid('ax'), date: a.cancelled_at, type: 'APPOINTMENT_CANCELLED', title: `Cancelado: ${label}`, subtitle: null, amount: null, link: linkDoAtendimento(abreOAtendimento, '/admin', a.id), agendamentoId: a.id })
    } else if (a.status === 'NO_SHOW') {
      history.push({ id: uid('an'), date: a.scheduled_at, type: 'APPOINTMENT_NO_SHOW', title: `Não compareceu: ${label}`, subtitle: null, amount: null, link: linkDoAtendimento(abreOAtendimento, '/admin', a.id), agendamentoId: a.id })
    } else {
      const agendadoPara = horarioQueFoiAgendado(a.id, a.scheduled_at, remarcacoes)
      history.push({ id: uid('as'), date: a.created_at ?? a.scheduled_at, type: 'APPOINTMENT_SCHEDULED', title: `Agendamento: ${label}`,
        subtitle: subtituloDoAgendamento(
          agendadoPara ? horaQueFoiAgendada(agendadoPara, fusoDoAgendamento.get(unidadeDaEpoca.get(a.id) ?? ''),
            [fusoDaTela, fusoDoAgendamento.get((a as { branch_id?: string | null }).branch_id ?? '')]) : null,
          nomeDeQuemAtendia(quemAtendia.get(a.id) ?? null, (a as { professional_id?: string | null }).professional_id ?? null, prof, nomesDeQuemAtendia)),
        amount: null, link: linkDoAtendimento(abreOAtendimento, '/admin', a.id), agendamentoId: a.id })
    }
  }

  for (const tx of transactions) {
    if (tx.isPaid) {
      history.push({ id: uid('pay'), date: tx.paidAt ?? tx.createdAt, type: 'PAYMENT', title: tx.procedureName ? `Pagamento: ${tx.procedureName}` : (tx.description || 'Pagamento recebido'), subtitle: subtituloDoPagamento(tx, tx.paymentMethod ? (PAYMENT_METHOD_LABELS[tx.paymentMethod] ?? tx.paymentMethod) : null), amount: tx.amount, link: null, fuso: tx.fuso ?? null })
    }
  }

  for (const plan of ((allPlansHistRaw as RawHistoryPlan[] | null) ?? [])) {
    if (plan.status === 'DRAFT' || plan.status === 'PROPOSED') {
      history.push({ id: uid('pp'), date: plan.created_at, type: 'PLAN_PROPOSED', title: 'Plano de tratamento proposto', subtitle: nomeDadoAoPlano(plan.name), amount: null, link: null })
    } else if (plan.status === 'ACCEPTED') {
      history.push({ id: uid('pa'), date: plan.aceito_em ?? plan.updated_at ?? plan.created_at, type: 'PLAN_ACCEPTED', title: 'Plano de tratamento aceito', subtitle: nomeDadoAoPlano(plan.name), amount: null, link: null })
    } else if (plan.cancelado_em) {
      // O plano fechado cancelado (D4 da 9ª): a conta, como o do pacote.
      const cancelado = historicoDoCancelamento(plan, plan.name?.trim() || 'Plano de tratamento', formatBRL, 'Plano')
      if (cancelado) history.push({ id: uid('pc'), type: 'PLAN_CANCELLED', link: null, ...cancelado })
    } else if (plan.status === 'CANCELLED' || plan.status === 'REJECTED') {
      history.push({ id: uid('pc'), date: plan.updated_at ?? plan.created_at, type: 'PLAN_CANCELLED', title: 'Plano de tratamento cancelado', subtitle: nomeDadoAoPlano(plan.name), amount: null, link: null })
    }
  }

  for (const pkg of pkgsArray) {
    const sp      = pkg.service_packages as { name?: string; price?: number } | null
    const pkgDate = (pkg as { purchased_at?: string | null }).purchased_at ?? undefined
    if (pkgDate) {
      history.push({ id: uid('pkg'), date: pkgDate, type: 'PACKAGE_PURCHASED', link: null, ...linhaDoHistoricoDoPacote(pkg as { de_fora?: boolean; total_sessions: number; usadas_antes?: number }, sp?.name ?? 'Pacote', Number(sp?.price ?? 0)) })
    }
    const cancelado = historicoDoCancelamento(pkg as { cancelado_em?: string | null }, sp?.name ?? 'Pacote', formatBRL)
    if (cancelado) history.push({ id: uid('pkgc'), type: 'PACKAGE_CANCELLED', link: null, ...cancelado })
  }

  // Termos e contratos assinados (os novos e o legado do checkout antigo).
  // A linha do tempo (doc-03, 2026-11-02: "o histórico não é dado clínico, é
  // o histórico de ações feitas no cliente dentro do sistema"): o "Assinado:
  // <título>" aparece a quem vê a ficha. A linha leva só o título do modelo e
  // o canal — nada do conteúdo.
  for (const doc of naLinhaDoTempo ? await assinadosDoCliente(ctx.tenantId, id) : []) {
    history.push({ id: uid('ct'), date: doc.assinadoEm, type: 'CONSENT_SIGNED', title: `Assinado: ${doc.titulo}`, subtitle: doc.canal ? SUBTITULO_DO_CANAL[doc.canal] ?? null : null, amount: null, link: null })
  }

  // 8. O "Unificar com a ficha" do cadastro (A23 da 7ª simulação), da corrente de eventos.
  for (const u of naLinhaDoTempo ? await unificacoesDaFicha(admin, ctx.tenantId!, id) : []) {
    history.push({ id: uid('un'), date: u.date, type: 'CLIENT_UNIFIED', title: 'Ficha unificada pelo cadastro', subtitle: u.subtitle, amount: null, link: null, autor: u.autor })
  }

  // Quem fez cada ação (J-27): o nome que appointment_history guardou.
  // E as remarcações, de quando para quando, com quem remarcou (A2 da 31ª).
  const historicoDosAg = !naLinhaDoTempo ? [] : await historicoDosAgendamentos(admin, (appts ?? []).map(a => a.id as string))
  // D4 da 47ª (FU-02): cada evento de agendamento no relógio da unidade DELE, não no do portal de quem olha.
  const fusoDoEvento = new Map((appts ?? []).map(a => [a.id as string, fusoDoAgendamento.get((a as { branch_id?: string | null }).branch_id ?? '') ?? ''] as [string, string]))
  history.push(...eventosDeRemarcacao(historicoDosAg,
    new Map((appts ?? []).map(a => [a.id as string, (a.procedures as { name?: string } | null)?.name ?? '—'])),
    id => linkDoAtendimento(abreOAtendimento, '/admin', id),
    // D5 da 73ª: o "Remarcado de…" refeito no relógio da unidade do agendamento.
    new Map([...fusoDoEvento].filter(([, f]) => !!f))))
  const clientHistory = !naLinhaDoTempo ? [] : comOFusoDoAgendamento(comAutores(history, historicoDosAg), new Map([...fusoDoEvento].filter(([, f]) => !!f)))
    .sort((a, b) => b.date.localeCompare(a.date))

  // Procedimentos e insumos do editor de plano — a aba Planejamento monta o
  // plano do cliente sem depender de nenhum atendimento. O catálogo e o preço
  // são os da unidade em que o plano NOVO nasce (a "Unidade do plano", a mesma que
  // a aba passa a `salvarPlanoNovo`): D4 da 14ª (F73), princípio 3 — com o
  // catálogo da rede inteira, o editor oferecia o que o servidor recusa. O
  // plano que já existe abre com o catálogo da unidade dele (`getPlanoParaEditar`).
  const planoProcs = await procedimentosParaPlano(ctx.tenantId!, unidadeDoPlano?.id ?? null)

  // Negociacoes desta pessoa: ser cliente nao encerra o funil -- reativacao e
  // abrir oportunidade nova para quem ja comprou.
  const oportunidades = aba === 'oportunidades' ? await oportunidadesDoCliente(ctx, client.id) : []

  // O resto do que a ficha mostra, de uma vez (C77): eram leituras uma atrás
  // da outra no meio da montagem da tela.
  // Os documentos da cliente: de quem vê a ficha, com os Documentos no plano
  // (o Heitor, 2026-11-16: o módulo Documentos é o dos MODELOS; colher não pede
  // permissão de documento). Dispensar é de quem responde pelos modelos.
  const veTermos = veOsDocumentos(ctx)
  const [pedidoLgpd, termosItens, pelaConversa, prePagos, quemDesfaz, pagoComCredito] = await Promise.all([
    pedidoLgpdDaFicha(ctx, id),
    veTermos ? documentosDoCliente(ctx.tenantId!, id) : Promise.resolve([]),
    veTermos ? envioPelaConversaLigado(ctx.tenantId!) : Promise.resolve(false),
    prePagosDoCliente(ctx.tenantId!, id),
    podeReceber(ctx) && !can(ctx, 'financial', 'MANAGE') ? quemDesfazNoCaixa(ctx.tenantId!, ctx.branchId ?? null) : Promise.resolve(null),
    getPagoComCreditoDoCliente(ctx.tenantId!, id),
  ])

  // D5 da 42ª (DP-08): a quem pedir o cancelamento é quem alcança a unidade DO
  // cartão (o plano, o pacote), não a do portal. A7 da 62ª: e a sessão do
  // pré-pago, pela unidade da venda.
  let quemCancelaOPrePago: Record<string, string[]> | null = null
  if (quemDesfaz) {
    const cartoes = [activePackage, ...outrosPacotes].filter((c): c is ProfilePackage => !!c)
    const unidadeDoCartao = (c: ProfilePackage): string | null => c.planId
      ? ((activePlansRaw?.[0] as { branch_id?: string | null } | undefined)?.branch_id ?? null)
      : ((pkgsArray.find(p => p.id === c.id) as { branch_id?: string | null } | undefined)?.branch_id ?? null)
    const vendas = prePagos.map(v => ({ id: v.id, unidadeId: v.branchId }))
    const quem = await quemCancelaNosCartoes(ctx.tenantId!, [...cartoes.map(c => ({ id: c.id, unidadeId: unidadeDoCartao(c) })), ...vendas], ctx.branchId ?? null)
    for (const c of cartoes) c.quemCancela = quem.get(c.id) ?? []
    quemCancelaOPrePago = Object.fromEntries(vendas.map(v => [v.id, quem.get(v.id) ?? []]))
  }

  // Sem o Clientes, a ficha inteira não chega a ser desenhada: vai só o
  // nome e o clínico (`soOProntuarioDaFicha`, a lista do que fica).
  // A10 da 20ª: sem editar, o aviso do que falta diz quem completa o cadastro;
  // D2 da 66ª: e o "faltam dados" da aba Documentos também.
  const quemCompletaACadastro = can(ctx, 'clients', 'MANAGE') ? null : await quemCompletaOCadastro(ctx.tenantId!, null)

  const ficha = (
    <ClientProfile
      client={client}
      abreOAtendimento={abreOAtendimento}
      pedidoLgpd={pedidoLgpd}
      branchId={branchId}
      stats={stats}
      upcomingAppointments={upcomingAppointments}
      recentAppointments={recentAppointments}
      allAppointments={allAppointments}
      recordForms={recordForms}
      lotesDosAtendimentos={lotesDosAtendimentosDaFicha}
      podeAbrirLote={can(ctx, 'stock', 'VIEW') && can(ctx, 'clients', 'VIEW')}
      anexosClinicosFora={anexosClinicosFora}
      anexosClinicos={anexosClinicos}
      anotacoesEVersoes={anotacoesEVersoesDaFicha}
      anotacoesDosPlanos={anotacoesDosPlanosDaFicha}
      podeAnotar={can(ctx, 'medical_records', 'MANAGE') && canViewRecords}
      podeVerProntuario={canViewRecords}
      planejamentosQueAbrem={planejamentosQueAbrem}
      acessosAoProntuario={acessosDoProntuario}
      generalAnamnesis={generalAnamnesis}
      // UM4: responde a ficha de saúde quem tem o Prontuário em Gerenciar (a permissão de salvarAnamneseGeral).
      podeEditarFichaDeSaude={can(ctx, 'medical_records', 'MANAGE') && canViewRecords}
      fichaDeSaudeAtual={noProntuario ? fichaDeSaudeDaRede : null}
      alergias={alergias}
      fidelidade={fidelidade}
      activePackage={activePackage}
      outrosPacotes={outrosPacotes}
      transactions={transactions}
      veFinanceiro={veFinanceiro}
      totaisFinanceiros={financeiro.totais}
      internalCredits={internalCredits}
      documents={documents}
      termos={veTermos
          // D2 da 66ª (DD-02): o "faltam dados" com o caminho, como na janela do agendamento.
          ? { itens: comOCaminhoDoCadastro(termosItens, { clienteId: id, podeCompletar: can(ctx, 'clients', 'MANAGE'), quemCompleta: textoDeQuemCompletaOCadastro(quemCompletaACadastro) }), podeDispensar: dispensaDocumentos(ctx), pelaConversa, portalNoPlano: temRecurso(ctx, 'portal') }
          : null}
      canGrantCredit={ctx.permissions.financial === 'MANAGE'}
      branches={(branchesRaw ?? []) as { id: string; name: string }[]}
      currentBranchId={perguntaAUnidade ? '' : branchId}
      slug={slug}
      canManageProcedures={can(ctx, 'medical_records', 'MANAGE')}
      // Anexo clínico: o Prontuário em Gerenciar (e em Ver).
      podeAnexarClinico={can(ctx, 'medical_records', 'MANAGE') && canViewRecords}
      podeAnexarComum={can(ctx, 'clients', 'MANAGE')}
      portalNoPlano={temRecurso(ctx, 'portal')}
      planProcedures={planoProcs.procedures}
      planProducts={planoProcs.products}
      podeReceber={podeReceber(ctx)}
      // UM3: monta o plano quem tem o Atendimento em Gerenciar na unidade;
      // sem a unidade escolhida, o Atendimento em Gerenciar basta, e a gravação confere.
      podeMontarPlano={montaPlano(ctx, unidadeDoPlano?.id ?? null)}
      // Os injetáveis são de quem realiza o atendimento (o Heitor, 2026-11-23).
      podeEditarInjetaveis={can(ctx, 'atendimento', 'MANAGE') && canViewRecords}
      // O plano novo nasce na unidade escolhida (com duas ou mais, a ficha pergunta).
      unidadeDoPlano={unidadeDoPlano?.id ?? ''}
      unidadesDoPlano={perguntaAUnidade ? unidadesAtivas.map(u => ({ id: u.id, name: u.name })) : []}
      aReceber={aReceber}
      comandaParaReceber={comandaParaReceber}
      planosNaoRecebidos={planosNaoRecebidos}
      podeReceberAtendimento={podeReceber(ctx)}
      perguntaAUnidade={perguntaAUnidade}
      prePagos={prePagos}
      podeAgendar={can(ctx, 'agenda', 'MANAGE')}
      podeEditarCadastro={can(ctx, 'clients', 'MANAGE')}
      // A10 da 20ª: sem editar, o aviso do que falta diz quem completa o cadastro.
      quemCompletaOCadastro={quemCompletaACadastro}
      podeExportarProntuario={can(ctx, 'medical_records', 'MANAGE')}
      podeVerPlanos={can(ctx, 'atendimento', 'VIEW')}
      podeIniciarAtendimento={can(ctx, 'atendimento', 'MANAGE')}
      podeCancelarPacote={podeEstornar(ctx)}
      pacoteVencido={pacoteVencido}
      podeRemarcar={can(ctx, 'financial', 'MANAGE')}
      // A32 e A35 da 12ª: estornar (o Financeiro em Gerenciar) e receber a parcela na ficha — quem dá baixa (CX2: o PDV ou o Financeiro em Gerenciar, `podeDarBaixa`, a mesma régua de markTransactionPaid).
      podeEstornar={podeEstornar(ctx)}
      podeReceberParcela={podeDarBaixa(ctx)}
      quemDesfaz={quemDesfaz}
      quemCancelaOPrePago={quemCancelaOPrePago}
      pagoComCredito={pagoComCredito}
      isNetworkWide={ctx.branchId === null}
      clientHistory={clientHistory}
      opportunities={oportunidades}
      // CRM-03 (18/11): as oportunidades são dado do CRM — sem ele (ou fora do plano), a aba some.
      veOportunidades={can(ctx, 'crm', 'VIEW') && temRecurso(ctx, 'oportunidades')}
    />
  )

  return (
    <>
      <RealtimeRefresher topicos={['agenda', 'pacotes']} />
      {soProntuario ? <ClientProfile {...soOProntuarioDaFicha(ficha.props as ClientProfileProps)} /> : ficha}
    </>
  )
}

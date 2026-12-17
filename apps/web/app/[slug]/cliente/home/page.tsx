import { getTenantContext, assertClient } from '@/lib/auth'
import { unidadesParaLer } from '@/lib/unidades/da-tela'
import { AvisoUnidadeDesativada } from '@/components/client-portal/unidade-desativada'
import { createAdminClient } from '@/lib/supabase/admin'
import { avulsosDoPlano, textoDoAvulso } from '@/lib/checkout/plano-e-avulso'
import { ler, lerTodas, contar } from '@/lib/db'
import Link from 'next/link'
import { CalendarDays, ChevronRight, ClipboardList, FileSignature, MapPin, MessageCircle, Sparkles } from 'lucide-react'
import { formatBRL, formatDia } from '@estetica-os/utils'
import { aUnidadeDoEndereco, comMensagem } from '@/lib/clientes/a-unidade'
import { CartaoDaUnidade } from '@/components/client-portal/cartao-da-unidade'
import { preAtendimentoPendente, dadosDaOfertaNoApp, agendamentoDaFichaDeSaude } from '@/lib/pre-atendimento/ficha'
import { ofereceAFichaNoApp } from '@/lib/pre-atendimento/oferta-no-app'
import { OfertaDaFichaDeSaude } from '@/components/client-portal/oferta-da-ficha-de-saude'
import { configDaRede, saldoDoCliente } from '@/lib/fidelidade/leitura'
import { STATUS_DO_PROXIMO, jaPassouDaHora, horarioPassouSemAtender, separarAgendaDoPortal } from '@/lib/clientes/agenda-do-portal'
import { fusoValido } from '@/lib/unidades/fuso'
import { boasVindas, nomeParaSaudar } from '@/lib/saudacao'
import { nomesDasSessoesDoPlano } from '@/lib/plano-de-tratamento/nome-da-sessao-no-servidor'
import { contagemDoPago, textoDoParaAgendar, textoDoPacoteNoApp } from '@/lib/pre-pago/contagem'
import { getFinanceiroDoPlano, type FinanceiroDoPlano } from '@/lib/metrics/plano'
import { getCreditoInternoDoCliente } from '@/lib/metrics/unidade'
import { bonusDosCreditosDaCliente } from '@/lib/creditos/bonus-da-cliente'
import { restantesDoPacoteDeFora } from '@/lib/pacotes/de-fora'
import { regrasDoPacoteDaRede } from '@/lib/pacotes/regras-da-rede'
import { recusaDaSessaoNaoLiberadaNoApp } from '@/lib/pacotes/regras'
import { getEmAbertoDosPacotes } from '@/lib/metrics/pacote-em-aberto'
import { quemMarcaAsSessoes } from '@/lib/plano-de-tratamento/textos'
import { agendavelPeloApp } from '@/lib/clientes/agendavel-no-app'
import { validoAteDaProposta, avisoDaPropostaVencida, diasDaValidadeDoPlano } from '@/lib/plano-de-tratamento/validade'
import { textoDoIndiqueUmaAmiga } from '@/lib/fidelidade/indicacao'
import { nomeDoPlanoNoApp, descontoDoPlanoNoApp, procedimentosDoPlanoEmOrdem } from '@/lib/plano-de-tratamento/nome'
import { combinadoDoPlano, totalComOCombinado } from '@/lib/plano-de-tratamento/desconto-combinado'
import { textoDoParaAvaliar, textoDoPrePagoNoApp, textoDaSessaoAAgendarNoApp, TEXTO_DO_EM_ANDAMENTO_NO_APP } from '@/lib/clientes/textos-do-app'
import { Dica } from '@/components/shared/dica'
import { NotaDoFuso } from '@/components/shared/fuso'
import { relogioForaDeBrasilia } from '@/lib/unidades/hora-da-unidade'
import { falaDaRedeDoPortal } from '@/lib/clientes/nome-da-rede'
import type { FalaDaRede } from '@/lib/clientes/fala-da-rede'
import { textoDoParaAssinarNoApp, STATUS_ANTES_DO_ATENDIMENTO, STATUS_PARA_ASSINAR_NO_APP } from '@/lib/documentos/para-assinar-no-app'

// -- Helpers --------------------------------------------------------
/** No relógio da unidade (F62). */
function fmtDateTime(iso: string, fuso: string) {
  const d = new Date(iso)
  return {
    date: d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: fuso }),
    time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso }),
  }
}

// -- Types ----------------------------------------------------------
type NextAppt = {
  id:           string
  scheduled_at: string
  procedures:   { name: string } | null
  professionals: { name: string } | null
  /** A unidade do agendamento (A53 da 8ª): pode não ser a do endereço. */
  branch_id?:   string
  /** A situação e a duração (A46 da 24ª: o horário que acabou sem a equipe registrar). */
  status?:       string
  duration_min?: number | null
  /** A hora real do concluído (A30 da 14ª: o cartão "para avaliar" diz a hora). */
  completed_at?: string | null
  branches?:    { name: string; address: string | null; city: string | null; state: string | null; is_active?: boolean; fuso?: string | null } | null
}

/**
 * D4 da 26ª: o relógio do agendamento é o da unidade DELE (a ficha é da rede,
 * e o agendamento pode ser de outra unidade que não a do endereço). Era o da
 * unidade do endereço: "08:00" no Início para a avaliação das 09:00 do Setor
 * Bueno, aberto pelo endereço de Cuiabá. Sem a unidade, o do endereço.
 */
const fusoDoAgendamentoOu = (fusoDoEndereco: string) =>
  (a: { branches?: { fuso?: string | null } | null }) => a.branches?.fuso ? fusoValido(a.branches.fuso) : fusoDoEndereco

type AgendamentoDoCartao = NextAppt & { status: string }

/**
 * O que pode ir ao cartão do Início: o em aberto que já começou e pode ainda
 * não ter acabado (o "Em andamento" do Heitor, 25/11: "de qualquer dia (o de
 * 30 horas que começou ontem entra)"), o de hoje que passou da hora (A51) e o
 * primeiro que ainda vai começar. Quem decide em qual grupo cada um cai é
 * `separarAgendaDoPortal`, a regra da Agenda.
 *
 * O que já começou vem da janela que alcança o fim mais longe: as últimas 24
 * horas (o início de hoje em qualquer fuso) ou a maior duração em aberto da
 * cliente, a que for maior. A janela vai inteira (`lerTodas`): filtrar depois
 * de um lote cortado perderia o de 30 horas (decisão do Claude, 25/11).
 */
async function agendamentosDoCartao(
  admin: ReturnType<typeof createAdminClient>, clientId: string, agora: Date,
): Promise<AgendamentoDoCartao[]> {
  const campos = 'id, scheduled_at, status, duration_min, branch_id, branches(name, address, city, state, is_active, fuso), procedures(name), professionals:users!professional_id(name)'
  const ate = agora.toISOString()
  const [futuro, maisLongo] = await Promise.all([
    ler(admin.from('appointments').select(campos)
      .eq('client_id', clientId).in('status', [...STATUS_DO_PROXIMO])
      .gt('scheduled_at', ate)
      .order('scheduled_at').order('id')
      .limit(1), 'buscar o próximo agendamento'),
    ler(admin.from('appointments').select('duration_min')
      .eq('client_id', clientId).in('status', [...STATUS_DO_PROXIMO])
      .lte('scheduled_at', ate)
      .order('duration_min', { ascending: false, nullsFirst: false })
      .limit(1).maybeSingle(), 'buscar a maior duração em aberto') as Promise<{ duration_min: number | null } | null>,
  ])
  const alcance = Math.max(24 * 60, maisLongo?.duration_min || 60) * 60_000
  const jaComecados = await lerTodas((de, fim) => admin.from('appointments').select(campos)
    .eq('client_id', clientId).in('status', [...STATUS_DO_PROXIMO])
    .gte('scheduled_at', new Date(agora.getTime() - alcance).toISOString())
    .lte('scheduled_at', ate)
    .order('scheduled_at').order('id')
    .range(de, fim), 'buscar os agendamentos em andamento')
  return [...jaComecados, ...(futuro ?? [])] as unknown as AgendamentoDoCartao[]
}

/**
 * A7 da 63ª (DC-04, princípio 3): algum documento a assinar tem um atendimento
 * por vir — o do agendamento dele, uma sessão do plano ou do pacote dele, ainda
 * não iniciado? Só então o cartão diz "antes do seu atendimento".
 */
async function documentoAntesDeUmAtendimento(admin: ReturnType<typeof createAdminClient>, clientId: string): Promise<boolean> {
  type Aberto = { appointment_id: string | null; treatment_plan_id: string | null; client_package_id: string | null }
  const abertos = await lerTodas<Aberto>((de, fim) => admin.from('issued_documents')
    .select('appointment_id, treatment_plan_id, client_package_id')
    .eq('client_id', clientId).in('status', [...STATUS_PARA_ASSINAR_NO_APP])
    .order('id').range(de, fim), 'ler os documentos para assinar')
  const unicos = (l: (string | null)[]) => [...new Set(l.filter((x): x is string => !!x))]
  const agendamentos = new Set(unicos(abertos.map(d => d.appointment_id)))
  const planos = unicos(abertos.map(d => d.treatment_plan_id))
  const pacotes = unicos(abertos.map(d => d.client_package_id))
  if (pacotes.length) {
    const sessoes = await lerTodas<{ appointment_id: string | null }>((de, fim) => admin.from('package_sessions')
      .select('appointment_id').in('client_package_id', pacotes).not('appointment_id', 'is', null)
      .order('appointment_id').range(de, fim), 'ler as sessões agendadas dos pacotes')
    for (const s of sessoes) if (s.appointment_id) agendamentos.add(s.appointment_id)
  }
  const ligados = [
    agendamentos.size ? `id.in.(${[...agendamentos].join(',')})` : null,
    planos.length ? `treatment_plan_id.in.(${planos.join(',')})` : null,
  ].filter(Boolean).join(',')
  if (!ligados) return false
  // O que ficou para trás sem ninguém marcar falta nem conclusão não é "por vir"
  // (revisão da 63ª): a janela é a das últimas 24 horas, o início de hoje em
  // qualquer fuso (a mesma do cartão da agenda), para o de hoje que já chegou.
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const porVir = await ler(admin.from('appointments').select('id')
    .eq('client_id', clientId).in('status', [...STATUS_ANTES_DO_ATENDIMENTO]).or(ligados)
    .gte('scheduled_at', desde)
    .limit(1), 'buscar o atendimento por vir dos documentos')
  return (porVir ?? []).length > 0
}

type ActivePackage = {
  id:             string
  total_sessions: number
  used_sessions:  number
  expires_at:     string | null
  service_packages: { name: string } | null
  /** As sessões livres (A63): a próxima diz o procedimento a agendar. */
  package_sessions: {
    session_number: number; status: string; appointment_id: string | null
    procedures: { id: string; name: string; visible_on_client_app: boolean; is_active: boolean; branch_id: string | null } | null
  }[] | null
}

type ActivePlan = {
  id:         string
  status:     string
  created_at: string
  /** D3 da 52ª: os dias de validade de quando foi proposto (nulo: o plano de antes). */
  validade_dias?: number | null
  /** A55 da 12ª: o nome que a clínica deu e o desconto, no cartão. */
  name?:      string | null
  desconto?:  number | string | null
  /** 22ª A20: o desconto do plano combinado no editor (o proposto mostra o total com ele). */
  desconto_combinado_tipo?:  string | null
  desconto_combinado_valor?: number | string | null
  // Os procedimentos vêm das SESSÕES. `treatment_plan_items` é legado: nenhum
  // código escreve nela desde que o plano passou a ser por sessão, e a lista
  // aqui aparecia sem nenhum procedimento.
  // Só o que a cliente pode ver: procedimento e preço. A anotação do
  // profissional (`professional_notes`) e a da sessão são clínicas (D-18).
  treatment_plan_sessions: Array<{
    sort_order: number | null
    /** O agendamento da sessão (A45: feita, agendada ou a agendar). */
    appointments?: { status: string; scheduled_at: string; completed_at: string | null; branches?: { fuso?: string | null } | null } | null
    treatment_plan_session_procedures: Array<{ price: number | string | null; sort_order?: number | null; procedures: { name: string; visible_on_client_app?: boolean | null; is_active?: boolean | null } | null }>
  }>
}

// -- Page -----------------------------------------------------------
export default async function ClientHomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const ctx = await getTenantContext()
  assertClient(ctx)
  // CA1: o NOME da rede no lugar de "clínica".
  const fala = await falaDaRedeDoPortal(slug)

  const admin = createAdminClient()
  // A unidade do endereço (o slug é único no sistema, §5): o procedimento do
  // pacote se agenda por aqui se é da rede ou desta unidade (A63).
  const unidadeDoEndereco = await ler(admin.from('branches').select('id, fuso').eq('slug', slug).maybeSingle(), 'buscar a unidade do endereço') as { id: string; fuso: string | null } | null
  // O relógio da unidade do endereço (F62): o "hoje" e as horas da tela.
  const fuso = fusoValido(unidadeDoEndereco?.fuso)
  const fusoDoAgendamento = fusoDoAgendamentoOu(fuso)

  const agora = new Date()
  const [clientRes, candidatosDoCartao, pendingConfirmRes, packagesRes, plansRes, saldoDePontos, prePagosRes] = await Promise.all([
    ler(admin.from('clients').select('name, tenant_id, gender').eq('id', ctx.clientId!).single(), 'buscar o cliente'),
    agendamentosDoCartao(admin, ctx.clientId!, agora),
    ler(admin.from('appointments')
      .select('id, scheduled_at, completed_at, branch_id, branches(name, address, city, state, fuso), procedures(name), professionals:users!professional_id(name)')
      .eq('client_id', ctx.clientId!)
      .eq('status', 'COMPLETED')
      .is('client_confirmed_at', null)
      .order('scheduled_at', { ascending: false })
      .limit(5), 'buscar os atendimentos a confirmar'),
    ler(admin.from('client_packages')
      .select('id, total_sessions, used_sessions, expires_at, de_fora, service_packages(name, procedures(name)), package_sessions(session_number, status, appointment_id, procedures(id, name, visible_on_client_app, is_active, branch_id))')
      .eq('client_id', ctx.clientId!)
      // O pacote cancelado (F2b) não é tratamento em curso.
      .is('cancelado_em', null)
      .order('purchased_at', { ascending: false })
      .limit(5), 'buscar os pacotes'),
    ler(admin.from('treatment_plans')
      .select('id, status, created_at, validade_dias, name, desconto, desconto_combinado_tipo, desconto_combinado_valor, treatment_plan_sessions(sort_order, appointments!treatment_plan_sessions_appointment_id_fkey(status, scheduled_at, completed_at, branches(fuso)), treatment_plan_session_procedures(price, sort_order, procedures(name, visible_on_client_app, is_active)))')
      .eq('client_id', ctx.clientId!)
      .in('status', ['PROPOSED', 'ACCEPTED'])
      .order('created_at', { ascending: false })
      .limit(3), 'buscar os planos'),
    // O saldo é a soma do extrato — não mais loyalty_accounts.balance.
    saldoDoCliente(ctx.clientId!, admin),
    // Procedimentos pré-pagos (2026-09-30): o que ele ainda tem para agendar.
    ler(admin.from('procedure_sales')
      .select('id, quantity, expires_at, procedures(name), procedure_sale_units(status, appointment_id)')
      .eq('client_id', ctx.clientId!)
      .order('sold_at', { ascending: false })
      .limit(10), 'buscar os procedimentos pré-pagos'),
  ])

  const clientName   = (clientRes as { name: string } | null)?.name ?? 'você'
  // Sem o tratamento ("Dona Ivone" é Ivone) e com as boas-vindas pelo sexo (D17/D19).
  const firstName    = nomeParaSaudar(clientName) || 'você'
  const bemVinda     = boasVindas((clientRes as { gender: string | null } | null)?.gender)
  // A sessão de plano com mais de um procedimento diz todos (A36).
  // A regra é a da Agenda (D14, A51 e o "Em andamento" do Heitor, 25/11), no
  // relógio da unidade de cada agendamento (F62, D4 da 26ª).
  const { emAndamento: andamento, proximos } = separarAgendaDoPortal(candidatosDoCartao, agora, fusoDoAgendamento)
  const nomesDasSessoes = await nomesDasSessoesDoPlano(admin, [
    andamento[0]?.id ?? '', proximos[0]?.id ?? '', ...((pendingConfirmRes ?? []) as unknown as NextAppt[]).map(a => a.id),
  ])
  const comONomeDaSessao = <T extends NextAppt>(a: T): T =>
    nomesDasSessoes.has(a.id) ? { ...a, procedures: { ...a.procedures, name: nomesDasSessoes.get(a.id)! } } : a
  const proximoAppt  = proximos[0] ? comONomeDaSessao(proximos[0]) : null
  // O Heitor, 25/11: "A home mostra "Em andamento" no lugar de "Próximo
  // agendamento" enquanto ele dura." O cartão mostra este.
  const emAndamentoAppt = andamento[0] ? comONomeDaSessao(andamento[0]) : null
  const nextAppt     = emAndamentoAppt ?? proximoAppt
  const pendingConfirm = ((pendingConfirmRes ?? []) as unknown as NextAppt[]).map(comONomeDaSessao)
  const allPackages  = (packagesRes ?? []) as unknown as ActivePackage[]
  const activePkgs   = allPackages.filter(p => Number(p.used_sessions) < Number(p.total_sessions))
  const activePlans  = (plansRes ?? []) as unknown as ActivePlan[]
  const points       = Number(saldoDePontos ?? 0)
  // O cliente não carrega a rede no token: ela vem da ficha dele. Programa
  // desligado = nenhum sinal de pontos, nem com saldo.
  const redeDoCliente = (clientRes as { tenant_id: string | null } | null)?.tenant_id ?? null
  // A5 da 37ª (PA-13): na rede que só libera o pacote do crediário depois de
  // pago, a sessão presa não oferece "Agendar"; o cartão diz por quê, a ela.
  const regrasDoPacote = redeDoCliente && activePkgs.length ? await regrasDoPacoteDaRede(redeDoCliente) : null
  const emAbertoDosPacotes = regrasDoPacote && !regrasDoPacote.crediarioLibera
    ? await getEmAbertoDosPacotes(redeDoCliente!, activePkgs.map(p => p.id)) : {}
  const presos = new Map(activePkgs.flatMap(p => {
    const recusa = regrasDoPacote ? recusaDaSessaoNaoLiberadaNoApp(regrasDoPacote, emAbertoDosPacotes[p.id]?.valor ?? 0) : null
    return recusa ? [[p.id, recusa] as const] : []
  }))
  const cfgDaRede = redeDoCliente ? await configDaRede(redeDoCliente, admin) : null
  const fidelidadeLigada = !!cfgDaRede?.enabled
  // A54 da 12ª: o "Indique uma amiga" também no Início — só com o prêmio ligado, e
  // só a recompensa ATIVA (a arquivada não sai, e o app não a promete).
  const indiqueUmaAmiga = fidelidadeLigada && cfgDaRede && redeDoCliente ? textoDoIndiqueUmaAmiga({
    premio: cfgDaRede.indicacao_premio, pontos: cfgDaRede.indicacao_pontos,
    recompensa: cfgDaRede.indicacao_premio === 'RECOMPENSA' && cfgDaRede.indicacao_recompensa_id
      ? ((await ler(admin.from('loyalty_rewards').select('name').eq('id', cfgDaRede.indicacao_recompensa_id)
          .eq('tenant_id', redeDoCliente).eq('is_active', true).maybeSingle(), 'ler a recompensa da indicação')) as { name: string } | null)?.name ?? null
      : null,
  }) : null
  // A46 da 9ª: o crédito na clínica aparece no Início (só estava no Financeiro, e o
  // caminho até lá ficava dentro do detalhe de um plano). A conta é a do Financeiro do app.
  const creditoInterno = redeDoCliente ? await getCreditoInternoDoCliente(redeDoCliente, ctx.clientId!) : 0
  // A20 da 11ª: o bônus do crédito comprado, dito ao lado do saldo.
  const bonusDoCredito = redeDoCliente && creditoInterno > 0 ? await bonusDosCreditosDaCliente(redeDoCliente, ctx.clientId!) : []
  // O plano FECHADO abre (A45): as sessões e o dinheiro dele, de lib/metrics.
  const financeiroDosPlanos = new Map(redeDoCliente ? await Promise.all(activePlans
    .filter(p => p.status === 'ACCEPTED')
    .map(async p => [p.id, await getFinanceiroDoPlano(redeDoCliente, p.id)] as const)) : [])

  const prePagos = ((prePagosRes ?? []) as unknown as {
    id: string; quantity: number; expires_at: string | null; procedures: { name: string } | null; procedure_sale_units: { status: string; appointment_id: string | null }[]
  }[]).map(v => ({ ...v, contagem: contagemDoPago((v.procedure_sale_units ?? []).map(u => ({ status: u.status, agendada: !!u.appointment_id }))),
    // A19: quantos já foram usados (o cartão dizia só os pagos e os para agendar).
    usadas: (v.procedure_sale_units ?? []).filter(u => u.status === 'USADA').length }))
    // A agendada não está "para agendar" (A27), mas o cartão fica enquanto houver alguma em aberto.
    .filter(v => v.contagem.paraAgendar + v.contagem.agendadas > 0)

  const hasActiveTreatments = activePkgs.length > 0 || activePlans.length > 0 || prePagos.length > 0

  // O plano PROPOSTO (D-18): validade da rede e o caminho para falar com a
  // clínica do endereço — o aceite é na clínica.
  // A clínica do endereço também é o cartão "A clínica" do fim da página (J-66).
  const temProposto = activePlans.some(p => p.status === 'PROPOSED')
  // A53 da 8ª: com mais de uma unidade, o próximo agendamento diz onde é.
  const variasUnidades = redeDoCliente
    // A desativada que ainda tem agendamento conta (F72, lib/unidades/da-tela).
    ? (await unidadesParaLer(redeDoCliente)).length > 1
    : false
  const [validadeDias, aUnidade] = await Promise.all([
    temProposto && redeDoCliente
      ? ler(admin.from('tenants').select('plano_validade_dias').eq('id', redeDoCliente).maybeSingle(), 'ler a validade do plano proposto')
          .then(t => Number((t as { plano_validade_dias?: number } | null)?.plano_validade_dias ?? 30))
      : Promise.resolve(30),
    aUnidadeDoEndereco(slug),
  ])
  // O avulso agendado de um procedimento do plano proposto (A68): a cliente
  // não sabia se pagaria os dois — o cartão do plano diz que ele é à parte.
  const avulsosPorPlano = new Map<string, string[]>()
  if (temProposto && redeDoCliente) {
    await Promise.all(activePlans.filter(p => p.status === 'PROPOSED').map(async p => {
      const lista = await avulsosDoPlano(admin, redeDoCliente, p.id)
      if (lista.length) avulsosPorPlano.set(p.id, lista.map(a => textoDoAvulso(a, fuso)))  // D4 da 26ª: o do agendamento vence (`a.fuso`)
    }))
  }

  // Termos e contratos esperando a assinatura dele (§9.4.1), com o de "faltam dados" (o Heitor, 17/12, fora da lista).
  const paraAssinar = await contar(admin.from('issued_documents').select('id', { count: 'exact', head: true })
    .eq('client_id', ctx.clientId!).in('status', [...STATUS_PARA_ASSINAR_NO_APP]), 'contar os documentos para assinar')
  const cartaoParaAssinar = paraAssinar > 0
    ? textoDoParaAssinarNoApp({ quantos: paraAssinar, antesDeUmAtendimento: await documentoAntesDeUmAtendimento(admin, ctx.clientId!) })
    : null
  // A ficha de pré-atendimento que a clínica mandou ao agendar (2026-10-20).
  const preAtendimento = await preAtendimentoPendente(admin, ctx.clientId!)
  // 15ª A33 = 16ª A11: sem pendente (o envio automático desligado), o Início
  // oferece a ficha a quem tem atendimento marcado e não tem ficha válida — o
  // pendente nasce no clique dela. D6 da 48ª: pelo agendamento que a action
  // abre (o agendado ou confirmado por vir), não pelo do cartão ("Na clínica").
  const agendamentoDaFicha = !preAtendimento && redeDoCliente ? await agendamentoDaFichaDeSaude(admin, ctx.clientId!) : null
  const ofertaDaFicha = agendamentoDaFicha && redeDoCliente
    ? ofereceAFichaNoApp({ pendente: false, proximoAgendamentoId: agendamentoDaFicha, ...(await dadosDaOfertaNoApp(admin, redeDoCliente, ctx.clientId!)) })
    : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

      {/* -- Saudação ----------------------------------------------- */}
      <div>
        <h1 style={{
          fontSize:      26,
          fontWeight:    800,
          color:         'var(--text)',
          letterSpacing: '-0.025em',
          marginBottom:  4,
        }}>
          Olá, {firstName}!
        </h1>
        <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
          {bemVinda} ao seu espaço pessoal.
        </p>
      </div>

      {/* -- Pré-atendimento ---------------------------------------- */}
      {preAtendimento && (
        <Link href={`/${slug}/cliente/pre-atendimento`} data-testid="pre-atendimento-pendente" className="card" style={{
          textDecoration: 'none', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12,
          borderColor: 'var(--brand-soft-border)', background: 'var(--brand-soft)',
        }}>
          <ClipboardList size={20} color="var(--brand)" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontWeight: 800, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>
              {preAtendimento.modo === 'CONFIRMAR' ? 'Confirme a sua ficha de saúde' : 'Responda a sua ficha de saúde'}
            </p>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
              {preAtendimento.modo === 'CONFIRMAR' ? 'Algo mudou desde a última vez? Leva um minuto.' : 'Algumas perguntas antes do seu atendimento.'}
            </p>
          </div>
          <ChevronRight size={16} color="var(--brand)" />
        </Link>
      )}

      {ofertaDaFicha && <OfertaDaFichaDeSaude appointmentId={ofertaDaFicha} slug={slug} />}

      {/* -- Documentos para assinar --------------------------------- */}
      {cartaoParaAssinar && (
        <Link href={`/${slug}/cliente/documentos`} data-testid="documentos-para-assinar" className="card" style={{
          textDecoration: 'none', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12,
          borderColor: 'var(--brand-soft-border)', background: 'var(--brand-soft)',
        }}>
          <FileSignature size={20} color="var(--brand)" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontWeight: 800, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>
              {cartaoParaAssinar.titulo}
            </p>
            {/* A7 da 63ª: "antes do seu atendimento" só com um atendimento por vir ligado a um deles. */}
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{cartaoParaAssinar.linha}</p>
          </div>
          <ChevronRight size={16} color="var(--brand)" />
        </Link>
      )}

      {/* -- Pontos de fidelidade ----------------------------------- */}
      {fidelidadeLigada && (
        <Link href={`/${slug}/cliente/fidelidade`} data-testid="cartao-de-pontos" style={{
          textDecoration: 'none',
          background:    'var(--gradient-brand)',
          borderRadius:  14,
          padding:       '16px 20px',
          display:       'flex',
          alignItems:    'center',
          justifyContent: 'space-between',
          color:         'var(--on-brand)',
        }}>
          <div>
            <p style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, opacity: 0.8, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 2 }}>
              Seus pontos
            </p>
            <p style={{ fontSize: 'var(--text-kpi)', fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1 }}>
              {points.toLocaleString('pt-BR')}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs-sz)', fontWeight: 700 }}>
            Ver extrato <ChevronRight size={16} />
          </div>
        </Link>
      )}

      {/* -- Indique uma amiga (A54 da 12ª) -------------------------------- */}
      {indiqueUmaAmiga && (
        <section data-indique-uma-amiga aria-label="Indique uma amiga" className="card" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <p className="overline">Indique uma amiga</p>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 'var(--leading-snug)' }}>{indiqueUmaAmiga}</p>
          <Link href={`/${slug}/cliente/fidelidade`} prefetch={false} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
            Como indicar, em Meus pontos <ChevronRight size={14} aria-hidden />
          </Link>
        </section>
      )}

      {/* -- Crédito na rede (A46 da 9ª) ----------------------------- */}
      {creditoInterno > 0 && (
        <Link href={`/${slug}/cliente/financeiro`} prefetch={false} data-credito-interno-no-inicio className="card" style={{
          padding: '14px 18px', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <div>
            <p className="overline">{fala.credito}</p>
            <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }}>{formatBRL(creditoInterno)}</p>
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Use em qualquer atendimento ou produto.</p>
            {bonusDoCredito.map((b, i) => (
              <p key={i} data-bonus-do-credito style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Crédito comprado: {b}.</p>
            ))}
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', flexShrink: 0 }}>
            Ver no Financeiro <ChevronRight size={16} aria-hidden />
          </span>
        </Link>
      )}

      {/* -- Aguardando confirmação --------------------------------- */}
      {pendingConfirm.length > 0 && (
        <section data-aguardando-confirmacao>
          {/* A56 da 12ª: "Aguardando sua confirmação" se lia como confirmar presença — é o atendimento
              já feito, para a cliente confirmar que foi feito e, se quiser, avaliar. */}
          {/* A54 da 8ª: parecia uma pendência — é opcional (o porquê mora na dica, 2026-11-16). */}
          <SectionHeader label="Como foram os seus atendimentos?" dica={{
            rotulo: 'Sobre a avaliação',
            texto: 'É opcional: confirmar que o atendimento foi feito e avaliar ajuda a equipe a melhorar.',
          }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {pendingConfirm.map(a => (
              <Link
                key={a.id}
                href={`/${slug}/cliente/atendimentos/${a.id}/confirmar`}
                className="card"
                style={{
                  padding: '14px 16px', textDecoration: 'none',
                  border: '1.5px solid var(--brand)', background: 'var(--brand-soft)',
                  display: 'flex', alignItems: 'center', gap: 12,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontWeight: 800, color: 'var(--text)', fontSize: 'var(--text-card-title)', letterSpacing: '-0.01em', marginBottom: 2 }}>
                    {a.procedures?.name ?? 'Procedimento'}
                  </p>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--brand-deep, var(--brand))', fontWeight: 600 }}>
                    {/* A30 da 14ª: a hora e, com mais de uma unidade, onde — a sessão da Savassi e a da Pampulha eram iguais. */}
                    {textoDoParaAvaliar({ agendadoEm: a.scheduled_at, concluidoEm: a.completed_at ?? null, unidade: variasUnidades ? a.branches?.name ?? null : null, fuso: fusoDoAgendamento(a) })}
                  </p>
                  {/* A9 da 26ª: o relógio, fora do de Brasília (princípio 3). */}
                  <NotaDoFuso fuso={fusoDoAgendamento(a)} />
                </div>
                <ChevronRight size={18} color="var(--brand)" style={{ flexShrink: 0 }} />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* -- Próximo agendamento (ou o "Em andamento", o Heitor, 25/11) -- */}
      <section>
        <SectionHeader label={emAndamentoAppt ? 'Em andamento' : 'Próximo agendamento'} />
        {nextAppt ? (
          <div data-proximo-agendamento={emAndamentoAppt ? undefined : ''} data-em-andamento={emAndamentoAppt ? '' : undefined}
            className="card" style={{ padding: '16px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontWeight: 800, color: 'var(--text)', fontSize: 15.5, marginBottom: 4, letterSpacing: '-0.01em' }}>
                  {nextAppt.procedures?.name ?? 'Procedimento'}
                </p>
                <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)', marginBottom: 8 }}>
                  {nextAppt.professionals?.name ?? 'Profissional'}
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CalendarDays size={13} color="var(--brand)" />
                  <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--brand)' }}>
                    {(() => {
                      const { date, time } = fmtDateTime(nextAppt.scheduled_at, fusoDoAgendamento(nextAppt))
                      return `${date} às ${time}`
                    })()}
                  </span>
                </div>
                {/* A9 da 26ª: o relógio do agendamento, fora do de Brasília (princípio 3). */}
                <NotaDoFuso fuso={fusoDoAgendamento(nextAppt)} />
                {/* A53 da 8ª: com mais de uma unidade, onde é — e o endereço DELA. */}
                {variasUnidades && nextAppt.branches?.name && (
                  <p data-unidade-do-agendamento style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 6 }}>
                    <MapPin size={13} color="var(--brand)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span style={{ overflowWrap: 'anywhere' }}>
                      <b style={{ color: 'var(--text)' }}>{nextAppt.branches.name}</b>
                      {(() => {
                        const u = nextAppt.branches!
                        const cidade = [u.city, u.state].filter(Boolean).join(' – ')
                        const endereco = [u.address, cidade].filter(Boolean).join(', ')
                        return endereco ? ` · ${endereco}` : ''
                      })()}
                    </span>
                  </p>
                )}
                {/* F72: o próximo agendamento numa unidade que a clínica desativou diz isso. */}
                {nextAppt.branches?.is_active === false && <AvisoUnidadeDesativada nome={nextAppt.branches.name} aberto faleCom={fala.faleCom} />}
                {/* D20 da 31ª (AG-55): o "Em andamento" diz, à vista, quem registra o fim. */}
                {emAndamentoAppt && (
                  <p data-em-andamento-registra style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 6 }}>{TEXTO_DO_EM_ANDAMENTO_NO_APP}</p>
                )}
                {/* A51: o de hoje que passou da hora segue aqui até a clínica concluir.
                    O que está em andamento já diz isso no título (o Heitor, 25/11). */}
                {!emAndamentoAppt && jaPassouDaHora(nextAppt.scheduled_at) && (
                  // O estado fica à vista; o porquê de ainda estar aqui, na dica (2026-11-16).
                  <p data-passou-da-hora style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {/* A46 da 24ª: o horário que já acabou não é "já no horário". */}
                    <span>{nextAppt.status && horarioPassouSemAtender({ status: nextAppt.status, scheduled_at: nextAppt.scheduled_at, duration_min: nextAppt.duration_min })
                      ? 'O horário já passou; a equipe ainda vai registrar o atendimento.'
                      : 'Hoje, já no horário'}</span>
                    <Dica rotulo="Por que ainda aparece aqui">A equipe registra quando o atendimento terminar.</Dica>
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="card" style={{ padding: '20px 18px', textAlign: 'center' }}>
            {/* A13 da 45ª: um botão de agendar só no Início — o "Agendar procedimento" do fim. */}
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
              Nenhum agendamento próximo.
            </p>
          </div>
        )}
      </section>

      {/* -- Tratamentos em curso ----------------------------------- */}
      {hasActiveTreatments && (
        <section>
          <SectionHeader label="Tratamentos em curso" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

            {activePkgs.map(pkg => {
              const used  = Number(pkg.used_sessions)
              const total = Number(pkg.total_sessions)
              const pct   = total > 0 ? Math.round((used / total) * 100) : 0
              // AG-56: a sessão já agendada aparece ao lado das que restam.
              const agendadas = (pkg.package_sessions ?? []).filter(s => s.status === 'AVAILABLE' && !!s.appointment_id).length
              // A63: a próxima sessão livre diz o procedimento a agendar — e
              // se o app o agenda: a sessão do pacote já foi comprada, e se
              // agenda pelo app mesmo fora do "Permitir auto agendamento" (PT3,
              // 2026-11-14); basta o procedimento ativo, da rede ou desta unidade.
              const proxima = [...(pkg.package_sessions ?? [])]
                .filter(s => s.status === 'AVAILABLE' && !s.appointment_id)
                .sort((a, b) => a.session_number - b.session_number)[0]
              const proc = proxima?.procedures ?? null
              const presa = presos.has(pkg.id)
              const peloApp = !!proc && agendavelPeloApp({ visivelNoApp: proc.visible_on_client_app, sessaoComprada: true }) && proc.is_active && (!proc.branch_id || proc.branch_id === unidadeDoEndereco?.id)
              return (
                <div key={pkg.id} data-pacote className="card" style={{ padding: '14px 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                    <Sparkles size={15} color="var(--brand)" />
                    <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>
                      {/* O pacote trazido de fora (F35): o nome é o do procedimento; a linha diz que é o de antes. */}
                      {(pkg as { de_fora?: boolean }).de_fora
                        ? ((pkg.service_packages as { procedures?: { name: string } | null } | null)?.procedures?.name ?? 'Pacote de antes')
                        : (pkg.service_packages as { name: string } | null)?.name ?? 'Pacote de sessões'}
                    </p>
                  </div>
                  <ProgressBar pct={pct} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                      {(pkg as { de_fora?: boolean }).de_fora
                        ? restantesDoPacoteDeFora(total, used)
                        : textoDoPacoteNoApp(used, total, agendadas)}
                    </span>
                    {pkg.expires_at && (
                      <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
                        válido até {new Date(pkg.expires_at).toLocaleDateString('pt-BR', { timeZone: fuso })}
                      </span>
                    )}
                  </div>
                  {proc && (presa ? (
                    <p data-sessoes-presas style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 10 }}>
                      {presos.get(pkg.id)}
                    </p>
                  ) : peloApp ? (
                    <Link href={`/${slug}/cliente/agendamentos/novo?procedimento=${proc.id}`} className="btn-secondary"
                      style={{ marginTop: 10, justifyContent: 'center', width: '100%' }}>
                      <CalendarDays size={14} aria-hidden="true" /> Agendar {proc.name}
                    </Link>
                  ) : (
                    <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 10 }}>
                      {proc.name}: agende com a equipe.
                      {aUnidade?.whatsapp && (
                        <> <a href={comMensagem(aUnidade.whatsapp, `Olá! Quero agendar a próxima sessão do meu pacote (${proc.name}).`)!}
                          target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)', fontWeight: 700 }}>Falar no WhatsApp</a></>
                      )}
                    </p>
                  ))}
                </div>
              )
            })}

            {prePagos.map(v => (
              <div key={v.id} className="card" data-pre-pago style={{ padding: '14px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Sparkles size={15} color="var(--brand)" />
                  <div>
                    <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>
                      {v.procedures?.name ?? 'Procedimento'}
                    </p>
                    <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                      {textoDoPrePagoNoApp(v.quantity, v.usadas, textoDoParaAgendar(v.contagem))}
                      {v.expires_at ? ` · válido até ${new Date(v.expires_at).toLocaleDateString('pt-BR', { timeZone: fuso })}` : ''}
                    </p>
                  </div>
                </div>
              </div>
            ))}

            {activePlans.filter(p => p.status === 'PROPOSED').map(plan => (
              <PlanoProposto key={plan.id} plano={plan} slug={slug} fala={fala} validadeDias={validadeDias} fuso={fuso} whatsapp={aUnidade?.whatsapp ?? null} telefone={aUnidade?.telefone ?? null}
                avulsos={avulsosPorPlano.get(plan.id) ?? []} />
            ))}

            {activePlans.filter(p => p.status === 'ACCEPTED' && financeiroDosPlanos.has(p.id)).map(plan => (
              <PlanoFechado key={plan.id} plano={plan} financeiro={financeiroDosPlanos.get(plan.id)!} slug={slug} fuso={fuso} />
            ))}

            {activePlans.filter(p => p.status !== 'PROPOSED' && !financeiroDosPlanos.has(p.id)).map(plan => {
              const procs = (plan.treatment_plan_sessions ?? [])
                .flatMap(s => s.treatment_plan_session_procedures ?? [])
                .map(p => p.procedures?.name)
                .filter(Boolean)
                .slice(0, 2)
                .join(', ')
              return (
                <div key={plan.id} className="card" style={{ padding: '14px 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Sparkles size={15} color="var(--brand)" />
                    <div>
                      <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>
                        {nomeDoPlanoNoApp(plan.name, procedimentosDoPlanoEmOrdem(plan.treatment_plan_sessions))}
                      </p>
                      {procs && (
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
                          {procs}
                        </p>
                      )}
                    </div>
                    <span style={{
                      marginLeft: 'auto',
                      fontSize: 'var(--text-2xs)', fontWeight: 700,
                      color: 'var(--success)',
                      background: 'color-mix(in srgb, var(--success) 9%, transparent)',
                      padding: '3px 10px', borderRadius: 'var(--radius-chip-token)',
                    }}>
                      {plan.status === 'ACCEPTED' ? 'Ativo' : 'Proposto'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* -- CTA ---------------------------------------------------- */}
      <Link
        href={`/${slug}/cliente/agendamentos/novo`}
        className="btn-primary"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
      >
        <CalendarDays size={15} />
        Agendar procedimento
      </Link>

      {/* -- A clínica (J-66) ---------------------------------------- */}
      {aUnidade && <CartaoDaUnidade unidade={aUnidade} />}

    </div>
  )
}

// -- Sub-components ------------------------------------------------

/**
 * O plano proposto como a cliente o vê (D-18): as sessões com os
 * procedimentos, o valor e a validade, e "Falar com a clínica". O app não
 * aceita: o aceite (e o pagamento) é na clínica.
 */
function PlanoProposto({ plano, slug, fala, validadeDias, fuso, whatsapp, telefone, avulsos = [] }: {
  /** As frases com o nome da rede (CA1). */
  fala: FalaDaRede
  plano: ActivePlan; slug: string; validadeDias: number; whatsapp: string | null; telefone: string | null
  /** O fuso da unidade (F64; IND-03 da varredura de 18/11): a validade no relógio dela. */
  fuso: string
  /** O agendado à parte de um procedimento do plano (A68), em texto. */
  avulsos?: string[]
}) {
  const sessoes = [...(plano.treatment_plan_sessions ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const itens = sessoes.flatMap(s => s.treatment_plan_session_procedures ?? [])
  const valor = itens.reduce((t, i) => t + Math.round(Number(i.price ?? 0) * 100), 0) / 100
  // 22ª A20: o total com o desconto do plano combinado (princípio 3).
  const combinado = totalComOCombinado(valor, combinadoDoPlano(plano))
  const validoAte = validoAteDaProposta(plano.created_at, diasDaValidadeDoPlano(plano.validade_dias, validadeDias))
  const vencido = jaPassou(validoAte)
  const dia = validoAte.toLocaleDateString('pt-BR', { timeZone: fuso })
  return (
    <div data-plano-proposto className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Sparkles size={15} color="var(--brand)" />
        <p style={{ fontWeight: 800, color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>{`${nomeDoPlanoNoApp(plano.name, procedimentosDoPlanoEmOrdem(plano.treatment_plan_sessions))} (proposto)`}</p>
        <span style={{
          marginLeft: 'auto', fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--info)', background: 'var(--info-soft)',
          padding: '3px 10px', borderRadius: 'var(--radius-chip-token)', flexShrink: 0,
        }}>Proposto</span>
      </div>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sessoes.map((s, i) => (
          <li key={i} style={{ display: 'flex', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text-soft)' }}>
            <span style={{ color: 'var(--text-faint)', fontWeight: 700, flexShrink: 0 }}>Sessão {i + 1}</span>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              {(s.treatment_plan_session_procedures ?? []).map(x => x.procedures?.name ?? 'Procedimento').join(' + ') || '—'}
            </span>
          </li>
        ))}
      </ol>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', borderTop: '1px solid var(--hairline)', paddingTop: 10 }}>
        <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{sessoes.length} {sessoes.length === 1 ? 'sessão' : 'sessões'}</span>
        <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--brand)', letterSpacing: '-0.01em' }}>{formatBRL(combinado.total)}</span>
      </div>
      {combinado.reais > 0 && (
        <p data-desconto-combinado style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: -8 }}>{descontoDoPlanoNoApp(combinado.reais)}</p>
      )}
      <p style={{ fontSize: 'var(--text-sm-sz)', color: vencido ? 'var(--warning)' : 'var(--text-muted)', fontWeight: 600 }}>
        {/* PT1b (2026-11-14): a cliente aceita pelo app, na página do plano. */}
        {vencido ? avisoDaPropostaVencida(dia, fala) : `Válido até ${dia}.`}
      </p>
      <Link href={`/${slug}/cliente/planos/${plano.id}`} prefetch={false} className="btn-primary" style={{ justifyContent: 'center' }}>
        Ver o plano <ChevronRight size={14} aria-hidden="true" />
      </Link>
      {avulsos.length > 0 && (
        <p data-avulso-do-plano style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>
          {avulsos.join('; ')}: ele não faz parte deste plano. {fala.FaleCom} se ele deveria ser uma sessão do plano.
        </p>
      )}
      {whatsapp ? (
        // A66: o WhatsApp abre com a mensagem pronta sobre ESTE plano.
        <a href={comMensagem(whatsapp, `Olá! Vi no app o plano de tratamento proposto (${sessoes.length} ${sessoes.length === 1 ? 'sessão' : 'sessões'}, ${formatBRL(valor)}) e quero conversar sobre ele.`)!}
          target="_blank" rel="noopener noreferrer" className="btn-secondary" style={{ justifyContent: 'center' }}>
          <MessageCircle size={14} aria-hidden="true" /> {fala.falarCom}
        </a>
      ) : telefone ? (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>{fala.telefone}: {telefone}</p>
      ) : null}
    </div>
  )
}

/**
 * O plano FECHADO como a cliente o vê (A45 da 6ª simulação): o cartão abre
 * (`<details>`) e diz cada sessão — feita, agendada ou a agendar — e o
 * dinheiro: o pago e o a pagar, com o próximo vencimento. Os números são os
 * de `getFinanceiroDoPlano` (lib/metrics); a tela não soma. Nada clínico: só
 * os procedimentos e as datas.
 */
function PlanoFechado({ plano, financeiro, slug, fuso }: { plano: ActivePlan; financeiro: FinanceiroDoPlano; slug: string; fuso: string }) {
  const sessoes = [...(plano.treatment_plan_sessions ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const { total, feitas, agendadas } = financeiro.sessoes
  const proximo = financeiro.lancamentos.filter(l => !l.pago && l.vencimento).map(l => l.vencimento!).sort()[0] ?? null
  // D4 da 26ª: cada sessão no relógio da unidade do agendamento dela.
  const fusoDe = fusoDoAgendamentoOu(fuso)
  const dia = (iso: string, f = fuso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: f })
  const hora = (iso: string, f = fuso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: f })
  const situacao = (a: ActivePlan['treatment_plan_sessions'][number]['appointments']) => {
    if (a?.status === 'COMPLETED') return { texto: `Feita em ${dia(a.completed_at ?? a.scheduled_at, fusoDe(a))}`, cor: 'var(--success)' }
    // D1 da 48ª (AT-21): ligada a um agendamento CANCELADO, só a desistência no
    // meio (o cancelado antes de iniciar se solta) — a sessão foi usada.
    if (a?.status === 'CANCELLED') return { texto: `Usada em ${dia(a.scheduled_at, fusoDe(a))} (atendimento interrompido)`, cor: 'var(--text-muted)' }
    if (a && ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS'].includes(a.status)) {
      // A9 da 26ª: o relógio, fora do de Brasília.
      const relogio = relogioForaDeBrasilia(fusoDe(a))
      return { texto: `Agendada para ${dia(a.scheduled_at, fusoDe(a))} às ${hora(a.scheduled_at, fusoDe(a))}${relogio ? ` (${relogio.toLowerCase()})` : ''}`, cor: 'var(--info)' }
    }
    return { texto: 'A agendar', cor: 'var(--text-muted)' }
  }
  // A51 da 8ª e A47 da 9ª: cada sessão a agendar diz quem a marca. PT3
  // (2026-11-14): a sessão do plano aceito já foi comprada e se agenda pelo app
  // mesmo fora do "Permitir auto agendamento" (`agendavelPeloApp`); só a de
  // procedimento inativo fica com a clínica.
  const peloApp = (s: (typeof sessoes)[number]) => {
    const principal = [...(s.treatment_plan_session_procedures ?? [])]
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0]?.procedures
    return !!principal && principal.is_active !== false
      && agendavelPeloApp({ visivelNoApp: principal.visible_on_client_app === true, sessaoComprada: true })
  }
  const aAgendar = sessoes.map((s, i) => ({ s, numero: i + 1 })).filter(({ s }) => situacao(s.appointments).texto === 'A agendar')
  const quemMarca = quemMarcaAsSessoes(aAgendar.map(({ s, numero }) => ({ numero, peloApp: peloApp(s) })))
  return (
    <details data-plano-fechado className="card cartao-que-abre" style={{ padding: '14px 18px' }}>
      <summary style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', listStyle: 'none' }}>
        <Sparkles size={15} color="var(--brand)" aria-hidden="true" />
        <div style={{ minWidth: 0 }}>
          <p style={{ fontWeight: 700, color: 'var(--text)', fontSize: 'var(--text-base-sz)', overflowWrap: 'anywhere' }}>{nomeDoPlanoNoApp(plano.name, procedimentosDoPlanoEmOrdem(plano.treatment_plan_sessions))}</p>
          {descontoDoPlanoNoApp(plano.desconto) && (
            <p data-desconto-do-plano style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>{descontoDoPlanoNoApp(plano.desconto)}</p>
          )}
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
            {feitas} de {total} {total === 1 ? 'sessão feita' : 'sessões feitas'}
            {agendadas > 0 ? ` · ${agendadas} ${agendadas === 1 ? 'agendada' : 'agendadas'}` : ''}
          </p>
        </div>
        {/* A37 da 23ª (princípio 7): o "Ver o plano" à vista, sem abrir o cartão — morava no fim do detalhe. */}
        <Link data-ver-o-plano href={`/${slug}/cliente/planos/${plano.id}`} prefetch={false}
          style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 'var(--text-xs-sz)', color: 'var(--brand)', fontWeight: 700 }}>
          Ver o plano
        </Link>
        <ChevronRight size={16} color="var(--text-faint)" aria-hidden="true" className="seta-do-cartao" style={{ flexShrink: 0 }} />
      </summary>
      <div data-plano-detalhe style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--hairline)' }}>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sessoes.map((s, i) => {
            const sit = situacao(s.appointments)
            const texto = sit.texto === 'A agendar' ? textoDaSessaoAAgendarNoApp(peloApp(s)) : sit.texto
            return (
              <li key={i} data-sessao-do-plano={i + 1} style={{ display: 'flex', flexDirection: 'column', gap: 1, fontSize: 'var(--text-sm-sz)' }}>
                <span style={{ color: 'var(--text-soft)', overflowWrap: 'anywhere' }}>
                  <b style={{ color: 'var(--text-faint)' }}>Sessão {i + 1}</b>{' '}
                  {(s.treatment_plan_session_procedures ?? []).map(x => x.procedures?.name ?? 'Procedimento').join(' + ') || '—'}
                </span>
                <span style={{ color: sit.cor, fontWeight: 600, fontSize: 'var(--text-xs-sz)' }}>{texto}</span>
              </li>
            )
          })}
        </ol>
        {quemMarca.length > 0 && (
          <div data-quem-marca-a-sessao style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
            {quemMarca.map(l => <p key={l}>{l}</p>)}
          </div>
        )}
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>
          <span>Pago {formatBRL(financeiro.recebido)}</span>
          <span style={{ color: financeiro.aReceber > 0 ? 'var(--warning)' : 'var(--text-muted)' }}>
            A pagar {formatBRL(financeiro.aReceber)}
            {proximo ? ` · próxima em ${formatDia(proximo)}` : ''}
          </span>
        </div>
      </div>
    </details>
  )
}

/** O instante já passou (fora do componente: a página renderiza uma vez por requisição). */
function jaPassou(d: Date): boolean {
  return d.getTime() < Date.now()
}

function SectionHeader({ label, dica }: { label: string; dica?: { rotulo: string; texto: React.ReactNode } }) {
  return (
    <p style={{
      fontSize: 'var(--text-2xs)',
      fontWeight:    700,
      color:         'var(--text-muted)',
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      marginBottom:  10,
      display:       'flex',
      alignItems:    'center',
      gap:           6,
    }}>
      <span>{label}</span>
      {/* A explicação da seção mora na dica (docs/regras/design.md). */}
      {dica && <Dica rotulo={dica.rotulo}>{dica.texto}</Dica>}
    </p>
  )
}

function ProgressBar({ pct }: { pct: number }) {
  return (
    <div style={{ height: 6, background: 'var(--hairline)', borderRadius: 3, overflow: 'hidden' }}>
      <div style={{
        height:       '100%',
        width:        `${pct}%`,
        background:   'var(--brand)',
        borderRadius: 3,
        transition:   'width 400ms',
      }} />
    </div>
  )
}

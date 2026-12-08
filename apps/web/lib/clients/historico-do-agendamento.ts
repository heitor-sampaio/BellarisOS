import { notasDaAvaliacao, textoDasNotas, type NotaDoProcedimento } from '@/lib/avaliacao/notas'
import { textoDaRemarcacao } from '@/lib/appointments/texto-da-remarcacao'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { FUSO_PADRAO, nomeDoFuso } from '@/lib/unidades/fuso'

/**
 * A confirmação e a chegada na linha do tempo da cliente (A23, 2026-10-27):
 * só o agendamento, o atendimento e o cancelamento apareciam. As datas já
 * moram no agendamento (`confirmed_at`, `arrived_at`).
 */
export interface EventoDoAgendamento {
  id: string; procedureName: string
  confirmed_at: string | null; arrived_at: string | null
}

export function eventosDeConfirmacaoEChegada(a: EventoDoAgendamento, link: string | null) {
  const base = { subtitle: null, amount: null, link, agendamentoId: a.id }
  const eventos: { id: string; date: string; type: 'APPOINTMENT_CONFIRMED' | 'APPOINTMENT_ARRIVED'; title: string; subtitle: null; amount: null; link: string | null; agendamentoId: string }[] = []
  if (a.confirmed_at) eventos.push({ id: `${a.id}-conf`, date: a.confirmed_at, type: 'APPOINTMENT_CONFIRMED', title: `Confirmado: ${a.procedureName}`, ...base })
  if (a.arrived_at) eventos.push({ id: `${a.id}-cheg`, date: a.arrived_at, type: 'APPOINTMENT_ARRIVED', title: `Check-in: ${a.procedureName}`, ...base })
  return eventos
}

// -- J-26 e J-27 (2026-10-30) ---------------------------------------------------

/** O agendamento como a ficha o lê, com a avaliação da cliente (o "Confirmar e avaliar" do app). */
export interface AvaliacaoDoAgendamento {
  id: string; procedureName: string
  client_confirmed_at?: string | null
  procedure_rating?: number | null; client_rating?: number | null
  client_feedback?: string | null
  /** F17-3: as notas de cada procedimento (`notasDosProcedimentos`, lib/avaliacao/leitura). */
  notas_dos_procedimentos?: NotaDoProcedimento[]
}

/**
 * A avaliação na linha do tempo da ficha (J-26): o comentário que a cliente
 * deixou não voltava a lugar nenhum. Sem nota nem comentário, não há evento.
 */
export function eventoDaAvaliacao(a: AvaliacaoDoAgendamento, link: string | null) {
  if (!a.client_confirmed_at) return null
  const comentario = a.client_feedback?.trim() || null
  // F17-3: a nota do atendimento e a de cada procedimento ("Atendimento 4/5 · Botox 5/5").
  const notas = notasDaAvaliacao({ client_rating: a.client_rating, procedure_rating: a.procedure_rating, procedureName: a.procedureName }, a.notas_dos_procedimentos ?? [])
  if (!notas.length && !comentario) return null
  const partes = [
    notas.length ? textoDasNotas(notas) : null,
    comentario ? `“${comentario}”` : null,
  ].filter(Boolean)
  return {
    id: `${a.id}-aval`, date: a.client_confirmed_at, type: 'APPOINTMENT_RATED' as const,
    title: `Avaliou: ${a.procedureName}`, subtitle: partes.join(' · '), amount: null, link, agendamentoId: a.id,
  }
}

/** Uma linha de `appointment_history`: quem fez o quê, e quando. */
export interface LinhaDoHistorico {
  appointment_id: string; action: string; changed_by_name: string | null; created_at: string
  /** O texto gravado (a remarcação diz de quando para quando — A2 da 31ª). */
  description?: string | null
  /** O horário gravado da remarcação (`scheduled_at`, `de_scheduled_at`): o texto se refaz no relógio da tela (D5 da 73ª). */
  metadata?: Record<string, unknown> | null
}

/**
 * Qual ação do histórico é cada evento da linha do tempo (J-27). A chegada
 * se grava como CHECKIN; as outras, com o nome do status.
 */
const ACAO_DO_EVENTO: Record<string, readonly string[]> = {
  APPOINTMENT_SCHEDULED: ['CREATED'],
  APPOINTMENT_CONFIRMED: ['CONFIRMED'],
  APPOINTMENT_ARRIVED:   ['CHECKIN', 'ARRIVED'],
  APPOINTMENT_COMPLETED: ['COMPLETED'],
  APPOINTMENT_CANCELLED: ['CANCELLED'],
  APPOINTMENT_NO_SHOW:   ['NO_SHOW'],
}

/**
 * Põe em cada evento de agendamento da linha do tempo QUEM fez (J-27): o nome
 * que `appointment_history` guardou — com a marca "via suporte", quando foi o
 * suporte. Vale a última vez que a ação aconteceu. O agendamento do evento sai
 * do link dele (`…/agenda/<id>`).
 */
export function comAutores<E extends { type: string; link: string | null; autor?: string | null; agendamentoId?: string | null }>(
  eventos: E[], historico: readonly LinhaDoHistorico[],
): E[] {
  const ultima = new Map<string, LinhaDoHistorico>()
  for (const h of historico) {
    const chave = `${h.appointment_id}:${h.action}`
    const antes = ultima.get(chave)
    if (!antes || h.created_at > antes.created_at) ultima.set(chave, h)
  }
  return eventos.map(ev => {
    const acoes = ACAO_DO_EVENTO[ev.type]
    // O agendamento do evento: o id dele (A2 da 31ª — sem o Atendimento em Ver
    // o link é nulo, UM1, e o "por Fulana" sumia); o link, no evento de antes.
    const id = ev.agendamentoId ?? /\/agenda\/([0-9a-f-]{36})$/.exec(ev.link ?? '')?.[1]
    if (!acoes || !id) return ev
    const quem = acoes.map(a => ultima.get(`${id}:${a}`)).find(Boolean)?.changed_by_name ?? null
    return quem ? { ...ev, autor: quem } : ev
  })
}

/**
 * As remarcações na linha do tempo da ficha (A2 da 31ª; princípio 3): ela não
 * as registrava — só o agendamento, no horário novo. Uma por linha
 * RESCHEDULED do histórico, com o texto gravado (de quando para quando) e quem
 * remarcou ("Fulana (app)", a marca "via suporte").
 */
export function eventosDeRemarcacao(
  historico: readonly LinhaDoHistorico[], nomeDoProcedimento: ReadonlyMap<string, string>,
  link: (agendamentoId: string) => string | null,
  /** D5 da 73ª: o relógio de cada agendamento (o da unidade DELE), em que o texto se refaz. */
  fusoDe?: ReadonlyMap<string, string>,
) {
  return historico.filter(h => h.action === 'RESCHEDULED' && nomeDoProcedimento.has(h.appointment_id)).map((h, i) => ({
    id: `${h.appointment_id}-remarc-${i}`, date: h.created_at, type: 'APPOINTMENT_RESCHEDULED' as const,
    title: `Remarcado: ${nomeDoProcedimento.get(h.appointment_id)}`,
    subtitle: rotuloDaAcao(h.action, h.description ?? null, { metadata: h.metadata, fuso: fusoDe?.get(h.appointment_id) || null }), amount: null,
    link: link(h.appointment_id), autor: h.changed_by_name, agendamentoId: h.appointment_id,
  }))
}

/** Uma remarcação gravada em `appointment_history`, com o horário de antes (`de_scheduled_at`, A2 da 31ª). */
export interface RemarcacaoGravada {
  appointment_id: string; created_at: string
  metadata?: Record<string, unknown> | null
}

/**
 * O horário que foi AGENDADO, para o evento "Agendamento" da linha do tempo
 * (D5 da 52ª; princípio 3: o histórico registra o fato como ocorreu — ele
 * mostrava o horário de agora, o remarcado). Sem remarcação, o de agora; com,
 * o "de" da primeira. A primeira sem o "de" gravado (antes da A2 da 31ª) não
 * deixa saber: nulo, e a linha fica sem o horário (princípio 4). Decisão do
 * Claude, 30/11. Puro.
 */
export function horarioQueFoiAgendado(
  agendamentoId: string, atual: string, remarcacoes: readonly RemarcacaoGravada[],
): string | null {
  const primeira = remarcacoes
    .filter(r => r.appointment_id === agendamentoId)
    .reduce<RemarcacaoGravada | null>((antes, r) => (!antes || r.created_at < antes.created_at ? r : antes), null)
  if (!primeira) return atual
  const de = primeira.metadata?.de_scheduled_at
  return typeof de === 'string' && de ? de : null
}

/** Uma troca de profissional (REASSIGNED) ou de unidade (BRANCH_CHANGED) gravada, com o "de" no metadata. */
export interface TrocaGravada extends RemarcacaoGravada { action: string }

function primeiraTroca(trocas: readonly TrocaGravada[], agendamentoId: string, action: string): TrocaGravada | null {
  return trocas
    .filter(t => t.appointment_id === agendamentoId && t.action === action)
    .reduce<TrocaGravada | null>((antes, t) => (!antes || t.created_at < antes.created_at ? t : antes), null)
}

/**
 * Quem atendia quando foi agendado (D5 da 52ª; princípio 3): sem troca, quem
 * atende agora; com, o "de" da primeira (`old_professional_id` — nulo é "sem
 * profissional"; o repasse da desativação grava `de`). A troca sem o "de"
 * gravado não deixa saber: nulo, e a linha fica sem o nome (princípio 4).
 * Decisão do Claude, 30/11. Puro.
 */
export function profissionalQueFoiAgendado(
  agendamentoId: string, atual: string | null, trocas: readonly TrocaGravada[],
): { id: string | null } | null {
  const primeira = primeiraTroca(trocas, agendamentoId, 'REASSIGNED')
  if (!primeira) return { id: atual }
  const m = primeira.metadata ?? {}
  if ('old_professional_id' in m) return { id: typeof m.old_professional_id === 'string' && m.old_professional_id ? m.old_professional_id : null }
  if (typeof m.de === 'string' && m.de) return { id: m.de }
  return null
}

/**
 * A unidade de quando foi agendado, para o horário sair no relógio DELA (D5 da
 * 52ª; FU-02): sem troca, a de agora; com, a de antes da primeira
 * (`old_branch_id`). Sem a de antes gravada, fica a de agora. Decisão do
 * Claude, 30/11. Puro.
 */
export function unidadeQueFoiAgendada(
  agendamentoId: string, atual: string | null, trocas: readonly TrocaGravada[],
): string | null {
  const antes = primeiraTroca(trocas, agendamentoId, 'BRANCH_CHANGED')?.metadata?.old_branch_id
  return typeof antes === 'string' && antes ? antes : atual
}

/**
 * O nome de quem atendia (D5 da 52ª): o de agora, se é a mesma pessoa; "—" se
 * foi agendado sem profissional, como a linha sempre disse; senão o nome lido.
 * Sem saber quem era (ou sem o nome), nulo. Puro.
 */
export function nomeDeQuemAtendia(
  atendia: { id: string | null } | null, atualId: string | null, nomeAtual: string, nomes: ReadonlyMap<string, string>,
): string | null {
  if (!atendia) return null
  if (atendia.id === atualId) return nomeAtual
  if (!atendia.id) return '—'
  return nomes.get(atendia.id) ?? null
}

/** O subtítulo do "Agendamento": o horário e quem atendia, o que se sabe dos dois. Puro. */
/**
 * D3 da 74ª (FU-04, princípio 3): a hora que foi agendada, no relógio da unidade de então (D5 da 52ª), com o
 * nome dele quando a tela ou o evento estão noutro relógio — o agendamento que nasceu em Aragarças (Brasília) e
 * mudou para Barra do Garças (Cuiabá) dizia "às 10:00" sem dizer qual.
 */
export function horaQueFoiAgendada(iso: string, fusoDaEpoca: string | null | undefined, outros: readonly (string | null | undefined)[]): string {
  const fuso = fusoDaEpoca || FUSO_PADRAO
  const hora = formatarNoFuso(iso, "dd/MM/yyyy 'às' HH:mm", fuso)
  return outros.some(f => !!f && f !== fuso) ? `${hora} (${nomeDoFuso(fuso)})` : hora
}

export function subtituloDoAgendamento(horario: string | null, quemAtendia: string | null): string | null {
  return [horario, quemAtendia].filter(Boolean).join(' · ') || null
}

/**
 * As linhas da foto clínica no histórico do atendimento: só para quem tem o Prontuário em Ver (o Heitor, 27/11:
 * "O historico do atendimento é parte do prontuario."; "Somem só as linhas clínicas (as da foto); as da agenda e
 * do caixa ficam").
 */
export const ACOES_DA_FOTO_NO_HISTORICO: ReadonlySet<string> = new Set([
  'FOTO_CLINICA', 'FOTO_CLINICA_APAGADA', 'FOTO_ENVIADA', 'FOTO_TIRADA_DO_APP',
])
export function linhasDoHistoricoParaQuemVe<L extends { action: string }>(linhas: readonly L[], veOClinico: boolean): L[] {
  return veOClinico ? [...linhas] : linhas.filter(l => !ACOES_DA_FOTO_NO_HISTORICO.has(l.action))
}

/** O nome de cada ação do histórico, na janela do agendamento (J-27). */
const ROTULO_DA_ACAO: Record<string, string> = {
  CREATED: 'Agendado', CONFIRMED: 'Confirmado', CHECKIN: 'Check-in', ARRIVED: 'Check-in',
  STARTED: 'Atendimento iniciado', IN_PROGRESS: 'Atendimento iniciado', COMPLETED: 'Concluído',
  CANCELLED: 'Cancelado', NO_SHOW: 'Não compareceu', RESCHEDULED: 'Remarcado',
  REASSIGNED: 'Profissional trocado', EDITED: 'Editado', PAYMENT_CONFIRMED: 'Pagamento recebido',
  CHECKOUT_COMPLETED: 'Plano fechado', PLAN_PROPOSED: 'Plano proposto', FOTO_CLINICA: 'Foto clínica anexada',
  FOTO_CLINICA_APAGADA: 'Foto clínica apagada', FOTO_ENVIADA: 'Foto enviada à cliente',
  FOTO_TIRADA_DO_APP: 'Foto tirada do app da cliente', PAYMENT_REVERSED: 'Pagamento estornado',
  CREDIT_LINKED: 'Ligado ao que já foi pago',
}
export function rotuloDaAcao(
  action: string, descricao: string | null,
  /**
   * D5 da 73ª (FU-04; princípio 3): o texto da remarcação é gravado pronto, no
   * relógio da unidade de então — o "Remarcado de…" de Santa Rita (Brasília)
   * aparecia em Brasília na tela de Alto Araguaia (Cuiabá), sem dizer qual. Com
   * o horário gravado e o relógio da tela, o texto se refaz nele.
   */
  remarcacao?: { metadata?: Record<string, unknown> | null; fuso?: string | null },
): string {
  const para = remarcacao?.metadata?.scheduled_at
  if (action === 'RESCHEDULED' && remarcacao?.fuso && typeof para === 'string' && (!descricao || descricao.startsWith('Remarcado '))) {
    const de = remarcacao.metadata?.de_scheduled_at
    return textoDaRemarcacao({
      de: typeof de === 'string' ? de : null, para, fuso: remarcacao.fuso,
      pelaCliente: descricao?.startsWith('Remarcado pela cliente') ?? false,
    })
  }
  // A troca de profissional diz de quem para quem (A22 da 8ª simulação): a
  // descrição gravada desde então ("Profissional trocado de X para Y", e o
  // repasse da desativação). A de antes ("…reatribuído para X") fica no rótulo.
  if (action === 'REASSIGNED' && descricao && /^(Profissional trocado|Repassado) /.test(descricao)) return descricao
  if (action === 'RESCHEDULED' && descricao?.startsWith('Reagendado para ')) return `Remarcado para ${descricao.slice('Reagendado para '.length)}`
  // A remarcação pelo app (actions/portal-agendamentos.ts) já diz o novo
  // horário: "Remarcado pela cliente no app para 25/11, 14:00" (princípio 3).
  if (action === 'RESCHEDULED' && descricao?.startsWith('Remarcado ')) return descricao
  // O estorno diz o motivo (D6 da 67ª; EX-09: "Pagamento estornado — <motivo>"), gravado
  // desde a A51 da 5ª; o rótulo fixo vencia a descrição. Sem ela, o rótulo.
  if (action === 'PAYMENT_REVERSED' && descricao?.startsWith('Pagamento estornado — ')) return descricao
  return ROTULO_DA_ACAO[action] ?? descricao ?? action
}

/**
 * O link do evento do histórico à tela do atendimento: só a quem tem o
 * Atendimento em Ver (UM1, 23/11 — abrir a tela do atendimento é desse
 * módulo). Sem ele, o evento fica sem link (o texto continua).
 */
export function linkDoAtendimento(abreOAtendimento: boolean, base: string, id: string): string | null {
  return abreOAtendimento ? `${base}/agenda/${id}` : null
}

/**
 * O relógio de cada evento de agendamento na linha do tempo da ficha (D4 da
 * 47ª; FU-02: "Todo dia e toda hora de uma unidade saem no fuso dela"): o fuso
 * da unidade do agendamento. O evento sem agendamento (ou de um que não está no
 * mapa) fica sem, e a tela usa o dela. Decisão do Claude, 29/11. Puro.
 */
export function comOFusoDoAgendamento<E extends { agendamentoId?: string | null; fuso?: string | null }>(
  eventos: E[], fusoDe: ReadonlyMap<string, string>,
): E[] {
  return eventos.map(e => {
    const fuso = e.agendamentoId ? fusoDe.get(e.agendamentoId) : undefined
    return fuso ? { ...e, fuso } : e
  })
}

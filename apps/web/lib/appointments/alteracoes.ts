import 'server-only'
import { revalidatePath, revalidateTag } from 'next/cache'
import type { TenantContext } from '@estetica-os/types'
import { EVENTOS } from '@estetica-os/types'
import { alcancaOAgendamento, alcancaUnidade } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { conferirPecasDoAgendamento, horarioOcupado, primeiroConflito, recusaDoBloqueioNoHorario, recusaDoConflito } from '@/lib/appointments/core'
import { emitirEventoDeAgendamento } from '@/lib/events/agendamento'
import { getUserName, logHistory } from '@/lib/appointments/avisos'
import { ehODiaDoAgendamento } from '@/lib/agenda/chegada'
import { fusoValido } from '@/lib/unidades/fuso'
import { recusaDeQuemNaoAtende, textoDaTroca } from '@/lib/appointments/troca-de-profissional'
import { pagosAntes } from '@/lib/appointments/pago-antes'
import { recusaDoHorarioPassado } from '@/lib/appointments/horario-passado'
import { precoDoProcedimentoNaUnidade } from '@/lib/procedimentos/preco-na-unidade'
import { recusaDoCancelar } from '@/lib/appointments/quem-cancela'
import { textoDaRemarcacao } from '@/lib/appointments/texto-da-remarcacao'
import { recusaDoCreditoDoAgendamento } from '@/lib/creditos/credito'
import { recusaDaSala } from '@/lib/appointments/salas'
import { RECUSA_DA_SALA_QUE_NAO_SERVE } from '@/lib/agenda/so-o-que-esta-livre'

/**
 * REMARCAR e CANCELAR um agendamento — os núcleos que a agenda (actions/
 * appointments.ts) e o Copilot dividem (2026-10-08). Como o
 * `createAppointmentCore`: não conferem o MÓDULO (quem chama confere — a tela
 * com `assertPermission`, o Copilot pelo executor), conferem tudo o mais
 * (rede, unidade ao alcance, peças, conflito). Não avisam: o aviso é do
 * chamador (`notifyRescheduledAppointment`/`notifyCancelledAppointment`),
 * depois que a resposta sai.
 */

type Admin = ReturnType<typeof createAdminClient>

/** Os status que já não se remarcam nem se cancelam. */
const ABERTOS_NAO = '("COMPLETED","CANCELLED","NO_SHOW")'
const FINALIZADOS = ['COMPLETED', 'CANCELLED', 'NO_SHOW']

export interface AgendamentoAoAlcance {
  id: string; branch_id: string; status: string; scheduled_at: string
  professional_id: string | null; duration_min: number; room_id: string | null
  /** O fuso da unidade (F62): o dia e a hora do agendamento são os do relógio dela. */
  fuso: string
}

/**
 * O agendamento, se for da rede E de uma unidade ao alcance (`alcancaOAgendamento`:
 * a abrangência, e só — o "Atende" só vale nas unidades da pessoa, o Heitor, 2026-11-23).
 */
export async function agendamentoAoAlcance(admin: Admin, ctx: TenantContext, id: string): Promise<AgendamentoAoAlcance | null> {
  const a = await ler(admin.from('appointments')
    .select('id, branch_id, status, scheduled_at, professional_id, duration_min, room_id, branches!inner(id, tenant_id, fuso)')
    .eq('id', id).maybeSingle(), 'buscar o agendamento')
  const branch = a?.branches as unknown as { id: string; tenant_id: string; fuso: string | null } | null
  if (!a || branch?.tenant_id !== ctx.tenantId || !alcancaOAgendamento(ctx, branch.id, a.professional_id as string | null)) return null
  return { ...(a as unknown as AgendamentoAoAlcance), fuso: fusoValido(branch.fuso) }
}

export async function remarcarCore(admin: Admin, ctx: TenantContext, input: {
  appointmentId: string
  /** ISO, em UTC. */
  scheduledAt: string
  /** Vazio: fica o profissional de antes. */
  professionalId?: string | null
  /**
   * A sala do horário novo, quando a janela a ofereceu (a do agendamento não
   * serve mais ao procedimento — D2 da 47ª): `null` = sem sala. Ausente: fica a
   * que o agendamento tem.
   */
  roomId?: string | null
}): Promise<{ ok: true; deAgendadoPara: string } | { error: string }> {
  const existente = await agendamentoAoAlcance(admin, ctx, input.appointmentId)
  if (!existente) return { error: 'Agendamento não encontrado.' }
  if (FINALIZADOS.includes(existente.status)) return { error: 'Este agendamento já foi finalizado.' }
  // O atendimento já começou: o horário dele é o que está acontecendo (C15, F65).
  if (existente.status === 'IN_PROGRESS') return { error: 'Este agendamento está em atendimento agora: não se remarca. Para desistir, use "Cancelar" no atendimento.' }
  const inicio = new Date(input.scheduledAt)
  if (Number.isNaN(inicio.getTime())) return { error: 'Data inválida.' }
  // O horário NOVO que já passou não se remarca (o Heitor, 25/11: "remarcar para o passado é possível desde que
  // não tenha passado do horario já, o que tornaria impossível desse atendimento acontecer"). Mais cedo que o
  // marcado, mas à frente, pode. Só trocar a profissional (o horário fica) não é horário novo.
  if (inicio.getTime() !== new Date(existente.scheduled_at).getTime()) {
    const passou = recusaDoHorarioPassado(inicio.toISOString(), new Date(), existente.fuso)
    if (passou) return { error: passou }
    // PP-05 (decisão do Claude, 27/11 — A3 da 37ª): a sessão do pacote ou do pré-pago não vai para depois da validade.
    const vencido = await recusaDoCreditoDoAgendamento(admin, existente.id, inicio.toISOString(), existente.fuso)
    if (vencido) return { error: vencido }
  }

  // O profissional novo vinha do formulário sem conferência nenhuma.
  const recusa = await conferirPecasDoAgendamento(admin, ctx, { professionalId: input.professionalId || null })
  if (recusa) return { error: recusa }

  // A SALA (AG-43; D2 da 47ª): remarcar é encaixar de novo, e a sala se confere
  // como na criação (`recusaDaSala`: ativa na unidade e usada para o
  // procedimento). O marcado guarda o que tinha (PC-10) — só o horário novo
  // confere a sala que fica; a escolhida na janela (a do agendamento não servia
  // mais) passa pelas peças. A sala é opcional (H1): `null` tira a sala.
  const novoHorario = inicio.getTime() !== new Date(existente.scheduled_at).getTime()
  const trocaASala = input.roomId !== undefined && (input.roomId || null) !== existente.room_id
  const sala = trocaASala ? (input.roomId || null) : existente.room_id
  if (trocaASala || (novoHorario && existente.room_id)) {
    const ag = await ler(admin.from('appointments').select('procedure_id').eq('id', existente.id).maybeSingle(),
      'buscar o procedimento do agendamento') as { procedure_id: string | null } | null
    const procedureId = ag?.procedure_id ?? null
    if (trocaASala && input.roomId) {
      const recusaDaEscolhida = await conferirPecasDoAgendamento(admin, ctx, { branchId: existente.branch_id, roomId: input.roomId, procedureId })
      if (recusaDaEscolhida) return { error: recusaDaEscolhida }
    } else if (!trocaASala && existente.room_id && await recusaDaSala(admin, { branchId: existente.branch_id, roomId: existente.room_id, procedureId })) {
      return { error: RECUSA_DA_SALA_QUE_NAO_SERVE }
    }
  }
  // Outra profissional (o arraste para outra coluna — A22 da 8ª): ela tem de
  // atender NA UNIDADE do agendamento (o "Atende" por unidade, decisão 2).
  const trocaDe = input.professionalId && input.professionalId !== existente.professional_id ? input.professionalId : null
  if (trocaDe) {
    const naoAtende = await recusaDeQuemNaoAtende(admin, ctx.tenantId!, trocaDe, existente.branch_id)
    if (naoAtende) return { error: naoAtende }
  }

  // Conflito: remarcar para cima de outro agendamento do mesmo profissional
  // passava (a criação conferia; a remarcação, não — até 2026-10-08). Em
  // qualquer unidade da rede, com a duração de cada um (horarioOcupado).
  const profissional = input.professionalId || existente.professional_id
  const choque = profissional ? await primeiroConflito(admin, {
    tenantId: ctx.tenantId!, professionalId: profissional, excluir: existente.id,
    inicio, duracaoMin: existente.duration_min || 60,
  }) : null
  // A30: o outro atendimento de OUTRA unidade diz qual.
  if (choque) return { error: recusaDoConflito(choque, existente.branch_id) }
  // E a sala, quando o agendamento tem uma (a escolhida, se trocou).
  if (sala && await horarioOcupado(admin, {
    tenantId: ctx.tenantId!, roomId: sala, branchId: existente.branch_id, excluir: existente.id,
    inicio, duracaoMin: existente.duration_min || 60,
  })) {
    return { error: 'Esta sala já está ocupada nesse horário.' }
  }
  // O BLOQUEIO (R07, o Heitor, 26/11: "r07 se ta bloqueado não dá pra marcar"):
  // mover PARA dentro dele não se faz — o horário novo, de quem atende e da sala
  // do agendamento; só a troca de quem atende, o bloqueio de quem recebe. Ficar
  // onde está (um bloqueio criado depois) não é mover: o que já está marcado continua.
  // A sala escolhida no remarcar entra também (é o horário novo dela).
  if (novoHorario || trocaDe || trocaASala) {
    const bloqueado = await recusaDoBloqueioNoHorario(admin, {
      professionalId: profissional, roomId: novoHorario || trocaASala ? sala : null,
      inicio, duracaoMin: existente.duration_min || 60, branchId: existente.branch_id,
    })
    if (bloqueado) return { error: bloqueado }
  }

  // Com a guarda do status: concluído entre a leitura e a escrita não remarca.
  // H3 (opção c, o Heitor, 2026-11-11): a equipe ou o Copilot remarcaram —
  // ninguém ouviu a cliente. O horário novo volta a Agendado e a confirmação é
  // pedida de novo (era o inverso: ficava "Confirmado" no horário que ela não
  // confirmou). Só a troca de profissional no mesmo horário mantém a situação.
  const mudaOHorario = inicio.getTime() !== new Date(existente.scheduled_at).getTime()
  const remarcadas = await gravar(admin.from('appointments').update({
    scheduled_at:    inicio.toISOString(),
    professional_id: input.professionalId || undefined,
    ...(trocaASala ? { room_id: input.roomId || null } : {}),
    updated_at:      new Date().toISOString(),
    ...(mudaOHorario ? { status: 'SCHEDULED', confirmed_at: null, arrived_at: null } : {}),
  }).eq('id', existente.id).not('status', 'in', ABERTOS_NAO).neq('status', 'IN_PROGRESS').select('id'), 'reagendar') as { id: string }[] | null
  if (!remarcadas?.length) return { error: 'Este agendamento já foi finalizado.' }

  const userName = ctx.userName || await getUserName(admin, ctx.userId)
  // A2 da 31ª (princípio 3): de quando para quando — o horário de antes fica gravado.
  await logHistory(admin, existente.id, ctx.internalUserId, userName, 'RESCHEDULED',
    textoDaRemarcacao({ de: existente.scheduled_at, para: inicio.toISOString(), fuso: existente.fuso }),
    { scheduled_at: inicio.toISOString(), de_scheduled_at: existente.scheduled_at })
  // A troca de profissional junto (o arraste para outra coluna): o histórico
  // diz de quem para quem (A22 da 8ª), não só "Remarcado".
  if (trocaDe) {
    const nomes = await ler(admin.from('users').select('id, name')
      .in('id', [trocaDe, ...(existente.professional_id ? [existente.professional_id] : [])]), 'buscar os profissionais') as { id: string; name: string }[] | null
    const nomeDe = (id: string | null) => (id && nomes?.find(n => n.id === id)?.name) || null
    await logHistory(admin, existente.id, ctx.internalUserId, userName, 'REASSIGNED',
      textoDaTroca(nomeDe(existente.professional_id), nomeDe(trocaDe) ?? trocaDe),
      { old_professional_id: existente.professional_id, new_professional_id: trocaDe })
  }
  await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_REMARCADO, existente.id, { ...ctx, userName }, {
    deAgendadoPara: existente.scheduled_at ?? null,
  })
  return { ok: true, deAgendadoPara: existente.scheduled_at }
}

/**
 * MUDAR A UNIDADE de um agendamento (A33 da 9ª simulação, 2026-11-07; H5: "a
 * cliente é da clínica, pode agendar em qualquer unidade"): mover a sessão da
 * Luana para a Menino Deus exigia cancelar e refazer. O horário fica (mudar o
 * horário é o remarcar); a profissional é uma que ATENDE na unidade nova
 * (`recusaDeQuemNaoAtende`) e está livre, a sala (opcional) é da unidade nova e
 * livre, e quem muda alcança as DUAS unidades. O avulso passa ao preço da
 * unidade nova (D2); o que já foi pago (pacote, plano, pré-pago) ou tem
 * lançamento fica com o preço que tinha. O histórico diz de onde para onde.
 */
export async function mudarUnidadeCore(admin: Admin, ctx: TenantContext, input: {
  appointmentId: string; branchId: string; professionalId: string; roomId?: string | null
}): Promise<{ ok: true; de: string; para: string } | { error: string }> {
  const existente = await agendamentoAoAlcance(admin, ctx, input.appointmentId)
  if (!existente || !alcancaUnidade(ctx, existente.branch_id)) return { error: 'Agendamento não encontrado.' }
  if (!['SCHEDULED', 'CONFIRMED'].includes(existente.status)) {
    return { error: 'Só o agendamento que ainda não começou muda de unidade.' }
  }
  if (input.branchId === existente.branch_id) return { error: 'O agendamento já é desta unidade.' }
  if (!alcancaUnidade(ctx, input.branchId)) return { error: 'Unidade não encontrada.' }

  const ag = await ler(admin.from('appointments').select('procedure_id, procedures(price)')
    .eq('id', existente.id).maybeSingle(), 'buscar o procedimento do agendamento') as
    { procedure_id: string | null; procedures: { price: number | null } | null } | null
  const procedureId = ag?.procedure_id ?? null
  const recusa = await conferirPecasDoAgendamento(admin, ctx, {
    branchId: input.branchId, professionalId: input.professionalId, roomId: input.roomId ?? null, procedureId,
  })
  if (recusa) return { error: recusa }
  const naoAtende = await recusaDeQuemNaoAtende(admin, ctx.tenantId!, input.professionalId, input.branchId)
  if (naoAtende) return { error: naoAtende }
  const inicio = new Date(existente.scheduled_at)
  const duracaoMin = existente.duration_min || 60
  const choque = await primeiroConflito(admin, {
    tenantId: ctx.tenantId!, professionalId: input.professionalId, excluir: existente.id, inicio, duracaoMin,
  })
  if (choque) return { error: recusaDoConflito(choque, input.branchId) }
  if (input.roomId && await horarioOcupado(admin, {
    tenantId: ctx.tenantId!, roomId: input.roomId, branchId: input.branchId, excluir: existente.id, inicio, duracaoMin,
  })) return { error: 'Esta sala já está ocupada nesse horário.' }
  // R07: quem recebe e a sala nova, bloqueados no horário, não recebem.
  const bloqueado = await recusaDoBloqueioNoHorario(admin, {
    professionalId: input.professionalId, roomId: input.roomId ?? null, inicio, duracaoMin, branchId: input.branchId,
  })
  if (bloqueado) return { error: bloqueado }

  // O preço: o avulso ainda sem lançamento passa ao da unidade nova (D2 da 9ª).
  const [jaPago, lancamentos] = await Promise.all([
    pagosAntes(admin, [existente.id]),
    ler(admin.from('financial_transactions').select('id').eq('appointment_id', existente.id)
      .or('notes.is.null,notes.neq.Estornada').limit(1), 'buscar o lançamento do agendamento') as Promise<{ id: string }[] | null>,
  ])
  const avulso = !jaPago.has(existente.id) && !(lancamentos ?? []).length && procedureId
  const precoNovo = avulso
    ? await precoDoProcedimentoNaUnidade(admin, procedureId, input.branchId, ag?.procedures?.price ?? null)
    : undefined

  const mudados = await gravar(admin.from('appointments').update({
    branch_id: input.branchId, professional_id: input.professionalId, room_id: input.roomId ?? null,
    ...(precoNovo !== undefined ? { price: precoNovo } : {}),
    updated_at: new Date().toISOString(),
  }).eq('id', existente.id).in('status', ['SCHEDULED', 'CONFIRMED']).select('id'), 'mudar a unidade do agendamento') as { id: string }[] | null
  if (!mudados?.length) return { error: 'O agendamento mudou de situação. Confira na agenda.' }

  const [unidades, nomes] = await Promise.all([
    ler(admin.from('branches').select('id, name').in('id', [existente.branch_id, input.branchId]), 'buscar as unidades') as Promise<{ id: string; name: string }[] | null>,
    ler(admin.from('users').select('id, name').in('id', [input.professionalId, ...(existente.professional_id ? [existente.professional_id] : [])]), 'buscar os profissionais') as Promise<{ id: string; name: string }[] | null>,
  ])
  const de = unidades?.find(u => u.id === existente.branch_id)?.name ?? 'outra unidade'
  const para = unidades?.find(u => u.id === input.branchId)?.name ?? 'outra unidade'
  const userName = ctx.userName || await getUserName(admin, ctx.userId)
  await logHistory(admin, existente.id, ctx.internalUserId, userName, 'BRANCH_CHANGED',
    `Unidade mudada de ${de} para ${para}`, { old_branch_id: existente.branch_id, new_branch_id: input.branchId })
  if (input.professionalId !== existente.professional_id) {
    const nomeDe = (id: string | null) => (id && nomes?.find(n => n.id === id)?.name) || null
    await logHistory(admin, existente.id, ctx.internalUserId, userName, 'REASSIGNED',
      textoDaTroca(nomeDe(existente.professional_id), nomeDe(input.professionalId) ?? input.professionalId),
      { old_professional_id: existente.professional_id, new_professional_id: input.professionalId })
  }
  await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_REMARCADO, existente.id, { ...ctx, userName }, {
    deAgendadoPara: existente.scheduled_at ?? null,
  })
  return { ok: true, de, para }
}

export async function cancelarCore(admin: Admin, ctx: TenantContext, input: {
  appointmentId: string; motivo: string
}): Promise<{ ok: true } | { error: string }> {
  const motivo = input.motivo.trim()
  if (!motivo) return { error: 'Informe o motivo do cancelamento.' }
  const existente = await agendamentoAoAlcance(admin, ctx, input.appointmentId)
  if (!existente) return { error: 'Agendamento não encontrado.' }
  if (FINALIZADOS.includes(existente.status)) return { error: 'Agendamento já finalizado.' }
  // Cancelar o Em atendimento é DESISTIR dele: o Atendimento em Gerenciar
  // (CLAUDE.md §11, o Heitor, 18/11); o resto, a Agenda em Gerenciar. Quem
  // chama confere só a porta
  // (`podeCancelarAlgum`): a regra depende da situação, lida aqui.
  const recusa = recusaDoCancelar(ctx, existente)
  if (recusa) return { error: recusa }

  // A gravação vale só na situação lida: o agendado que virou Em atendimento
  // no meio não é cancelado por quem só tem a Agenda.
  const canceladas = await gravar(admin.from('appointments').update({
    status: 'CANCELLED', cancelled_at: new Date().toISOString(), cancellation_reason: motivo,
  }).eq('id', existente.id).eq('status', existente.status).not('status', 'in', ABERTOS_NAO).select('id'), 'cancelar a sessão') as { id: string }[] | null
  if (!canceladas?.length) return { error: 'O agendamento mudou de situação. Confira na agenda.' }

  const userName = ctx.userName || await getUserName(admin, ctx.userId)
  await logHistory(admin, existente.id, ctx.internalUserId, userName, 'CANCELLED', `Cancelado: ${motivo}`)
  await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_CANCELADO, existente.id, { ...ctx, userName }, { motivo })
  return { ok: true }
}

/**
 * CONFIRMAR a presença — o núcleo da agenda e do Copilot. Só de "agendado":
 * com a guarda do status na própria escrita, o que mudou no meio não confirma.
 */
export async function confirmarCore(admin: Admin, ctx: TenantContext, appointmentId: string): Promise<{ ok: true } | { error: string }> {
  const existente = await agendamentoAoAlcance(admin, ctx, appointmentId)
  if (!existente) return { error: 'Agendamento não encontrado.' }
  const confirmadas = await gravar(admin.from('appointments')
    .update({ status: 'CONFIRMED', confirmed_at: new Date().toISOString() })
    .eq('id', existente.id).eq('status', 'SCHEDULED').select('id'), 'confirmar o agendamento') as { id: string }[] | null
  if (!confirmadas?.length) return { error: 'O agendamento mudou de situação. Confira na agenda.' }

  const userName = ctx.userName || await getUserName(admin, ctx.userId)
  await logHistory(admin, existente.id, ctx.internalUserId, userName, 'CONFIRMED', 'Agendamento confirmado')
  await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_CONFIRMADO, existente.id, { ...ctx, userName })
  return { ok: true }
}

/**
 * Depois de mexer num agendamento: os dois portais olham a mesma agenda
 * (confirmar pela rede aparece na unidade, e vice-versa) e o cache da rede.
 */
export function revalidarAgendamento(ctx: TenantContext, appointmentId: string, slug?: string | null): void {
  if (slug) {
    revalidatePath(`/${slug}/agenda`)
    revalidatePath(`/${slug}/agenda/${appointmentId}`)
  }
  revalidatePath('/admin/agenda')
  revalidatePath(`/admin/agenda/${appointmentId}`)
  revalidateTag(`appointments:${ctx.tenantId!}`, { expire: 0 })
}

/**
 * O CHECK-IN ("a cliente chegou") — o núcleo da agenda e do Copilot
 * (2026-10-08). Desde 2026-10-21 é um status PRÓPRIO, "Chegou" (ARRIVED, com
 * `arrived_at`): antes gravava CONFIRMED, o mesmo de "confirmou presença", e a
 * recepção não distinguia quem já estava na sala de espera. Vale de Agendado
 * (chegar também confirma) ou de Confirmado, com a guarda do status na própria
 * escrita. O aviso (`notifyCheckin`) é do chamador.
 */
export async function checkinCore(admin: Admin, ctx: TenantContext, appointmentId: string): Promise<{ ok: true } | { error: string }> {
  const existente = await agendamentoAoAlcance(admin, ctx, appointmentId)
  if (!existente) return { error: 'Agendamento não encontrado.' }
  if (existente.status !== 'SCHEDULED' && existente.status !== 'CONFIRMED') {
    return { error: 'Check-in só é possível em agendamentos Agendados ou Confirmados.' }
  }
  // A cliente chega no dia dela (A18, 2026-10-27): a chegada de amanhã ou de
  // ontem é engano. Vale para a agenda, o Copilot e "Marcar chegada e iniciar".
  if (!ehODiaDoAgendamento(existente.scheduled_at, new Date(), existente.fuso)) {
    return { error: 'O check-in só se faz no dia do agendamento.' }
  }
  const agora = new Date().toISOString()
  const feitas = await gravar(admin.from('appointments')
    .update({ status: 'ARRIVED', arrived_at: agora, ...(existente.status === 'SCHEDULED' ? { confirmed_at: agora } : {}) })
    .eq('id', existente.id).eq('status', existente.status).select('id'), 'fazer o check-in') as { id: string }[] | null
  if (!feitas?.length) return { error: 'O agendamento mudou de situação. Confira na agenda.' }

  const userName = ctx.userName || await getUserName(admin, ctx.userId)
  await logHistory(admin, existente.id, ctx.internalUserId, userName, 'CHECKIN', 'Check-in feito')
  await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_CHECK_IN, existente.id, { ...ctx, userName })
  return { ok: true }
}

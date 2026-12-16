import 'server-only'
import { after } from 'next/server'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { fusoValido } from '@/lib/unidades/fuso'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, tentar } from '@/lib/db'
import { notificadorDoCliente, notifyUser } from '@/lib/notifications/notify'
import { notificarInteressados } from '@/lib/notifications/interessados'
import { avisarDoPreAtendimento } from '@/lib/pre-atendimento/ficha'
import { quandoNoAviso, tituloComAUnidade, textoDoHorarioMarcado, textoDoRemarcado, textoDoCancelado, textoDoCanceladoParaAEquipe, textoDoConcluido, textoDoPagamento } from '@/lib/appointments/texto-do-aviso'
import { unidadeParaOAviso } from '@/lib/appointments/unidade-do-aviso'

/**
 * O histórico e os avisos da AGENDA, divididos pelas actions (actions/appointments.ts)
 * e pelo Copilot (lib/copilot/ferramentas): saíram de dentro da action em
 * 2026-10-08, para quem grava pelo Copilot avisar exatamente como a tela.
 */

// --- Helpers internos ---------------------------------------------
export async function getUserName(admin: ReturnType<typeof createAdminClient>, authId: string): Promise<string> {
  const data = await ler(admin.from('users').select('name').eq('auth_id', authId).maybeSingle(), 'buscar o usuário')
  return data?.name ?? 'Usuário'
}

export async function logHistory(
  admin: ReturnType<typeof createAdminClient>,
  appointmentId: string,
  internalUserId: string | null,
  userName: string,
  action: string,
  description: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  // A cliente pelo app não é membro (C15, F65): a linha vale com o nome dela
  // ("Fulana (app)") e sem o id. Sem nome nenhum, não há quem registrar.
  if (!internalUserId && !userName.trim()) return
  await tentar(admin.from('appointment_history').insert({
    appointment_id:  appointmentId,
    changed_by_id:   internalUserId,
    changed_by_name: userName,
    action,
    description,
    metadata: metadata ?? null,
  }), 'registrar no histórico do agendamento')
}

// ─── Notificações de eventos de agendamento ───────────────────────────────────
// Disparadas via after() — rodam APÓS a resposta da action, sem atrasá-la.

/**
 * "11/11 às 18:50" no relógio da UNIDADE do agendamento (D2 da 13ª
 * simulação: o sininho e o push diziam a hora do servidor — Brasília —, e a
 * cliente do Acre lia 20:50 para as 18:50, às vezes com o dia errado). Os
 * avisos levam também o nome do relógio fora de Brasília (`quandoNoAviso`): os
 * da cliente desde a A2 da 65ª, os da equipe desde a A2 da 66ª.
 */
export function fmtDateTime(iso: string, fuso?: string): string {
  try { return formatarNoFuso(iso, "dd/MM 'às' HH:mm", fuso) } catch { return '' }
}

export type ApptCtx = {
  clientId: string; professionalId: string | null
  /** Unidade onde o fato aconteceu — e ela que define quem e responsavel. */
  branchId: string | null
  clientName: string; procedureName: string; scheduledAt: string
  slug: string
  /** O fuso da unidade do agendamento (F64): a hora dos avisos sai nele. */
  fuso: string
}

export async function loadApptCtx(
  admin: ReturnType<typeof createAdminClient>,
  appointmentId: string,
): Promise<ApptCtx | null> {
  const data = await ler(admin
    .from('appointments')
    .select('client_id, professional_id, branch_id, scheduled_at, clients(name), procedures(name), branches(slug, fuso)')
    .eq('id', appointmentId)
    .maybeSingle(), 'buscar o agendamento')
  if (!data) return null
  return {
    clientId:       data.client_id as string,
    professionalId: (data.professional_id ?? null) as string | null,
    branchId:       (data.branch_id ?? null) as string | null,
    clientName:     ((data.clients as unknown as { name?: string } | null)?.name ?? 'Cliente'),
    procedureName:  ((data.procedures as unknown as { name?: string } | null)?.name ?? 'Atendimento'),
    scheduledAt:    data.scheduled_at as string,
    slug:           ((data.branches as unknown as { slug?: string } | null)?.slug ?? ''),
    fuso:           fusoValido((data.branches as unknown as { fuso?: string | null } | null)?.fuso),
  }
}

/**
 * Novo agendamento → cliente ('confirmado') + as partes interessadas.
 *
 * "Interessadas" não é mais só o profissional: quem gerencia a agenda da
 * unidade também precisa saber que entrou horário novo. Quem MARCOU sai da
 * lista — ver `interessadosNoFato`. Pedido do Heitor em 2026-09-25.
 */
export function notifyNewAppointment(appointmentId: string, ator?: string | null): void {
  const avisarCliente = notificadorDoCliente()
  after(async () => {
    const admin = createAdminClient()
    const c = await loadApptCtx(admin, appointmentId)
    if (!c) return
    const when = quandoNoAviso(c.scheduledAt, c.fuso)
    const data = { appointment_id: appointmentId }
    const unidade = await unidadeParaOAviso(admin, c.branchId)
    await avisarCliente(admin, c.clientId, {
      // "Marcado", não "confirmado": a clínica ainda não confirmou (simulação de 2026-10-20).
      // Com mais de uma unidade, diz onde (A28).
      type: 'appointment_confirmed', title: 'Horário marcado',
      body: textoDoHorarioMarcado(c.procedureName, quandoNoAviso(c.scheduledAt, c.fuso), unidade), data,
    })
    await avisarDoPreAtendimento(admin, avisarCliente, appointmentId)
    await notificarInteressados(admin,
      { modulo: 'agenda', branchId: c.branchId, envolvidos: [c.professionalId], ator },
      {
        type: 'appointment_new', title: tituloComAUnidade('Novo agendamento', unidade),
        body: `${c.clientName} — ${c.procedureName} em ${when}.`, data,
      })
  })
}

/** Cancelamento → cliente + as partes interessadas. */
export function notifyCancelledAppointment(appointmentId: string, reason?: string | null, ator?: string | null): void {
  const avisarCliente = notificadorDoCliente()
  after(async () => {
    const admin = createAdminClient()
    const c = await loadApptCtx(admin, appointmentId)
    if (!c) return
    const when = quandoNoAviso(c.scheduledAt, c.fuso)
    const data = { appointment_id: appointmentId }
    const unidade = await unidadeParaOAviso(admin, c.branchId)
    await avisarCliente(admin, c.clientId, {
      type: 'appointment_cancelled', title: 'Agendamento cancelado',
      body: textoDoCancelado(c.procedureName, quandoNoAviso(c.scheduledAt, c.fuso), unidade, reason ?? null), data,
    })
    await notificarInteressados(admin,
      { modulo: 'agenda', branchId: c.branchId, envolvidos: [c.professionalId], ator },
      {
        type: 'appointment_cancelled', title: tituloComAUnidade('Agendamento cancelado', unidade),
        // A13 da 41ª: o texto não repete o título.
        body: textoDoCanceladoParaAEquipe(c.clientName, c.procedureName, when, reason ?? null), data,
      })
  })
}

/** Remarcação → cliente + as partes interessadas, com o novo horário. */
export function notifyRescheduledAppointment(appointmentId: string, ator?: string | null): void {
  const avisarCliente = notificadorDoCliente()
  after(async () => {
    const admin = createAdminClient()
    const c = await loadApptCtx(admin, appointmentId)
    if (!c) return
    const when = quandoNoAviso(c.scheduledAt, c.fuso)
    const data = { appointment_id: appointmentId }
    const unidade = await unidadeParaOAviso(admin, c.branchId)
    await avisarCliente(admin, c.clientId, {
      type: 'appointment_rescheduled', title: 'Agendamento remarcado',
      body: textoDoRemarcado(c.procedureName, quandoNoAviso(c.scheduledAt, c.fuso), unidade), data,
    })
    await notificarInteressados(admin,
      { modulo: 'agenda', branchId: c.branchId, envolvidos: [c.professionalId], ator },
      {
        type: 'appointment_rescheduled', title: tituloComAUnidade('Agendamento remarcado', unidade),
        body: `${c.clientName} — novo horário: ${when}.`, data,
      })
  })
}

/**
 * Check-in → profissional, e só ele.
 *
 * Aqui a parte interessada é uma: quem vai atender precisa saber que a pessoa
 * chegou. Avisar a gerência de cada chegada seria um sino tocando o dia
 * inteiro — e sino que toca sempre deixa de ser lido.
 *
 * Quem atende e marcou a própria chegada (`ator`) não é avisada: quem causou o
 * fato não recebe o aviso dele (NE-04).
 */
export function notifyCheckin(appointmentId: string, ator: string | null | undefined): void {
  after(async () => {
    const admin = createAdminClient()
    const c = await loadApptCtx(admin, appointmentId)
    if (!c?.professionalId || c.professionalId === ator) return
    const unidade = await unidadeParaOAviso(admin, c.branchId)
    await notifyUser(admin, c.professionalId, {
      type: 'client_checkin', title: tituloComAUnidade('Check-in feito', unidade),
      body: `${c.clientName} fez check-in para ${c.procedureName}.`,
      data: { appointment_id: appointmentId },
    })
  })
}

/** Conclusão → cliente: pedir confirmação + avaliação do atendimento. */
export function notifyCompleted(appointmentId: string): void {
  const avisarCliente = notificadorDoCliente()
  after(async () => {
    const admin = createAdminClient()
    const c = await loadApptCtx(admin, appointmentId)
    if (!c) return
    await avisarCliente(admin, c.clientId, {
      type: 'appointment_completed', title: 'Confirme seu atendimento',
      body: textoDoConcluido(c.procedureName),
      data: {
        appointment_id: appointmentId,
        link: c.slug ? `/${c.slug}/cliente/atendimentos/${appointmentId}/confirmar` : undefined,
      },
    })
  })
}

/** Pagamento confirmado → cliente. */
export function notifyPayment(appointmentId: string): void {
  const avisarCliente = notificadorDoCliente()
  after(async () => {
    const admin = createAdminClient()
    const c = await loadApptCtx(admin, appointmentId)
    if (!c) return
    await avisarCliente(admin, c.clientId, {
      type: 'payment_received', title: 'Pagamento confirmado',
      body: textoDoPagamento(c.procedureName),
      data: { appointment_id: appointmentId },
    })
  })
}

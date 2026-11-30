'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { z } from 'zod'
import { EVENTOS } from '@estetica-os/types'
import { getTenantContext, assertClient } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { computeAvailableSlots, candidatasDoDia, conferirPecasDoAgendamento, horarioOcupado, quemRealizaNaUnidade } from '@/lib/appointments/core'
import { proximosDias, DIAS_DO_REMARCAR } from '@/lib/appointments/dias-livres'
import { textoDaTroca } from '@/lib/appointments/troca-de-profissional'
import { textoDaRemarcacao } from '@/lib/appointments/texto-da-remarcacao'
import { pagosAntes } from '@/lib/appointments/pago-antes'
import { precoDoProcedimentoNaUnidade } from '@/lib/procedimentos/preco-na-unidade'
import { ofereceNaUnidade, COLUNAS_DA_OFERTA } from '@/lib/procedimentos/disponivel-na-unidade'
import { recusaDaSala, salaUnicaDoHorario } from '@/lib/appointments/salas'
import { bloqueiosQueBatem } from '@/lib/agenda/bloqueios'
import { escolherQuemAtende, juntarHorarios } from '@/lib/appointments/sem-preferencia'
import { logHistory, notifyCancelledAppointment, notifyRescheduledAppointment } from '@/lib/appointments/avisos'
import { emitirEventoDeAgendamento } from '@/lib/events/agendamento'
import { dayKeyTZ, partsInTZ } from '@/lib/datetime'
import { lerFusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { recusaDoCreditoDoAgendamento } from '@/lib/creditos/credito'
import { falaDaRede, type FalaDaRede } from '@/lib/clientes/fala-da-rede'
import { horasDoPrazo } from '@/lib/clientes/agenda-do-portal'

/**
 * A cliente cancela e remarca pelo portal (2026-10-21, decisão do Heitor): até
 * o prazo da rede (`tenants.portal_prazo_alteracao_horas`, 24h por padrão);
 * depois dele, só falando com a rede. Só a ficha DELA (ctx.clientId, a da
 * rede do endereço), só o que ainda vai acontecer, e o horário novo tem de
 * ser um dos que o self-service oferece (os livres do mesmo profissional).
 */

/** A51 da 12ª: o remarcado diz com quem ficou (`quemAtende`, o nome). */
type Resultado = { ok: true; quemAtende?: string | null } | { error: string }
const ABERTOS = ['SCHEDULED', 'CONFIRMED']
const UUID = z.string().uuid()

async function agendamentoDaCliente(appointmentId: string) {
  const ctx = await getTenantContext()
  assertClient(ctx)
  if (!UUID.safeParse(appointmentId).success || !ctx.clientId) return null
  const admin = createAdminClient()
  const a = await ler(admin.from('appointments')
    .select('id, status, scheduled_at, duration_min, branch_id, professional_id, procedure_id, room_id, client_id, clients!inner(name, tenant_id), branches!inner(tenant_id)')
    .eq('id', appointmentId).eq('client_id', ctx.clientId).maybeSingle(), 'buscar o agendamento') as {
      id: string; status: string; scheduled_at: string; duration_min: number; branch_id: string; professional_id: string | null
      procedure_id: string | null; room_id: string | null; client_id: string
      clients: { name: string; tenant_id: string }; branches: { tenant_id: string }
    } | null
  if (!a) return null
  const rede = await ler(admin.from('tenants').select('portal_prazo_alteracao_horas, name').eq('id', a.clients.tenant_id).single(),
    'ler o prazo do portal') as { portal_prazo_alteracao_horas: number; name: string | null } | null
  // CA1: as recusas dizem o nome da rede ("fale com Estética Bella"), não "a equipe".
  return { ctx, admin, a, prazoHoras: rede?.portal_prazo_alteracao_horas ?? 24, fala: falaDaRede(rede?.name) }
}

function recusaDoPrazo(scheduledAt: string, prazoHoras: number, fala: FalaDaRede): string | null {
  const falta = new Date(scheduledAt).getTime() - Date.now()
  if (falta < prazoHoras * 3600_000) {
    // A2 da 52ª: "1 hora"; com o prazo 0, até o horário.
    return `Pelo app, só até ${prazoHoras > 0 ? `${horasDoPrazo(prazoHoras)} antes do horário` : 'o horário'}. Para mudar agora, ${fala.faleCom}.`
  }
  return null
}

export async function cancelarPelaCliente(appointmentId: string, motivo: string): Promise<Resultado> {
  try {
    const achado = await agendamentoDaCliente(appointmentId)
    if (!achado) return { error: 'Agendamento não encontrado.' }
    const { ctx, admin, a, prazoHoras, fala } = achado
    if (!ABERTOS.includes(a.status)) return { error: 'Este agendamento não pode mais ser cancelado.' }
    const recusa = recusaDoPrazo(a.scheduled_at, prazoHoras, fala)
    if (recusa) return { error: recusa }
    // A61: sem motivo digitado, "Pela cliente no app" — era "Pela cliente no
    // app: Cancelado pela cliente no app".
    const digitado = (motivo ?? '').trim().slice(0, 300)
    const porque = digitado || 'Cancelado pela cliente no app'

    const canceladas = await gravar(admin.from('appointments').update({
      status: 'CANCELLED', cancelled_at: new Date().toISOString(),
      cancellation_reason: digitado ? `Pela cliente no app: ${digitado}` : 'Pela cliente no app',
    }).eq('id', a.id).in('status', ABERTOS).select('id'), 'cancelar o agendamento') as { id: string }[] | null
    if (!canceladas?.length) return { error: 'Este agendamento não pode mais ser cancelado.' }

    await logHistory(admin, a.id, null, `${a.clients.name} (app)`, 'CANCELLED', digitado ? `Cancelado pela cliente no app: ${digitado}` : 'Cancelado pela cliente no app')
    await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_CANCELADO, a.id, { tenantId: a.clients.tenant_id }, {
      motivo: porque, ator: { tipo: 'cliente', id: ctx.clientId! }, origem: 'app',
    })
    notifyCancelledAppointment(a.id, porque, null)
    revalidateTag(`appointments:${a.clients.tenant_id}`, { expire: 0 })
    revalidatePath('/[slug]/cliente/agendamentos', 'page')
    return { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * "Sem preferência" no remarcar (A59): as candidatas do dia entre quem atende
 * na unidade e REALIZA o procedimento, sem o próprio agendamento ocupando o
 * horário — as mesmas do agendar (`candidatasDoDia`).
 */
async function candidatasParaRemarcar(admin: ReturnType<typeof createAdminClient>, a: {
  id: string; branch_id: string; procedure_id: string | null; duration_min: number; clients: { tenant_id: string }
}, dia: string, unidade = a.branch_id) {
  return candidatasDoDia(admin, a.clients.tenant_id, unidade, dia, a.duration_min || 30, a.procedure_id, a.id)
}

/**
 * A unidade do remarcar (A15, F65): a do agendamento, ou outra ATIVA da clínica
 * que FAZ o procedimento (H5: a cliente é da clínica). Nula quando não serve.
 */
async function unidadeDoRemarcar(admin: ReturnType<typeof createAdminClient>, a: {
  branch_id: string; procedure_id: string | null; clients: { tenant_id: string }
}, pedida?: string | null): Promise<string | null> {
  if (!pedida || pedida === a.branch_id) {
    // F72: o horário NOVO não nasce numa unidade desativada — a cliente escolhe outra.
    const ativa = await ler(admin.from('branches').select('is_active').eq('id', a.branch_id).maybeSingle(), 'buscar a unidade') as { is_active: boolean } | null
    return ativa?.is_active === false ? null : a.branch_id
  }
  if (!UUID.safeParse(pedida).success) return null
  const unidade = await ler(admin.from('branches').select('id').eq('id', pedida)
    .eq('tenant_id', a.clients.tenant_id).eq('is_active', true).maybeSingle(), 'buscar a unidade')
  if (!unidade) return null
  if (!a.procedure_id) return pedida
  const proc = await ler(admin.from('procedures').select(COLUNAS_DA_OFERTA).eq('id', a.procedure_id).maybeSingle(),
    'conferir onde o procedimento é feito') as { branch_id: string | null; procedure_branch_availability: { branch_id: string }[] | null } | null
  return proc && ofereceNaUnidade(proc, pedida) ? pedida : null
}

export async function remarcarPelaCliente(
  appointmentId: string, scheduledAt: string, semPreferencia = false,
  /** A unidade nova (A15): sem ela, a do agendamento. */
  branchId: string | null = null,
  /** 22ª A42: outra pessoa que realiza o procedimento, escolhida no "Com quem?". */
  profissionalId: string | null = null,
): Promise<Resultado> {
  try {
    const achado = await agendamentoDaCliente(appointmentId)
    if (!achado) return { error: 'Agendamento não encontrado.' }
    const { ctx, admin, a, prazoHoras, fala } = achado
    if (!ABERTOS.includes(a.status)) return { error: 'Este agendamento não pode mais ser remarcado.' }
    const recusa = recusaDoPrazo(a.scheduled_at, prazoHoras, fala)
    if (recusa) return { error: recusa }
    const outraPessoa = !semPreferencia && !!profissionalId && profissionalId !== a.professional_id
    if (outraPessoa && !UUID.safeParse(profissionalId).success) return { error: 'Escolha com quem de novo.' }
    if (!a.professional_id && !semPreferencia && !outraPessoa) return { error: `${fala.FaleCom} para remarcar este horário.` }
    const unidade = await unidadeDoRemarcar(admin, a, branchId)
    if (!unidade) return { error: 'Esta unidade não atende este procedimento agora. Escolha outra.' }
    const mudaDeUnidade = unidade !== a.branch_id

    // O horário novo é um dos livres do self-service: da mesma profissional,
    // ou, em "Sem preferência" (A59), de quem estiver livre e realizar o
    // procedimento — a escolha do agendar (`escolherQuemAtende`).
    const inicio = new Date(scheduledAt)
    if (Number.isNaN(inicio.getTime()) || inicio.getTime() <= Date.now()) return { error: 'Escolha um horário a partir de agora.' }
    // No relógio da unidade (F62) — a do horário novo.
    const fuso = await lerFusoDaUnidade(admin, unidade)
    const p = partsInTZ(inicio, fuso)
    const hora = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
    if (p.second !== 0) return { error: 'Este horário não está mais disponível. Escolha outro.' }
    let profissional = a.professional_id
    let nomeDeQuemAtende: string | null = null
    if (semPreferencia) {
      const candidatas = await candidatasParaRemarcar(admin, a, dayKeyTZ(inicio, fuso), unidade)
      profissional = escolherQuemAtende(candidatas, hora)
      if (!profissional) return { error: 'Este horário não está mais disponível. Escolha outro.' }
      nomeDeQuemAtende = candidatas.find(c => c.id === profissional)?.nome ?? null
    } else if (outraPessoa) {
      // 22ª A42: a pessoa escolhida no "Com quem?" — realiza o procedimento,
      // atende na unidade e está livre no horário (as mesmas do agendar).
      const escolhida = (await candidatasParaRemarcar(admin, a, dayKeyTZ(inicio, fuso), unidade)).find(c => c.id === profissionalId)
      if (!escolhida || !escolhida.livres.includes(hora)) return { error: 'Este horário não está mais disponível. Escolha outro.' }
      profissional = escolhida.id
      nomeDeQuemAtende = escolhida.nome
    } else {
      const livres = await computeAvailableSlots(admin, unidade, a.professional_id!, dayKeyTZ(inicio, fuso), a.duration_min || 30, a.id)
      if (!livres.includes(hora)) return { error: 'Este horário não está mais disponível. Escolha outro.' }
    }

    // D8 da 12ª: a sala no horário novo. A que ele tinha fica, se segue livre;
    // senão, a sala única que serve ao procedimento, livre (a regra da única
    // opção, A2 da 10ª); senão, sem sala — a sala é opcional (H1), e a cliente
    // não escolhe sala.
    const duracao = a.duration_min || 30
    // E não bloqueada no horário novo (R07, o Heitor, 26/11: "se ta bloqueado não dá pra marcar"). E que ainda SERVE
    // ao procedimento (D2 da 47ª, AG-43: o procedimento saiu dela, ou ela foi desativada): senão, a regra da única.
    const salaDeAntesLivre = !mudaDeUnidade && !!a.room_id
      && !(await recusaDaSala(admin, { branchId: unidade, roomId: a.room_id, procedureId: a.procedure_id }))
      && !(await horarioOcupado(admin, {
      tenantId: a.clients.tenant_id, roomId: a.room_id, branchId: unidade, inicio, duracaoMin: duracao, excluir: a.id,
    })) && !(await bloqueiosQueBatem(admin, { roomId: a.room_id, inicio, fim: new Date(inicio.getTime() + duracao * 60_000) })).length
    const sala = salaDeAntesLivre ? a.room_id : (await salaUnicaDoHorario(admin, {
      tenantId: a.clients.tenant_id, branchId: unidade, procedureId: a.procedure_id, inicio, duracaoMin: duracao, excluir: a.id,
    })).salaId

    // As peças pelo NÚCLEO (C8, F65): a ficha ativa, a profissional ativa que
    // atende na unidade, o procedimento feito nela e a sala — o que o agendar
    // confere. O app remarcava gravando direto.
    const recusaDasPecas = await conferirPecasDoAgendamento(admin, { ...ctx, tenantId: a.clients.tenant_id, branchId: null }, {
      branchId: unidade, professionalId: profissional, clientId: a.client_id, roomId: sala, procedureId: a.procedure_id,
    })
    if (recusaDasPecas) return { error: recusaDasPecas }
    // PP-05 (decisão do Claude, 27/11 — A3 da 37ª): a sessão do pacote ou do pré-pago não vai para depois da validade.
    const vencido = await recusaDoCreditoDoAgendamento(admin, a.id, inicio.toISOString(), fuso)
    if (vencido) return { error: vencido }

    // Outra unidade: o avulso ainda sem lançamento passa ao preço dela (D2 da
    // 9ª, a regra do mudar de unidade da equipe); o já pago fica como estava.
    let precoNovo: number | undefined
    if (mudaDeUnidade && a.procedure_id) {
      const [jaPago, lancamentos, proc] = await Promise.all([
        pagosAntes(admin, [a.id]),
        ler(admin.from('financial_transactions').select('id').eq('appointment_id', a.id)
          .or('notes.is.null,notes.neq.Estornada').limit(1), 'buscar o lançamento do agendamento') as Promise<{ id: string }[] | null>,
        ler(admin.from('procedures').select('price').eq('id', a.procedure_id).maybeSingle(), 'buscar o preço do procedimento') as Promise<{ price: number | null } | null>,
      ])
      if (!jaPago.has(a.id) && !(lancamentos ?? []).length) {
        precoNovo = await precoDoProcedimentoNaUnidade(admin, a.procedure_id, unidade, proc?.price ?? null)
      }
    }

    // O horário novo volta a AGENDADO, como no remarcar da equipe e do Copilot
    // (o Heitor, 25/11, ao rever a H3: "Ela já desmarcou uma vez, pode acabar
    // desmarcando de novo, melhor reconfirmar."): a confirmação se pede de novo.
    const agora = new Date().toISOString()
    const remarcadas = await gravar(admin.from('appointments').update({
      scheduled_at: inicio.toISOString(), status: 'SCHEDULED', confirmed_at: null, arrived_at: null, updated_at: agora,
      professional_id: profissional, sem_preferencia: semPreferencia, room_id: sala, branch_id: unidade,
      ...(precoNovo !== undefined ? { price: precoNovo } : {}),
    }).eq('id', a.id).in('status', ABERTOS).select('id'), 'remarcar o agendamento') as { id: string }[] | null
    if (!remarcadas?.length) return { error: 'Este agendamento não pode mais ser remarcado.' }

    const quem = `${a.clients.name} (app)`
    // A2 da 31ª (princípio 3): de quando para quando — o de antes no relógio da unidade de antes.
    const fusoDeAntes = mudaDeUnidade ? await lerFusoDaUnidade(admin, a.branch_id) : fuso
    await logHistory(admin, a.id, null, quem, 'RESCHEDULED',
      textoDaRemarcacao({ de: a.scheduled_at, fusoDeAntes, para: inicio.toISOString(), fuso, pelaCliente: true }),
      { scheduled_at: inicio.toISOString(), de_scheduled_at: a.scheduled_at })
    const ids = [...new Set([a.professional_id, profissional].filter(Boolean))] as string[]
    const [nomes, unidades] = await Promise.all([
      ids.length
        ? ler(admin.from('users').select('id, name').in('id', ids).eq('tenant_id', a.clients.tenant_id), 'buscar as profissionais') as Promise<{ id: string; name: string }[] | null>
        : Promise.resolve([] as { id: string; name: string }[]),
      mudaDeUnidade
        ? ler(admin.from('branches').select('id, name').in('id', [a.branch_id, unidade]), 'buscar as unidades') as Promise<{ id: string; name: string }[] | null>
        : Promise.resolve([] as { id: string; name: string }[]),
    ])
    const nomeDe = (id: string | null) => (id && (nomes ?? []).find(n => n.id === id)?.name) || null
    // A outra unidade, de onde para onde (A15).
    if (mudaDeUnidade) {
      const de = (unidades ?? []).find(u => u.id === a.branch_id)?.name ?? 'outra unidade'
      const para = (unidades ?? []).find(u => u.id === unidade)?.name ?? 'outra unidade'
      await logHistory(admin, a.id, null, quem, 'BRANCH_CHANGED', `Unidade mudada de ${de} para ${para}`,
        { old_branch_id: a.branch_id, new_branch_id: unidade })
    }
    // O "Sem preferência" que troca a profissional diz de quem para quem (C8).
    if (profissional && profissional !== a.professional_id) {
      await logHistory(admin, a.id, null, quem, 'REASSIGNED', textoDaTroca(nomeDe(a.professional_id), nomeDe(profissional) ?? profissional),
        { old_professional_id: a.professional_id, new_professional_id: profissional })
    }
    if (!nomeDeQuemAtende) nomeDeQuemAtende = nomeDe(profissional)
    await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_REMARCADO, a.id, { tenantId: a.clients.tenant_id }, {
      deAgendadoPara: a.scheduled_at, ator: { tipo: 'cliente', id: ctx.clientId! }, origem: 'app',
    })
    notifyRescheduledAppointment(a.id, null)
    revalidateTag(`appointments:${a.clients.tenant_id}`, { expire: 0 })
    revalidatePath('/[slug]/cliente/agendamentos', 'page')
    return { ok: true, quemAtende: nomeDeQuemAtende }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * A56 da 11ª: em "Sem preferência", QUEM fica com o horário escolhido — a
 * mesma escolha do remarcar (`escolherQuemAtende`), dita antes de confirmar
 * (a Bruna virou Carla, e só depois de confirmar ela ficava sabendo).
 */
export async function quemAtendeNoRemarcar(appointmentId: string, dia: string, hora: string, branchId: string | null = null): Promise<{ nome: string | null; mesma: boolean }> {
  try {
    const achado = await agendamentoDaCliente(appointmentId)
    if (!achado || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return { nome: null, mesma: false }
    const unidade = await unidadeDoRemarcar(achado.admin, achado.a, branchId)
    if (!unidade) return { nome: null, mesma: false }
    const candidatas = await candidatasParaRemarcar(achado.admin, achado.a, dia, unidade)
    const id = escolherQuemAtende(candidatas, hora)
    return { nome: candidatas.find(c => c.id === id)?.nome ?? null, mesma: !!id && id === achado.a.professional_id }
  } catch {
    return { nome: null, mesma: false }
  }
}

/** Os horários livres para remarcar: os do self-service, do mesmo profissional (ou de todas, em "Sem preferência") e duração. */
export async function horariosParaRemarcar(
  appointmentId: string, dia: string, semPreferencia = false, branchId: string | null = null,
  /** 22ª A42: outra pessoa que realiza o procedimento (o "Com quem?"). */
  profissionalId: string | null = null,
): Promise<{ slots: string[] } | { error: string }> {
  try {
    const achado = await agendamentoDaCliente(appointmentId)
    if (!achado) return { error: 'Agendamento não encontrado.' }
    const { admin, a } = achado
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { slots: [] }
    // A unidade escolhida no "Em qual unidade?" (A15).
    const unidade = await unidadeDoRemarcar(admin, a, branchId)
    if (!unidade) return { error: 'Esta unidade não atende este procedimento agora. Escolha outra.' }
    return { slots: await livresParaRemarcar(admin, a, dia, unidade, { semPreferencia, profissionalId }) }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

type EscolhaDoComQuem = { semPreferencia: boolean; profissionalId: string | null }

/** Os livres de um dia pela escolha do "Com quem?": sem preferência, outra pessoa ou a mesma. */
async function livresParaRemarcar(admin: ReturnType<typeof createAdminClient>, a: {
  id: string; branch_id: string; procedure_id: string | null; professional_id: string | null; duration_min: number; clients: { tenant_id: string }
}, dia: string, unidade: string, escolha: EscolhaDoComQuem): Promise<string[]> {
  if (escolha.semPreferencia) return juntarHorarios((await candidatasParaRemarcar(admin, a, dia, unidade)).map(c => c.livres))
  if (escolha.profissionalId && escolha.profissionalId !== a.professional_id) {
    if (!UUID.safeParse(escolha.profissionalId).success) return []
    return (await candidatasParaRemarcar(admin, a, dia, unidade)).find(c => c.id === escolha.profissionalId)?.livres ?? []
  }
  if (!a.professional_id) return []
  // A mesma profissional na outra unidade só se ela atende lá.
  if (unidade !== a.branch_id) {
    const atende = await ler(admin.from('users').select('atende_em').eq('id', a.professional_id).maybeSingle(),
      'conferir onde ela atende') as { atende_em: string[] | null } | null
    if (!(atende?.atende_em ?? []).includes(unidade)) return []
  }
  return computeAvailableSlots(admin, unidade, a.professional_id, dia, a.duration_min || 30, a.id)
}

/**
 * 22ª A42 (princípio 7): quem realiza o procedimento na unidade do horário
 * novo — o "Com quem?" do Remarcar, como o "Tem preferência?" do Agendar.
 */
export async function quemRealizaNoRemarcar(appointmentId: string, branchId: string | null = null): Promise<{ pessoas: { id: string; nome: string; atual: boolean }[] } | { error: string }> {
  try {
    const achado = await agendamentoDaCliente(appointmentId)
    if (!achado) return { error: 'Agendamento não encontrado.' }
    const { admin, a } = achado
    const unidade = await unidadeDoRemarcar(admin, a, branchId)
    if (!unidade) return { error: 'Esta unidade não atende este procedimento agora. Escolha outra.' }
    const equipe = await quemRealizaNaUnidade(admin, a.clients.tenant_id, unidade, a.procedure_id)
    return { pessoas: equipe.map(p => ({ id: p.id, nome: p.name, atual: p.id === a.professional_id })) }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * 22ª A42: os dias com horário livre nas próximas duas semanas (no relógio da
 * unidade), pela escolha do "Com quem?" — a cliente não abre dia por dia para
 * achar um. O horário mesmo se escolhe no dia.
 */
export async function diasLivresParaRemarcar(
  appointmentId: string, escolha: EscolhaDoComQuem, branchId: string | null = null,
): Promise<{ dias: string[] } | { error: string }> {
  try {
    const achado = await agendamentoDaCliente(appointmentId)
    if (!achado) return { error: 'Agendamento não encontrado.' }
    const { admin, a } = achado
    const unidade = await unidadeDoRemarcar(admin, a, branchId)
    if (!unidade) return { error: 'Esta unidade não atende este procedimento agora. Escolha outra.' }
    const fuso = await lerFusoDaUnidade(admin, unidade)
    const dias = proximosDias(dayKeyTZ(new Date(), fuso), DIAS_DO_REMARCAR)
    const pela: EscolhaDoComQuem = { semPreferencia: !!escolha?.semPreferencia, profissionalId: escolha?.profissionalId ?? null }
    const livres = await Promise.all(dias.map(d => livresParaRemarcar(admin, a, d, unidade, pela)))
    return { dias: dias.filter((_, i) => (livres[i] ?? []).length > 0) }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

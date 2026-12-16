import 'server-only'
import { after } from 'next/server'
import { z } from 'zod'
import type { TenantContext } from '@estetica-os/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { alcancaUnidade, can } from '@/lib/auth'
import { gravar, ler, lerTodas } from '@/lib/db'
import { conferirPecasDoAgendamento, horarioOcupado, podemOcuparDesde, recusaDoBloqueioNoHorario } from '@/lib/appointments/core'
import { logHistory, loadApptCtx, notifyCancelledAppointment } from '@/lib/appointments/avisos'
import { quandoNoAviso } from '@/lib/appointments/texto-do-aviso'
import { fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { notifyUser } from '@/lib/notifications/notify'
import { podeTrocarResponsavel, trocarResponsavelCore } from '@/lib/crm/responsavel'
import { quemRealizaOsProcedimentos, realiza } from '@/lib/procedimentos/quem-realiza'
import { cancelarCore } from '@/lib/appointments/alteracoes'
import { membroAlcancaAUnidade } from '@/lib/unidades/do-membro'
import { adminsDaRede, mexeNoAtendeDe, souAdminDaRede } from '@/lib/equipe/admin-da-rede'
import { fimDaOcupacao, bateNaOcupacao } from '@/lib/appointments/ocupacao'
import { foraDoHorarioDeQuemAtende, normalizarHorario } from '@/lib/agenda/horario'
import { fusoValido } from '@/lib/unidades/fuso'

/**
 * O REPASSE ao desativar um membro (H6, decisão do Heitor, 5ª simulação,
 * 2026-11-01): "os agendamentos e oportunidades de quem é desativado, no
 * momento da desativação, [dar] a opção de repassar para outra pessoa, caso a
 * caso ou todos de uma vez". Na simulação (A8) a Renata saiu com o Seu Valdir
 * agendado com ela e o Vítor com 12 oportunidades — nada avisou.
 *
 * - O que fica: os agendamentos FUTUROS em aberto (agendado ou confirmado) e
 *   as oportunidades ABERTAS (etapa de desfecho `OPEN`, ou sem etapa).
 * - O agendamento só vai para quem ATENDE na unidade dele
 *   (`provides_services`, ativo, da unidade ou da rede — a regra de
 *   `filtroDeQuemAtendeNaUnidade`) e está livre no horário (`horarioOcupado`,
 *   a conta do núcleo da agenda). Não há cadastro de "quem faz qual
 *   procedimento": quem atende na unidade faz todos (a regra do "Sem
 *   preferência"). O que conflita é avisado e fica para o caso a caso.
 * - A oportunidade vai para quem tem o CRM (Ver ou Gerenciar, ou a Admin da
 *   rede), pelo núcleo `trocarResponsavelCore` — que grava o "de → para".
 * - Repassar pede o que a tela pede para o mesmo gesto: a agenda em Gerenciar
 *   e `podeTrocarResponsavel`.
 *   Sem isso, a janela mostra quanto fica e não oferece o repasse.
 *
 * O app CONFERE de novo cada item na hora de gravar (a lista da tela é só
 * sugestão), e cada repasse é uma gravação completa e independente — a mesma
 * da troca de profissional da agenda. O que falhar volta como aviso, e a
 * desativação não acontece até o repasse escolhido valer (a janela recarrega).
 */

type Admin = ReturnType<typeof createAdminClient>

const ABERTOS = ['SCHEDULED', 'CONFIRMED']

export interface PessoaDoRepasse { id: string; nome: string }

export interface AgendamentoParaRepassar {
  id: string
  /** ISO. */
  quando: string
  duracaoMin: number
  cliente: string
  procedimento: string
  unidade: string
  /** 18ª A29: o id da unidade — o "Marcar <unidade> no Atende de X" da janela. */
  unidadeId: string
  /** O fuso da unidade do agendamento: a hora sai no relógio dela (FU-02; D1 da 56ª). */
  fuso: string
  /**
   * Já passou sem ninguém fechar (agendado/confirmado nos últimos 30 dias — A10
   * da 8ª simulação: a Ana das 23:55 de ontem ficava com a Débora sem aviso).
   */
  vencido: boolean
  /**
   * Quem realiza o procedimento mas não atende NESTA unidade — e em quais
   * atende (A11 da 8ª: "ninguém livre" não dizia que havia quem atendesse em
   * outra, nem como incluí-la). Não recebe o repasse: a tela diz como marcar.
   * Só quem tem ESTA unidade entre as suas: o "Atende" só vale nas unidades da
   * pessoa (o Heitor, 2026-11-23), e marcar fora delas a Equipe recusa. E a
   * Admin da rede só para quem pode alterá-la (EQ-10; D1 da 46ª).
   */
  emOutraUnidade: { id: string; nome: string; unidades: string[] }[]
  /** Quem atende na unidade e está livre no horário. */
  livres: PessoaDoRepasse[]
  /** Quem atende na unidade, mas já tem atendimento no horário. */
  ocupadas: PessoaDoRepasse[]
  /** Quem atende na unidade, mas está com o horário bloqueado (R07: não recebe; R13/R14: não aparece na lista). */
  bloqueadas: PessoaDoRepasse[]
  /**
   * Quem atende na unidade, mas está FORA DO HORÁRIO dela ali nesse horário (ou a
   * unidade fechada) — não aparece na lista (R15, o Heitor, 26/11: "Não: quem
   * está fora do horário também some das listas (o encaixe só pelo campo de
   * horário)"). O servidor aceitaria (é encaixe); a lista não o oferece.
   */
  foraDoHorario?: PessoaDoRepasse[]
}

export interface OportunidadeParaRepassar { id: string; nome: string; etapa: string | null }

export interface PendenciasDoMembro {
  nome: string
  agendamentos: AgendamentoParaRepassar[]
  podeRepassarAgendamentos: boolean
  /** Quem atende em alguma das unidades dos agendamentos (o "todos para"). */
  quemAtende: PessoaDoRepasse[]
  oportunidades: OportunidadeParaRepassar[]
  podeRepassarOportunidades: boolean
  /** Quem tem o CRM e está ativo. */
  quemTemCrm: PessoaDoRepasse[]
}

export const EntradaDoRepasse = z.object({
  agendamentos:  z.array(z.object({ id: z.string().uuid(), para: z.string().uuid() })).max(2000).default([]),
  /** Os que se CANCELAM ao desativar (A10 da 8ª: só havia repassar ou deixar com ela). */
  cancelar:      z.array(z.string().uuid()).max(2000).default([]),
  /** `para` nulo = "Sem responsável" (volta ao bolo comum). */
  oportunidades: z.array(z.object({ id: z.string().uuid(), para: z.string().uuid().nullable() })).max(5000).default([]),
})
export type Repasse = z.infer<typeof EntradaDoRepasse>

export function podeRepassarAgendamentos(ctx: TenantContext): boolean {
  return can(ctx, 'agenda', 'MANAGE')
}

interface LinhaDoAgendamento {
  id: string; scheduled_at: string; duration_min: number | null; branch_id: string; procedure_id: string | null
  clients: { name: string } | null; procedures: { name: string } | null; branches: { name: string; tenant_id: string; fuso?: string | null } | null
}

/** Quanto para trás o "vencido sem fechar" entra na janela (A10 da 8ª) — a mesma janela do aviso dos abertos de antes. */
const DIAS_DOS_VENCIDOS = 30

/**
 * Os agendamentos em aberto do membro, nas unidades ao alcance de quem age: os
 * futuros e os que já passaram sem ninguém fechar (últimos 30 dias, A10 da 8ª).
 */
async function agendamentosDoMembro(admin: Admin, ctx: TenantContext, membroId: string): Promise<LinhaDoAgendamento[]> {
  const agora = new Date(Date.now() - DIAS_DOS_VENCIDOS * 86_400_000).toISOString()
  const linhas = await lerTodas((de, ate) => admin.from('appointments')
    .select('id, scheduled_at, duration_min, branch_id, procedure_id, clients(name), procedures(name), branches!inner(name, tenant_id, fuso)')
    .eq('branches.tenant_id', ctx.tenantId!)
    .eq('professional_id', membroId)
    .in('status', ABERTOS)
    .gte('scheduled_at', agora)
    .order('scheduled_at').order('id').range(de, ate), 'carregar os agendamentos do membro') as unknown as LinhaDoAgendamento[]
  return linhas.filter(a => alcancaUnidade(ctx, a.branch_id))
}

/** Quem atende (ativo, `provides_services`) na rede, menos o membro que sai. */
async function quemAtendeNaRede(admin: Admin, tenantId: string, membroId: string) {
  return ((await ler(admin.from('users').select('id, name, branch_id, outras_unidades, atende_em, horario')
    .eq('tenant_id', tenantId).eq('is_active', true).eq('provides_services', true).neq('id', membroId)
    .order('name'), 'carregar quem atende')) ?? []) as { id: string; name: string; branch_id: string | null; outras_unidades: string[] | null; atende_em: string[] | null; horario?: unknown }[]
}

/** Quem tem o CRM (Ver ou Gerenciar, ou o cargo de sistema Admin da rede), ativo, menos o membro. */
async function quemTemCrm(admin: Admin, tenantId: string, membroId: string): Promise<PessoaDoRepasse[]> {
  const [cargosComCrm, admins, membros] = await Promise.all([
    ler(admin.from('role_permissions').select('role_id')
      .eq('tenant_id', tenantId).eq('module', 'crm').in('level', ['VIEW', 'MANAGE']), 'carregar os cargos com o CRM'),
    ler(admin.from('tenant_roles').select('id')
      .eq('tenant_id', tenantId).eq('key', 'NETWORK_ADMIN').eq('is_system', true), 'carregar o cargo de Admin da rede'),
    ler(admin.from('users').select('id, name, role_id')
      .eq('tenant_id', tenantId).eq('is_active', true).neq('id', membroId).order('name'), 'carregar a equipe'),
  ])
  const cargos = new Set([
    ...((cargosComCrm ?? []) as { role_id: string }[]).map(c => c.role_id),
    ...((admins ?? []) as { id: string }[]).map(c => c.id),
  ])
  return ((membros ?? []) as { id: string; name: string; role_id: string | null }[])
    .filter(m => m.role_id && cargos.has(m.role_id))
    .map(m => ({ id: m.id, nome: m.name }))
}

/** A mesma regra de `filtroDeQuemAtendeNaUnidade` (a unidade marcada no "Atende"), sobre a lista já lida. */
const atendeNaUnidade = (p: { atende_em: string[] | null }, unidade: string) => (p.atende_em ?? []).includes(unidade)

/**
 * O que fica com o membro, e para quem pode ir. Não grava nada.
 *
 * Com `unidades`, só os agendamentos NELAS e nenhuma oportunidade: é o que
 * desmarcar a unidade no "Atende" deixa para trás (D3 da 9ª simulação).
 */
export async function pendenciasDoMembro(
  admin: Admin, ctx: TenantContext, membro: { id: string; nome: string }, opcoes: { unidades?: string[] } = {},
): Promise<PendenciasDoMembro> {
  const soNelas = opcoes.unidades ? new Set(opcoes.unidades) : null
  const [todos, equipe, oportunidades, crm, unidades, admins, souAdmin] = await Promise.all([
    agendamentosDoMembro(admin, ctx, membro.id),
    quemAtendeNaRede(admin, ctx.tenantId!, membro.id),
    soNelas ? Promise.resolve([]) : oportunidadesAbertas(admin, ctx.tenantId!, membro.id),
    soNelas ? Promise.resolve([]) : quemTemCrm(admin, ctx.tenantId!, membro.id),
    ler(admin.from('branches').select('id, name, horario, fuso').eq('tenant_id', ctx.tenantId!).eq('is_active', true), 'carregar as unidades da rede'),
    // D1 da 46ª: a Admin da rede só entra no "Marcar … no Atende" de quem pode alterá-la (EQ-10).
    adminsDaRede(admin, ctx.tenantId!),
    souAdminDaRede(admin, ctx),
  ])
  const quemAge = { id: ctx.internalUserId ?? null, souAdmin }
  const ags = soNelas ? todos.filter(a => soNelas.has(a.branch_id)) : todos
  const nomeDaUnidade = new Map(((unidades ?? []) as { id: string; name: string }[]).map(u => [u.id, u.name]))
  // O horário de cada unidade, para o fora do horário (R15). A unidade que não veio (desativada) não tira ninguém.
  const horarioDaUnidade = new Map(((unidades ?? []) as { id: string; horario?: unknown; fuso?: string | null }[])
    .map(u => [u.id, { horario: normalizarHorario(u.horario), fuso: fusoValido(u.fuso) }]))
  const agoraMs = Date.now()
  // Quem realiza cada procedimento (por-01): o repasse oferece só elas.
  const realizam = await quemRealizaOsProcedimentos(admin, ags.map(a => a.procedure_id).filter((x): x is string => !!x))

  // Os horários de quem pode receber, de uma vez (não um por par).
  const ocupados = new Map<string, { ini: number; fim: number }[]>()
  const bloqueados = new Map<string, { ini: number; fim: number }[]>()
  if (ags.length && equipe.length) {
    // Com qualquer duração (25/11): o de mais de 12 h que começou antes também ocupa.
    const desde = podemOcuparDesde(new Date(ags[0]!.scheduled_at).getTime())
    const ultimo = ags[ags.length - 1]!
    const fim = new Date(new Date(ultimo.scheduled_at).getTime() + (ultimo.duration_min || 60) * 60_000).toISOString()
    const agenda = await lerTodas((de, ate) => admin.from('appointments')
      .select('id, professional_id, scheduled_at, duration_min, status, completed_at, branches!inner(tenant_id)')
      .eq('branches.tenant_id', ctx.tenantId!)
      .in('professional_id', equipe.map(p => p.id))
      .not('status', 'in', '("CANCELLED","NO_SHOW")')
      .or(desde).lt('scheduled_at', fim)
      .order('scheduled_at').order('id').range(de, ate), 'carregar a agenda de quem pode receber') as unknown as
      { professional_id: string; scheduled_at: string; duration_min: number | null; status: string | null; completed_at: string | null }[]
    for (const a of agenda) {
      const ini = new Date(a.scheduled_at).getTime()
      const lista = ocupados.get(a.professional_id) ?? []
      // O concluído ocupa só até a conclusão (A31 da 5ª): a mesma régua da agenda.
      lista.push({ ini, fim: fimDaOcupacao(a) })
      ocupados.set(a.professional_id, lista)
    }
    // Os bloqueios de quem pode receber, na mesma janela (R07, o Heitor, 26/11: "se ta bloqueado não dá pra
    // marcar"; R13/R14: "Só mostra os horarios, salas e pessoas que estão livres"). Era só o servidor recusar
    // ao repassar, com a pessoa bloqueada na lista como livre.
    const bloqueios = await lerTodas((de, ate) => admin.from('agenda_bloqueios')
      .select('id, professional_id, inicio, fim')
      .eq('tenant_id', ctx.tenantId!)
      .in('professional_id', equipe.map(p => p.id))
      .lt('inicio', fim).gt('fim', new Date(ags[0]!.scheduled_at).toISOString())
      .order('inicio').order('id').range(de, ate), 'carregar os bloqueios de quem pode receber') as unknown as
      { professional_id: string; inicio: string; fim: string }[]
    for (const b of bloqueios) {
      const lista = bloqueados.get(b.professional_id) ?? []
      lista.push({ ini: new Date(b.inicio).getTime(), fim: new Date(b.fim).getTime() })
      bloqueados.set(b.professional_id, lista)
    }
  }

  const unidadesDosAgendamentos = new Set(ags.map(a => a.branch_id))
  return {
    nome: membro.nome,
    agendamentos: ags.map(a => {
      const ini = new Date(a.scheduled_at).getTime()
      const fim = ini + (a.duration_min || 60) * 60_000
      const realizaEste = (p: { id: string }) => realiza(realizam.get(a.procedure_id ?? ''), p.id)
      const daUnidade = equipe.filter(p => atendeNaUnidade(p, a.branch_id) && realizaEste(p))
      const bate = (p: { id: string }) => (ocupados.get(p.id) ?? []).some(o => bateNaOcupacao(ini, fim, o.ini, o.fim))
      const bloqueada = (p: { id: string }) => (bloqueados.get(p.id) ?? []).some(o => o.ini < fim && o.fim > ini)
      // R15: a mesma conta do aviso do encaixe — o horário dela NESTA unidade (sem o próprio, o da unidade).
      const daAgenda = horarioDaUnidade.get(a.branch_id)
      const fora = (p: { horario?: unknown }) => !!daAgenda
        && foraDoHorarioDeQuemAtende(daAgenda.horario, normalizarHorario(p.horario), a.scheduled_at, a.duration_min || 60, daAgenda.fuso)
      return {
        id: a.id, quando: a.scheduled_at, duracaoMin: a.duration_min || 60,
        cliente: a.clients?.name ?? 'Cliente', procedimento: a.procedures?.name ?? 'Atendimento', unidade: a.branches?.name ?? '', unidadeId: a.branch_id,
        fuso: fusoValido(a.branches?.fuso),
        vencido: fim <= agoraMs,
        emOutraUnidade: equipe.filter(p => !atendeNaUnidade(p, a.branch_id) && realizaEste(p) && (p.atende_em ?? []).length && membroAlcancaAUnidade(p, a.branch_id)
            && mexeNoAtendeDe(p, quemAge, admins))
          .map(p => ({ id: p.id, nome: p.name, unidades: (p.atende_em ?? []).map(u => nomeDaUnidade.get(u)).filter((x): x is string => !!x) }))
          .filter(p => p.unidades.length),
        livres:   daUnidade.filter(p => !bate(p) && !bloqueada(p) && !fora(p)).map(p => ({ id: p.id, nome: p.name })),
        ocupadas: daUnidade.filter(bate).map(p => ({ id: p.id, nome: p.name })),
        bloqueadas: daUnidade.filter(p => !bate(p) && bloqueada(p)).map(p => ({ id: p.id, nome: p.name })),
        foraDoHorario: daUnidade.filter(p => !bate(p) && !bloqueada(p) && fora(p)).map(p => ({ id: p.id, nome: p.name })),
      }
    }),
    podeRepassarAgendamentos: podeRepassarAgendamentos(ctx),
    quemAtende: equipe.filter(p => [...unidadesDosAgendamentos].some(u => atendeNaUnidade(p, u))).map(p => ({ id: p.id, nome: p.name })),
    oportunidades,
    podeRepassarOportunidades: podeTrocarResponsavel(ctx),
    quemTemCrm: crm,
  }
}

/** As oportunidades ABERTAS do membro (desfecho `OPEN` ou sem etapa). Lidas todas, em páginas. */
async function oportunidadesAbertas(admin: Admin, tenantId: string, membroId: string): Promise<OportunidadeParaRepassar[]> {
  const linhas = await lerTodas((de, ate) => admin.from('leads')
    .select('id, name, crm_stages(name, outcome)')
    .eq('tenant_id', tenantId).eq('owner_id', membroId)
    .order('created_at', { ascending: false }).order('id').range(de, ate), 'carregar as oportunidades do membro') as unknown as
    { id: string; name: string; crm_stages: { name: string; outcome: string | null } | null }[]
  return linhas
    .filter(l => !l.crm_stages || !l.crm_stages.outcome || l.crm_stages.outcome === 'OPEN')
    .map(l => ({ id: l.id, nome: l.name, etapa: l.crm_stages?.name ?? null }))
}

/**
 * Aplica o repasse escolhido, conferindo cada item de novo. Devolve as
 * falhas (texto para a tela); vazio = tudo repassado.
 */
export async function aplicarRepasse(
  admin: Admin, ctx: TenantContext, membro: { id: string; nome: string }, repasse: Repasse,
  /**
   * Por que sai dela: desativada (H6, o padrão) ou porque deixou de atender
   * nas unidades (o "Atende", D3 da 9ª) — o histórico e o motivo do cancelamento dizem.
   */
  porque: { deixouDeAtenderEm: string } | null = null,
): Promise<string[]> {
  const textoDoRepasse = (para: string) => porque
    ? `Repassado de ${membro.nome} para ${para}: ${membro.nome} deixou de atender em ${porque.deixouDeAtenderEm}`
    : `Repassado de ${membro.nome} para ${para} ao desativar ${membro.nome}`
  const motivoDoCancelamento = porque
    ? `${membro.nome} deixou de atender em ${porque.deixouDeAtenderEm}`
    : `Profissional desativada (${membro.nome})`
  const falhas: string[] = []
  if ((repasse.agendamentos.length || repasse.cancelar.length) && !podeRepassarAgendamentos(ctx)) {
    return ['Seu cargo não repassa agendamentos (pede a Agenda em Gerenciar, de todos).']
  }
  if (repasse.oportunidades.length && !podeTrocarResponsavel(ctx)) {
    return ['Seu cargo não troca o responsável das oportunidades (pede o CRM em Gerenciar, de todos).']
  }

  if (repasse.agendamentos.length) {
    const [ags, equipe] = await Promise.all([
      agendamentosDoMembro(admin, ctx, membro.id),
      quemAtendeNaRede(admin, ctx.tenantId!, membro.id),
    ])
    const porId = new Map(ags.map(a => [a.id, a]))
    const porPessoa = new Map(equipe.map(p => [p.id, p]))
    const realizam = await quemRealizaOsProcedimentos(admin, ags.map(a => a.procedure_id).filter((x): x is string => !!x))
    for (const item of repasse.agendamentos) {
      const ag = porId.get(item.id)
      if (!ag) { falhas.push('Um dos agendamentos já não é desta pessoa (ou já passou).'); continue }
      // A2 da 66ª (FU-04): a hora no relógio da unidade dele e, fora de Brasília, o nome dele.
      const quando = quandoNoAviso(ag.scheduled_at, await fusoDaUnidade(ctx.tenantId, ag.branch_id))
      const para = porPessoa.get(item.para)
      if (!para || !atendeNaUnidade(para, ag.branch_id)) {
        falhas.push(`O agendamento de ${quando} não foi repassado: a pessoa escolhida não atende nesta unidade.`)
        continue
      }
      // Só quem REALIZA o procedimento (por-01; sem ninguém marcado, todas).
      if (!realiza(realizam.get(ag.procedure_id ?? ''), para.id)) {
        falhas.push(`O agendamento de ${quando} não foi repassado: ${para.name} não realiza este procedimento.`)
        continue
      }
      // As peças pelo núcleo da agenda (a pessoa da rede e ativa, a unidade ao alcance).
      const recusa = await conferirPecasDoAgendamento(admin, ctx, { branchId: ag.branch_id, professionalId: para.id })
      if (recusa) { falhas.push(`O agendamento de ${quando} não foi repassado: ${recusa}`); continue }
      if (await horarioOcupado(admin, {
        tenantId: ctx.tenantId!, professionalId: para.id, inicio: new Date(ag.scheduled_at),
        duracaoMin: ag.duration_min || 60, excluir: ag.id,
      })) {
        falhas.push(`O agendamento de ${quando} não foi repassado: ${para.name} já tem atendimento nesse horário.`)
        continue
      }
      // Nem para quem está com o horário bloqueado (R07, o Heitor, 26/11: "se ta bloqueado não dá pra marcar").
      const bloqueado = await recusaDoBloqueioNoHorario(admin, {
        professionalId: para.id, inicio: new Date(ag.scheduled_at), duracaoMin: ag.duration_min || 60, branchId: ag.branch_id,
      })
      if (bloqueado) { falhas.push(`O agendamento de ${quando} não foi repassado: ${bloqueado}`); continue }
      // A mesma gravação da troca de profissional da agenda, conferindo que
      // ainda é do membro (outra pessoa pode ter mexido no meio).
      const trocados = await gravar(admin.from('appointments')
        .update({ professional_id: para.id })
        .eq('id', ag.id).eq('professional_id', membro.id).in('status', ABERTOS).select('id'),
      'repassar o agendamento') as { id: string }[] | null
      if (!trocados?.length) { falhas.push(`O agendamento de ${quando} mudou enquanto isso: confira na agenda.`); continue }
      await logHistory(admin, ag.id, ctx.internalUserId, ctx.userName || 'Equipe', 'REASSIGNED',
        textoDoRepasse(para.name),
        { de: membro.id, new_professional_id: para.id, new_professional_name: para.name, motivo: porque ? 'atende' : 'desativacao' })
      // Quem repassou para si não recebe o aviso do que fez (NE-04).
      if (para.id !== ctx.internalUserId) after(async () => {
        const c = await loadApptCtx(admin, ag.id)
        if (!c) return
        await notifyUser(admin, para.id, {
          type: 'appointment_new', title: 'Novo agendamento',
          body: `${c.clientName} — ${c.procedureName} em ${quandoNoAviso(c.scheduledAt, c.fuso)}.`, data: { appointment_id: ag.id },
        })
      })
    }
  }

  // Cancelar ao desativar (A10 da 8ª simulação): o núcleo da agenda
  // (cancelarCore — status, motivo, histórico e evento), só nos que ainda são dela.
  // E o aviso à cliente, com o motivo (D2 da 53ª; AG-37: "O motivo vai no aviso à cliente"),
  // como o Cancelar da agenda e o do Copilot. O repasse para outra pessoa não avisa a cliente (AG-39).
  if (repasse.cancelar.length) {
    const dela = new Set((await agendamentosDoMembro(admin, ctx, membro.id)).map(a => a.id))
    for (const id of repasse.cancelar) {
      if (!dela.has(id)) { falhas.push('Um dos agendamentos já não é desta pessoa (ou já foi fechado).'); continue }
      const r = await cancelarCore(admin, ctx, { appointmentId: id, motivo: motivoDoCancelamento })
      if ('error' in r) { falhas.push(`Um agendamento não foi cancelado: ${r.error}`); continue }
      notifyCancelledAppointment(id, motivoDoCancelamento, ctx.internalUserId)
    }
  }

  if (repasse.oportunidades.length) {
    const [abertas, crm] = await Promise.all([
      oportunidadesAbertas(admin, ctx.tenantId!, membro.id),
      quemTemCrm(admin, ctx.tenantId!, membro.id),
    ])
    const minhas = new Set(abertas.map(o => o.id))
    const comCrm = new Map(crm.map(p => [p.id, p]))
    for (const item of repasse.oportunidades) {
      if (!minhas.has(item.id)) { falhas.push('Uma das oportunidades já não é desta pessoa (ou já fechou).'); continue }
      if (item.para && !comCrm.has(item.para)) {
        falhas.push('Uma oportunidade não foi repassada: a pessoa escolhida não tem o CRM.')
        continue
      }
      const r = await trocarResponsavelCore(admin, ctx.tenantId!, item.id, item.para,
        { actorUserId: ctx.internalUserId, actorName: ctx.userName || null })
      if (!r.trocado && r.motivo) falhas.push(`Uma oportunidade não foi repassada: ${r.motivo}`)
    }
  }
  return falhas
}


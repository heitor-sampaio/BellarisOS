'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { alcancaOAgendamento, alcancaUnidade, assertPermission, assertRecurso, getTenantContext } from '@/lib/auth'
import { ehUuid } from '@/lib/id-da-rota'
import { registrarAcessoAoProntuario } from '@/lib/prontuario/acessos'
import { corrigirRegistro } from '@/lib/prontuario/corrigir'
import { logHistory } from '@/lib/appointments/avisos'
import { veAsDoresNoPlano, editaAsDoresNoPlano, RECUSA_DAS_DORES_NO_PLANO } from '@/lib/plano-de-tratamento/dores-do-plano'

/**
 * As dores/queixas na tela do plano (R114-4 + R124, o Heitor, 18/12: "Também
 * edita, para quem tem Atendimento e Prontuário em Gerenciar, gravando como
 * correção no histórico do registro"). Elas moram no registro da avaliação de
 * onde o plano veio (`medical_record_entries.queixas`): na avaliação aberta, a
 * gravação é a do atendimento; na concluída, a correção do registro
 * (`prontuario_corrigir_registro`), com a versão de antes guardada.
 */
export interface DoresDoPlanoNaTela {
  /** O atendimento de onde o plano veio: na tela dele, o campo já está lá. */
  atendimentoId: string
  queixas: string
  podeEditar: boolean
}

type Admin = ReturnType<typeof createAdminClient>
type Ctx = Awaited<ReturnType<typeof getTenantContext>>

const SEM_REGISTRO = 'Este atendimento foi cancelado ou a cliente não compareceu: não há registro para escrever as dores.'
const textoDasDores = z.string().max(5000, 'As dores passam do tamanho de um registro (5.000 caracteres).')

/** O plano da rede e da unidade ao alcance de quem chama, com a avaliação dele; senão, null. */
async function planoAoAlcance(admin: Admin, ctx: Ctx, planId: string) {
  if (!ehUuid(planId)) return null
  const plano = await ler(admin.from('treatment_plans')
    .select('id, branch_id, client_id, evaluation_appointment_id, branches!inner(tenant_id, slug)')
    .eq('id', planId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o plano') as unknown as {
      id: string; branch_id: string; client_id: string | null; evaluation_appointment_id: string | null; branches: { slug: string }
    } | null
  if (!plano || !alcancaUnidade(ctx, plano.branch_id)) return null
  return { ...plano, slug: plano.branches.slug }
}

/** A avaliação do plano, da mesma rede e ao alcance; senão, null. */
async function avaliacaoDoPlano(admin: Admin, ctx: Ctx, appointmentId: string) {
  const a = await ler(admin.from('appointments')
    .select('id, status, client_id, professional_id, branch_id, branches!inner(tenant_id)')
    .eq('id', appointmentId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o atendimento do plano') as unknown as {
      id: string; status: string; client_id: string; professional_id: string | null; branch_id: string
    } | null
  if (!a || !alcancaOAgendamento(ctx, a.branch_id, a.professional_id)) return null
  return a
}

const semRegistro = (status: string) => status === 'CANCELLED' || status === 'NO_SHOW'

/** As dores do registro da avaliação do plano; nulo para quem não vê o clínico e para o plano sem avaliação. */
export async function getDoresDoPlano(planId: string): Promise<{ data?: DoresDoPlanoNaTela | null; error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'atendimento', 'VIEW')
    if (!veAsDoresNoPlano(ctx)) return { data: null }
    const admin = createAdminClient()
    // O plano de outra unidade (que a rede vê, H5) não mostra o registro: fora do alcance.
    const plano = await planoAoAlcance(admin, ctx, planId)
    if (!plano?.evaluation_appointment_id) return { data: null }
    const avaliacao = await avaliacaoDoPlano(admin, ctx, plano.evaluation_appointment_id)
    if (!avaliacao) return { data: null }
    const entrada = await ler(admin.from('medical_record_entries').select('queixas')
      .eq('appointment_id', avaliacao.id).maybeSingle(), 'ler as dores do atendimento') as { queixas: string | null } | null
    const queixas = entrada?.queixas ?? ''
    // O dado clínico vai à tela: fica registrado quem viu (CLAUDE.md §14).
    if (queixas.trim()) await registrarAcessoAoProntuario(ctx, avaliacao.client_id, 'plano', plano.id)
    return { data: { atendimentoId: avaliacao.id, queixas, podeEditar: editaAsDoresNoPlano(ctx, plano.branch_id) && !semRegistro(avaliacao.status) } }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** Grava as dores no registro da avaliação do plano: a correção, se o atendimento já foi concluído. */
export async function salvarDoresDoPlano(planId: string, texto: string): Promise<{ error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertRecurso(ctx, 'planos_de_tratamento')
    const admin = createAdminClient()
    const plano = await planoAoAlcance(admin, ctx, planId)
    if (!plano) return { error: 'Plano não encontrado.' }
    if (!editaAsDoresNoPlano(ctx, plano.branch_id)) return { error: RECUSA_DAS_DORES_NO_PLANO }
    const lido = textoDasDores.safeParse(texto)
    if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Texto inválido.' }
    const queixas = lido.data.trim() || null
    if (!plano.evaluation_appointment_id) return { error: 'Este plano não saiu de um atendimento.' }
    const avaliacao = await avaliacaoDoPlano(admin, ctx, plano.evaluation_appointment_id)
    if (!avaliacao) return { error: 'Atendimento não encontrado.' }
    if (semRegistro(avaliacao.status)) return { error: SEM_REGISTRO }

    if (avaliacao.status === 'COMPLETED') {
      // O registro concluído não se reescreve sem rastro (PR2b): a versão de antes fica.
      const { versao } = await corrigirRegistro(admin, ctx, avaliacao.id, { queixas })
      if (versao) {
        await logHistory(admin, avaliacao.id, ctx.internalUserId, ctx.userName || 'Alguém da equipe', 'EDITED',
          'Dores do atendimento corrigidas pela tela do plano (a versão de antes ficou guardada)')
      }
    } else {
      // A avaliação aberta: grava no registro dela, como o atendimento grava.
      const entrada = await ler(admin.from('medical_record_entries').select('id')
        .eq('appointment_id', avaliacao.id).maybeSingle(), 'ler o registro do atendimento') as { id: string } | null
      if (entrada) {
        await gravar(admin.from('medical_record_entries').update({ queixas }).eq('id', entrada.id), 'gravar as dores do atendimento')
      } else {
        let prontuario = await ler(admin.from('medical_records').select('id')
          .eq('client_id', avaliacao.client_id).maybeSingle(), 'buscar o prontuário do cliente') as { id: string } | null
        if (!prontuario) {
          prontuario = await ler(admin.from('medical_records').insert({ client_id: avaliacao.client_id })
            .select('id').single(), 'abrir o prontuário do cliente') as { id: string } | null
        }
        await gravar(admin.from('medical_record_entries').insert({
          medical_record_id: prontuario!.id, appointment_id: avaliacao.id,
          professional_id: avaliacao.professional_id, queixas,
        }), 'gravar as dores do atendimento')
      }
    }

    for (const base of [`/${plano.slug}`, '/admin']) {
      revalidatePath(`${base}/planejamentos/${planId}`)
      revalidatePath(`${base}/agenda/${avaliacao.id}`)
      if (plano.client_id) revalidatePath(`${base}/clients/${plano.client_id}`)
    }
    return {}
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

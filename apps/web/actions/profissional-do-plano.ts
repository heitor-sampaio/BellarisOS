'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { alcancaUnidade, assertPermission, assertRecurso, getTenantContext } from '@/lib/auth'
import { ehUuid } from '@/lib/id-da-rota'
import { getCachedBranchProfessionals } from '@/lib/cached-queries'
import { recusaDoMembroDaVenda } from '@/lib/vendas/equipe-da-venda'
import { garantirRenderizado } from '@/lib/documentos/renderizar'
import { montaPlano, RECUSA_QUEM_MONTA } from '@/lib/plano-de-tratamento/quem-monta'
import { opcoesDeProfissional, recusaDeTrocarAProfissional, type OpcaoDeProfissional } from '@/lib/plano-de-tratamento/profissional'

/**
 * A profissional responsável pelo plano (R109, o Heitor, 16/12): a tela do plano
 * a mostra e a troca, entre quem atende na unidade, até o contrato ser assinado.
 */
export interface ProfissionalDoPlanoNaTela {
  atual: OpcaoDeProfissional | null
  /** Vazia quando não se troca (só se vê). */
  opcoes: OpcaoDeProfissional[]
  podeTrocar: boolean
}

type Admin = ReturnType<typeof createAdminClient>

/** O plano da rede e da unidade ao alcance de quem chama, com o contrato dele; senão, null. */
async function planoAoAlcance(admin: Admin, ctx: Awaited<ReturnType<typeof getTenantContext>>, planId: string) {
  if (!ehUuid(planId)) return null
  const plano = await ler(admin.from('treatment_plans')
    .select('id, status, branch_id, client_id, professional_id, evaluation_appointment_id, branches!inner(tenant_id, slug)')
    .eq('id', planId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o plano') as unknown as {
      id: string; status: string; branch_id: string; client_id: string | null; professional_id: string | null
      evaluation_appointment_id: string | null; branches: { slug: string }
    } | null
  if (!plano || !alcancaUnidade(ctx, plano.branch_id)) return null
  const contrato = await ler(admin.from('issued_documents').select('id')
    .eq('tenant_id', ctx.tenantId!).eq('treatment_plan_id', planId).eq('kind', 'CONTRATO_PLANO').eq('status', 'ASSINADO')
    .limit(1), 'conferir o contrato do plano')
  return { ...plano, slug: plano.branches.slug, contratoAssinado: (contrato ?? []).length > 0 }
}

export async function getProfissionalDoPlano(planId: string): Promise<{ data?: ProfissionalDoPlanoNaTela; error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'atendimento', 'VIEW')
    const admin = createAdminClient()
    const plano = await planoAoAlcance(admin, ctx, planId)
    if (!plano) return { error: 'Plano não encontrado.' }
    const pessoa = plano.professional_id
      ? await ler(admin.from('users').select('id, name').eq('id', plano.professional_id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a profissional do plano')
      : null
    const atual = pessoa ? { id: pessoa.id as string, name: (pessoa.name as string | null) ?? '—' } : null
    const podeTrocar = montaPlano(ctx, plano.branch_id) && !recusaDeTrocarAProfissional(plano)
    const atendem = podeTrocar ? await getCachedBranchProfessionals(plano.branch_id, ctx.tenantId!) as OpcaoDeProfissional[] : []
    return { data: { atual, opcoes: podeTrocar ? opcoesDeProfissional(atendem, atual) : [], podeTrocar } }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

export async function trocarProfissionalDoPlano(planId: string, profissionalId: string): Promise<{ error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertRecurso(ctx, 'planos_de_tratamento')
    assertPermission(ctx, 'atendimento', 'VIEW')
    const admin = createAdminClient()
    const plano = await planoAoAlcance(admin, ctx, planId)
    if (!plano) return { error: 'Plano não encontrado.' }
    if (!montaPlano(ctx, plano.branch_id)) return { error: RECUSA_QUEM_MONTA }
    const fechada = recusaDeTrocarAProfissional(plano)
    if (fechada) return { error: fechada }
    if (profissionalId === plano.professional_id) return {}
    const recusa = await recusaDoMembroDaVenda(ctx.tenantId!, profissionalId, plano.branch_id, { atende: true, papel: 'Profissional responsável' })
    if (recusa) return { error: recusa }

    await gravar(admin.from('treatment_plans')
      .update({ professional_id: profissionalId, updated_at: new Date().toISOString() }).eq('id', planId), 'trocar a profissional do plano')

    // Os documentos abertos do plano que já existem passam a dizer o nome dela (DV-04); os assinados ficam.
    const abertos = await ler(admin.from('issued_documents').select('id')
      .eq('tenant_id', ctx.tenantId!).eq('treatment_plan_id', planId).is('appointment_id', null)
      .in('status', ['A_GERAR', 'INCOMPLETO', 'PENDENTE']), 'listar os documentos abertos do plano')
    for (const d of abertos ?? []) {
      // A troca já valeu: o que não montar agora monta na próxima tela que o abrir.
      await garantirRenderizado(ctx.tenantId!, d.id as string, { forcar: true })
        .catch(e => console.error('[plano] documento com a profissional nova:', e))
    }

    for (const base of [`/${plano.slug}`, '/admin']) {
      revalidatePath(`${base}/planejamentos/${planId}`)
      if (plano.client_id) revalidatePath(`${base}/clients/${plano.client_id}`)
      if (plano.evaluation_appointment_id) revalidatePath(`${base}/agenda/${plano.evaluation_appointment_id}`)
    }
    return {}
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

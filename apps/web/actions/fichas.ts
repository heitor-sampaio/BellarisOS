'use server'

/**
 * Fichas do procedimento — o construtor é UM só.
 *
 * Este arquivo era `attendance-forms.ts`, e existia um gêmeo
 * `anamnesis-forms.ts` com o mesmo código e outro nome. Quem montava uma ficha
 * tinha de decidir antes se ela era "de anamnese" ou "de atendimento", e a
 * escolha não mudava nada — nem os campos, nem quando a ficha aparece.
 * Decisão do Heitor em 2026-09-25.
 */

import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { createAdminClient } from '@/lib/supabase/admin'
import { mensagemDoErro } from '@/lib/db'
import { normalizeFormSchema, validateFormSchema } from '@/lib/anamnesis'

type Result = { error?: string; id?: string; ok?: true }

function revalidate() {
  revalidatePath('/admin/settings')
  revalidatePath('/admin/procedures')
  revalidatePath('/[slug]/settings', 'page')
}

export async function criarFicha(input: { name: string; schema: unknown }): Promise<Result> {
  try {
    const ctx = await getTenantContext()
    // A ficha é da clínica toda (H7): quem tem unidade fixa não muda.
    // D8 da 67ª: a recusa antes da trava (quem lê a aba recebe a frase, não "sem acesso").
    const daRede = recusaDaConfigDaRede(ctx)
    if (daRede) return { error: daRede }
    assertPermission(ctx, 'forms', 'MANAGE')
    // Personalizar fichas é do PLANO da rede; as que existem seguem no atendimento.
    assertRecurso(ctx, 'fichas')

    const name = (input.name ?? '').trim()
    if (!name) return { error: 'Informe um nome para a ficha.' }

    const schema = normalizeFormSchema(input.schema)
    const invalid = validateFormSchema(schema)
    if (invalid) return { error: invalid }

    const admin = createAdminClient()
    const { data, error } = await admin
      .from('forms')
      .insert({ tenant_id: ctx.tenantId!, name, schema })
      .select('id')
      .single()

    if (error || !data) return { error: `Erro ao criar ficha: ${error?.message}` }
    revalidate()
    return { id: data.id as string }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function atualizarFicha(input: {
  id: string; name: string; schema: unknown; isActive?: boolean
}): Promise<Result> {
  try {
    const ctx = await getTenantContext()
    // A ficha é da clínica toda (H7): quem tem unidade fixa não muda.
    // D8 da 67ª: a recusa antes da trava (quem lê a aba recebe a frase, não "sem acesso").
    const daRede = recusaDaConfigDaRede(ctx)
    if (daRede) return { error: daRede }
    assertPermission(ctx, 'forms', 'MANAGE')
    // Personalizar fichas é do PLANO da rede; as que existem seguem no atendimento.
    assertRecurso(ctx, 'fichas')

    const name = (input.name ?? '').trim()
    if (!name) return { error: 'Informe um nome para a ficha.' }

    const schema = normalizeFormSchema(input.schema)
    const invalid = validateFormSchema(schema)
    if (invalid) return { error: invalid }

    const admin = createAdminClient()
    const patch: Record<string, unknown> = { name, schema, updated_at: new Date().toISOString() }
    if (typeof input.isActive === 'boolean') patch.is_active = input.isActive

    const { error } = await admin
      .from('forms')
      .update(patch)
      .eq('id', input.id)
      .eq('tenant_id', ctx.tenantId!)
      // Só as de PROCEDIMENTO: a de pré-atendimento (forms.tipo) tem as ações dela.
      .eq('tipo', 'PROCEDIMENTO')

    if (error) return { error: `Erro ao salvar ficha: ${error.message}` }
    revalidate()
    return { ok: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function definirFichaAtiva(id: string, isActive: boolean): Promise<Result> {
  try {
    const ctx = await getTenantContext()
    // A ficha é da clínica toda (H7): quem tem unidade fixa não muda.
    // D8 da 67ª: a recusa antes da trava (quem lê a aba recebe a frase, não "sem acesso").
    const daRede = recusaDaConfigDaRede(ctx)
    if (daRede) return { error: daRede }
    assertPermission(ctx, 'forms', 'MANAGE')
    // Personalizar fichas é do PLANO da rede; as que existem seguem no atendimento.
    assertRecurso(ctx, 'fichas')
    const admin = createAdminClient()
    const { error } = await admin
      .from('forms')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('tenant_id', ctx.tenantId!)
      // Só as de PROCEDIMENTO: a de pré-atendimento (forms.tipo) tem as ações dela.
      .eq('tipo', 'PROCEDIMENTO')
    if (error) return { error: error.message }
    revalidate()
    return { ok: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function apagarFicha(id: string): Promise<Result> {
  try {
    const ctx = await getTenantContext()
    // A ficha é da clínica toda (H7): quem tem unidade fixa não muda.
    // D8 da 67ª: a recusa antes da trava (quem lê a aba recebe a frase, não "sem acesso").
    const daRede = recusaDaConfigDaRede(ctx)
    if (daRede) return { error: daRede }
    assertPermission(ctx, 'forms', 'MANAGE')
    // Personalizar fichas é do PLANO da rede; as que existem seguem no atendimento.
    assertRecurso(ctx, 'fichas')
    const admin = createAdminClient()
    // FK procedures.form_id é ON DELETE SET NULL — remoção é segura.
    const { error } = await admin
      .from('forms')
      .delete()
      .eq('id', id)
      .eq('tenant_id', ctx.tenantId!)
      // Só as de PROCEDIMENTO: a de pré-atendimento (forms.tipo) tem as ações dela.
      .eq('tipo', 'PROCEDIMENTO')
    if (error) return { error: error.message }
    revalidate()
    return { ok: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

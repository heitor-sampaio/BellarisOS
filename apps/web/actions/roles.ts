'use server'

import { getTenantContext, assertPermission } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, contar } from '@/lib/db'
import { revalidatePath, revalidateTag } from 'next/cache'
import { copiaDoCargo, chaveDoCargo, chaveDoCargoNovo, nomeJaUsado } from '@/lib/cargos/duplicar'
import { cargosAcimaDoMeu, recusaDoCargoAcima } from '@/lib/equipe/cargo-acima'
import { souAdminDaRede } from '@/lib/equipe/admin-da-rede'
import { lerMatrizDoCargo, emitirCargoPermissoesAlteradas } from '@/lib/events/cadastro'
import { lerCaixas } from '@/lib/inbox/visibilidade'

// Os cargos gravam pelo cliente de serviço, depois da trava (F63): a sessão
// só lê a matriz — pela chave pública, quem é da rede se dava Gerenciar.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function createRole(
  _prev: { error: string } | { success: boolean; role?: { id: string; key: string; label: string } } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  // O cargo é da clínica toda (H7): quem tem unidade fixa não muda.
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'roles', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'criar cargo')
  if (travado) return { error: travado }

  const label = (formData.get('label') as string)?.trim()
  if (!label || label.length < 2) return { error: 'Nome do cargo deve ter pelo menos 2 caracteres.' }

  const base = chaveDoCargo(label)
  if (!base) return { error: 'Nome inválido.' }
  if (base === 'NETWORK_ADMIN' || base === 'CLIENT') return { error: 'Esse nome é reservado.' }
  // D5 da 27ª (princípio 3): o id do cargo novo nasce na tela, que o põe no
  // endereço (`?cargo=`) ANTES do pedido — a tela que o servidor manda de volta
  // já abre nele, e o que se clica a seguir grava nele (os níveis do "Comercial"
  // iam para o "Financeiro", o primeiro editável). Fora do formato, o banco escolhe.
  const pedido = formData.get('id')
  const id = typeof pedido === 'string' && UUID.test(pedido) ? pedido : undefined

  const supabase = createAdminClient()

  // A mesma colisão do D1 da 32ª: o cargo renomeado guarda a chave do nome de
  // nascença. A chave nasce livre (_2, _3…); a recusa pelo nome, só com o RÓTULO tomado.
  const todos = await ler(supabase.from('tenant_roles').select('label, key').eq('tenant_id', ctx.tenantId!),
    'ler os cargos da rede') as { label: string; key: string }[] | null
  const chave = chaveDoCargoNovo(label, todos ?? [])
  if ('error' in chave) return { error: chave.error }
  const { key } = chave

  const { data, error } = await supabase
    .from('tenant_roles')
    .insert({ ...(id ? { id } : {}), tenant_id: ctx.tenantId!, key, label, is_system: false })
    .select('id, key, label')
    .single()

  if (error) {
    // O id repetido (o da tela) não é "o nome já existe".
    if (error.code === '23505' && !/pkey/.test(error.message ?? '')) return { error: 'Já existe um cargo com esse nome.' }
    return { error: 'Erro ao criar cargo. Tente novamente.' }
  }

  revalidatePath('/admin/settings')
  return { success: true, role: data }
}

export async function updateRole(
  _prev: { error: string } | { success: boolean } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  // O cargo é da clínica toda (H7): quem tem unidade fixa não muda.
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'roles', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'mudar as permissões de um cargo')
  if (travado) return { error: travado }

  const roleId = formData.get('roleId') as string
  const label  = (formData.get('label') as string)?.trim()
  if (!roleId || !label || label.length < 2) return { error: 'Nome inválido.' }

  const supabase = createAdminClient()

  // Não permite renomear cargo de sistema
  const role = await ler(supabase
    .from('tenant_roles')
    .select('is_system')
    .eq('id', roleId)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle(), 'buscar o cargo')
  if (!role) return { error: 'Cargo não encontrado.' }
  if (role.is_system) return { error: 'Cargos do sistema não podem ser renomeados.' }

  const cargosDaRede = await ler(supabase
    .from('tenant_roles')
    .select('id, label')
    .eq('tenant_id', ctx.tenantId!), 'ler os cargos da rede')
  if (nomeJaUsado(label, roleId, cargosDaRede ?? [])) return { error: 'Já existe um cargo com esse nome.' }

  // `.select().single()`: sem policy de UPDATE a gravação atingia zero linhas
  // sem erro, e a tela dizia "renomeado" com o nome antigo lá. Conferir a
  // linha devolvida é o que faz esse silêncio virar erro.
  const { error } = await supabase
    .from('tenant_roles')
    .update({ label })
    .eq('id', roleId)
    .eq('tenant_id', ctx.tenantId!)
    .select('id')
    .single()

  if (error) {
    if (error.code === '23505') return { error: 'Já existe um cargo com esse nome.' }
    return { error: 'Erro ao renomear cargo.' }
  }

  revalidatePath('/admin/settings')
  return { success: true }
}

export async function deleteRole(roleId: string): Promise<{ error: string } | { success: true }> {
  const ctx = await getTenantContext()
  // O cargo é da clínica toda (H7): quem tem unidade fixa não muda.
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'roles', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'excluir cargo')
  if (travado) return { error: travado }

  const supabase = createAdminClient()

  const role = await ler(supabase
    .from('tenant_roles')
    .select('is_system')
    .eq('id', roleId)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle(), 'buscar o cargo')

  if (!role) return { error: 'Cargo não encontrado.' }
  if (role.is_system) return { error: 'Cargos do sistema não podem ser excluídos.' }

  // Impede excluir cargo em uso (evita órfão em users.role_id). Contagem que
  // falha não pode virar "ninguém usa" — é ela que protege os membros.
  const emUso = await contar(supabase
    .from('users')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', ctx.tenantId!)
    .eq('role_id', roleId), 'contar os membros com o cargo')

  if (emUso > 0) {
    return { error: 'Há membros com esse cargo. Reatribua-os antes de excluir.' }
  }

  // Remove as permissões associadas e o cargo (role_permissions cascateia por FK)
  await gravar(supabase.from('role_permissions').delete().eq('tenant_id', ctx.tenantId!).eq('role_id', roleId), 'apagar as permissões do cargo')
  await gravar(supabase.from('tenant_roles').delete().eq('id', roleId).eq('tenant_id', ctx.tenantId!), 'apagar o cargo')

  revalidatePath('/admin/settings')
  return { success: true }
}

/**
 * "Duplicar" o cargo (A15 da 15ª simulação, 2026-11-17): "Cópia de X" com a
 * matriz, as abas de Relatórios e as caixas do inbox do original. É criar um
 * cargo: valem as travas do `createRole` (Cargos em Gerenciar, a rede toda —
 * H7 —, o suporte) e a do cargo acima (H7, F70): quem não é a Admin da rede não
 * copia um cargo com módulo que ela não tem. O cargo de sistema não se
 * duplica (o "Admin da rede" é um só).
 */
export async function duplicarCargo(roleId: string, novoId?: string): Promise<{ error: string } | { success: true; role: { id: string; key: string; label: string } }> {
  const ctx = await getTenantContext()
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'roles', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'criar cargo')
  if (travado) return { error: travado }
  if (!UUID.test(roleId)) return { error: 'Cargo não encontrado.' }
  // D5 da 27ª: o id da cópia vem da tela, que já o pôs no endereço (o mesmo do createRole).
  const idDaCopia = typeof novoId === 'string' && UUID.test(novoId) ? novoId : undefined

  const supabase = createAdminClient()
  const [original, todos] = await Promise.all([
    ler(supabase.from('tenant_roles').select('id, label, is_system, inbox_caixas')
      .eq('id', roleId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o cargo') as Promise<
        { id: string; label: string; is_system: boolean; inbox_caixas: string | null } | null>,
    // D1 da 32ª: as CHAVES também — a do cargo renomeado segue a do nome de nascença.
    ler(supabase.from('tenant_roles').select('label, key').eq('tenant_id', ctx.tenantId!), 'ler os cargos da rede') as Promise<{ label: string; key: string }[] | null>,
  ])
  if (!original) return { error: 'Cargo não encontrado.' }
  if (original.is_system) return { error: 'Cargos do sistema não se duplicam.' }

  const acima = await cargosAcimaDoMeu(supabase, ctx, [roleId], await souAdminDaRede(supabase, ctx))
  const aMais = acima.get(roleId)
  if (aMais) return { error: recusaDoCargoAcima(original.label, aMais) }

  const [matriz, abas] = await Promise.all([
    lerMatrizDoCargo(ctx.tenantId!, roleId),
    ler(supabase.from('role_report_tabs').select('tab').eq('tenant_id', ctx.tenantId!).eq('role_id', roleId),
      'ler as abas de relatórios do cargo') as Promise<{ tab: string }[] | null>,
  ])

  const { label, key } = copiaDoCargo(original.label, todos ?? [])
  const { data: novo, error } = await supabase
    .from('tenant_roles')
    .insert({ ...(idDaCopia ? { id: idDaCopia } : {}), tenant_id: ctx.tenantId!, key, label, is_system: false })
    .select('id, key, label')
    .single()
  if (error || !novo) {
    if (error?.code === '23505' && !/pkey/.test(error.message ?? '')) return { error: 'Já existe um cargo com esse nome.' }
    return { error: 'Erro ao duplicar o cargo. Tente novamente.' }
  }

  // A matriz, as caixas e as abas numa transação (a mesma do salvar, C60/F70).
  const linhas = matriz.map(l => ({ module: l.modulo, level: l.nivel, scope: 'ALL' }))
  const relatorios = (abas ?? []).map(a => a.tab)
  const { error: erroDaMatriz } = await supabase.rpc('salvar_matriz_do_cargo', {
    p_tenant: ctx.tenantId!, p_role: novo.id,
    p_linhas: linhas, p_caixas: lerCaixas(original.inbox_caixas), p_abas: relatorios,
  })
  if (erroDaMatriz) {
    console.error('[duplicarCargo]', erroDaMatriz.message)
    // O cargo sem a matriz não fica: seria um "Cópia de X" que não abre nada.
    await gravar(supabase.from('tenant_roles').delete().eq('id', novo.id).eq('tenant_id', ctx.tenantId!), 'desfazer o cargo duplicado')
    return { error: 'Erro ao copiar as permissões do cargo. Tente novamente.' }
  }
  await emitirCargoPermissoesAlteradas(novo.id, ctx, [], matriz, relatorios)

  revalidatePath('/admin/settings')
  revalidateTag(`permissions:${ctx.tenantId!}`, { expire: 0 })
  return { success: true, role: novo }
}

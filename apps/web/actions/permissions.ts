'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { createAdminClient } from '@/lib/supabase/admin'
import { MODULOS_DO_CARGO, ALL_REPORT_TABS, nivelAceito } from '@/lib/permissions'
import { lerMatrizDoCargo, emitirCargoPermissoesAlteradas } from '@/lib/events/cadastro'
import type { PermissionLevel } from '@estetica-os/types'
import { ler } from '@/lib/db'
import { lerCaixas } from '@/lib/inbox/visibilidade'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'

/**
 * Salva a matriz de um único cargo: por módulo, um nível (NONE/VIEW/MANAGE).
 * Sem escopo no cargo (o Heitor, 2026-11-23): a coluna `scope` guarda sempre
 * `ALL`, que não recorta nada.
 */
export async function saveRolePermissions(
  _prev: { error: string } | { success: boolean } | undefined,
  formData: FormData,
) {
  const ctx = await getTenantContext()
  // A matriz do cargo é da clínica toda (H7): quem tem unidade fixa não muda.
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'roles', 'MANAGE')
  const travado = bloqueioDoSuporte(ctx, 'mudar as permissões de um cargo')
  if (travado) return { error: travado }

  const roleId = formData.get('roleId') as string
  if (!roleId) return { error: 'Cargo não informado.' }

  // Grava pelo cliente de serviço, depois da trava (F63): a sessão só lê a
  // matriz — pela chave pública, quem é da rede se dava Gerenciar em tudo.
  const supabase = createAdminClient()

  // Valida que o cargo pertence à rede
  const role = await ler(supabase
    .from('tenant_roles')
    .select('is_system')
    .eq('id', roleId)
    .eq('tenant_id', ctx.tenantId!)
    .single(), 'buscar o cargo')
  if (!role) return { error: 'Cargo não encontrado.' }
  if (role.is_system) return { error: 'Cargos do sistema têm acesso total e não são editáveis.' }

  // A matriz ANTES de ser sobrescrita. Sem ler aqui, o de→para do evento é
  // impossível de reconstruir depois: o upsert abaixo substitui as linhas.
  const antes = await lerMatrizDoCargo(ctx.tenantId!, roleId)

  // A Auditoria não vai: é só da Admin da rede (MODULOS_SO_DA_ADMIN, 2026-11-16).
  const rows = MODULOS_DO_CARGO.map(module => {
    // Cada módulo declara os níveis que distingue: gravar "Ver" num módulo só
    // de MANAGE deixaria o cargo com um acesso que nenhum gate reconhece.
    // O Gerenciar que o módulo não oferece mais vale Ver (`nivelAceito`): a
    // Automação e o Marketing gravados em Gerenciar não perdem o Ver ao salvar.
    const raw = (formData.get(`level:${module}`) as string) ?? 'NONE'
    const level = (['NONE', 'VIEW', 'MANAGE'].includes(raw) ? nivelAceito(module, raw as PermissionLevel) : 'NONE') as PermissionLevel

    return { tenant_id: ctx.tenantId!, role_id: roleId, module, level, scope: 'ALL' as const }
  })

  const linhas = rows

  // -- Abas de Relatórios ------------------------------------------------
  // Vêm no mesmo formulário porque são o mesmo gesto: "o que este cargo
  // acessa". Sem nenhuma marcada, o cargo fica sem relatório — e é por isso
  // que o nível de `reports` sozinho não basta (ver `buildContext`).
  const abas = ALL_REPORT_TABS.filter(t => formData.get(`report:${t}`) === 'on')
  // C60 (F70; princípio 3): Relatórios em "Ver" sem nenhuma aba gravava um
  // acesso que não abre nada (o contexto o lê como NONE). A tela pede a aba.
  const relatorios = linhas.find(l => l.module === 'reports')
  if (relatorios && relatorios.level !== 'NONE' && abas.length === 0) {
    return { error: 'Marque ao menos uma aba de Relatórios — ou deixe Relatórios em "Sem acesso".' }
  }

  // A matriz, as caixas do inbox e as abas de Relatórios numa transação só
  // (C60, F70): eram três gravações soltas, e uma falha no meio deixava o
  // cargo meio salvo — as abas apagadas e não regravadas. Valor de caixa fora
  // da lista vira o padrão, não erro: é o que `lerCaixas` faria na leitura.
  const { error } = await supabase.rpc('salvar_matriz_do_cargo', {
    p_tenant: ctx.tenantId!, p_role: roleId,
    p_linhas: linhas.map(l => ({ module: l.module, level: l.level, scope: l.scope })),
    p_caixas: lerCaixas(formData.get('inbox_caixas')),
    p_abas: abas,
  })
  if (error) {
    console.error('[saveRolePermissions]', error.message)
    return { error: 'Erro ao salvar permissões. Tente novamente.' }
  }

  await emitirCargoPermissoesAlteradas(
    roleId, ctx,
    antes,
    linhas.map(r => ({ modulo: r.module, nivel: r.level })),
    abas,
  )

  revalidatePath('/admin/settings')
  revalidateTag(`permissions:${ctx.tenantId!}`, { expire: 0 })
  return { success: true }
}

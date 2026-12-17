import 'server-only'
import type { TenantContext } from '@estetica-os/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { falaDaRede } from '@/lib/unidades/uma-so'

type Admin = ReturnType<typeof createAdminClient>

/**
 * O cargo de SISTEMA "Admin da rede" — o que toda rede ganha ao nascer
 * (`seed_tenant_admin_role`): `tenant_roles.key = 'NETWORK_ADMIN'` com
 * `is_system`. Não se edita na tela de Cargos e não se apaga.
 *
 * Por que olhar o CARGO aqui, quando o CLAUDE.md §11 proíbe decidir acesso
 * por nome de cargo (`ctx.role === …`)? Porque a regra do Heitor (2026-10-29)
 * é sobre ESTE cargo, e não sobre um nível de permissão: "somente um admin
 * pode promover alguém a admin" e "somente admin pode alterar admin". Quem tem
 * a Equipe em Gerenciar continua editando a equipe — menos quem tem o cargo
 * de sistema. A conferência é pela chave do cargo de sistema, no banco (o
 * rótulo é só texto), e mora aqui, num lugar só.
 */
export async function cargoEhAdminDaRede(admin: Admin, tenantId: string, roleId: string | null | undefined): Promise<boolean> {
  if (!roleId) return false
  const cargo = await ler(admin.from('tenant_roles').select('key, is_system')
    .eq('id', roleId).eq('tenant_id', tenantId).maybeSingle(), 'conferir o cargo de Admin da rede') as { key: string; is_system: boolean } | null
  return !!cargo?.is_system && cargo.key === 'NETWORK_ADMIN'
}

/** Quem age tem o cargo de sistema Admin da rede? */
export async function souAdminDaRede(admin: Admin, ctx: TenantContext): Promise<boolean> {
  return !!ctx.tenantId && cargoEhAdminDaRede(admin, ctx.tenantId, ctx.roleId)
}

/** Os membros com o cargo de sistema Admin da rede (ativos ou não), pelo id. */
export async function adminsDaRede(admin: Admin, tenantId: string): Promise<Set<string>> {
  const cargo = await ler(admin.from('tenant_roles').select('id')
    .eq('tenant_id', tenantId).eq('key', 'NETWORK_ADMIN').eq('is_system', true).maybeSingle(), 'achar o cargo de Admin da rede') as { id: string } | null
  if (!cargo) return new Set()
  const membros = await ler(admin.from('users').select('id')
    .eq('tenant_id', tenantId).eq('role_id', cargo.id), 'listar as Admins da rede') as { id: string }[] | null
  return new Set((membros ?? []).map(m => m.id))
}

/**
 * Quem age mexe no "Atende" de `p`? A mesma regra de `recusaDeMexerNaAdmin`,
 * sem banco, sobre a lista já lida (`admins`, de `adminsDaRede`): a Admin da
 * rede só se altera por outra Admin, ou por ela mesma. É o que tira a Admin do
 * "Marcar <unidade> no Atende de X" do repasse para quem não é Admin (D1 da
 * 46ª: o botão aparecia, e a action recusava).
 */
export function mexeNoAtendeDe(
  p: { id: string }, quemAge: { id: string | null; souAdmin: boolean }, admins: ReadonlySet<string>,
): boolean {
  return !admins.has(p.id) || quemAge.souAdmin || p.id === quemAge.id
}

/**
 * A recusa de mexer num membro que é Admin da rede, ou null: só outra Admin
 * da rede altera uma Admin (cargo, "atende", horário, comissão, desativar,
 * reativar) — ou ela mesma, no que já pode (`ehEla`).
 */
export async function recusaDeMexerNaAdmin(
  admin: Admin,
  ctx: TenantContext,
  membro: { id: string; role_id: string | null },
): Promise<string | null> {
  if (!(await cargoEhAdminDaRede(admin, ctx.tenantId!, membro.role_id))) return null
  if (membro.id === ctx.internalUserId) return null
  if (await souAdminDaRede(admin, ctx)) return null
  // "Admin da rede" também na rede de uma unidade (o Heitor, 17/12, fora da lista; era "Admin", r2-cfg-02).
  return falaDaRede(ctx.tenantId, 'Só quem é Admin da rede altera uma Admin da rede.')
}

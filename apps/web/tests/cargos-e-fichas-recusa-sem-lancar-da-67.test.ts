import { describe, it, expect, vi } from 'vitest'
import type { TenantContext } from '@estetica-os/types'

vi.setConfig({ testTimeout: 60_000 })

/**
 * D8 da 67ª (CLAUDE.md §14: "a action devolve { error } em vez de lançar
 * dentro do useActionState"). Quem tem Cargos (ou Fichas) em Ver abre a aba
 * desde a 66ª; chamada direto, a action lançava `semAcesso()` (Cargos e Fichas
 * só vão até Ver na matriz, então só a Admin da rede passa pelo
 * `assertPermission(…, 'MANAGE')`) e o formulário do useActionState virava a
 * tela de erro. A recusa que a tela já diz ("Esta configuração é só da Admin
 * da rede.") vem antes da trava e volta como { error }. A trava continua
 * depois dela, para a Admin.
 */

const quemSoLe = {
  isNetworkAdmin: false, isClient: false, tenantId: 't1', branchId: null, unidades: null,
  internalUserId: 'u1', userId: 'a1', userName: 'Cecília', roleLabel: 'Coordenação', role: 'BRANCH_ADMIN',
  roleId: 'r1', clientId: null, reportTabs: [], providesServices: false,
  permissions: { roles: 'VIEW', forms: 'VIEW' },
} as unknown as TenantContext

let gravou = false
const banco = new Proxy({}, { get: () => () => { gravou = true; throw new Error('não devia chegar ao banco') } })

vi.mock('@/lib/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getTenantContext: async () => quemSoLe,
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => banco }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => banco }))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }))

const RECUSA = { error: 'Esta configuração é só da Admin da rede.' }
const form = (campos: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.set(k, v); return f }

describe('D8 da 67ª: Cargos e Fichas em Ver recebem a recusa, sem lançar', () => {
  it('saveRolePermissions', async () => {
    const { saveRolePermissions } = await import('@/actions/permissions')
    await expect(saveRolePermissions(undefined, form({ roleId: 'r2', 'level:agenda': 'VIEW' }))).resolves.toEqual(RECUSA)
  })

  it('createRole e updateRole (os dois do useActionState)', async () => {
    const { createRole, updateRole } = await import('@/actions/roles')
    await expect(createRole(undefined, form({ label: 'Novo' }))).resolves.toEqual(RECUSA)
    await expect(updateRole(undefined, form({ roleId: 'r2', label: 'Outro' }))).resolves.toEqual(RECUSA)
  })

  it('deleteRole e duplicarCargo', async () => {
    const { deleteRole, duplicarCargo } = await import('@/actions/roles')
    await expect(deleteRole('r2')).resolves.toEqual(RECUSA)
    await expect(duplicarCargo('r2')).resolves.toEqual(RECUSA)
  })

  it('as fichas', async () => {
    const { criarFicha, atualizarFicha, definirFichaAtiva, apagarFicha } = await import('@/actions/fichas')
    await expect(criarFicha({ name: 'X', schema: { fields: [] } })).resolves.toEqual(RECUSA)
    await expect(atualizarFicha({ id: 'f1', name: 'X', schema: { fields: [] } } as never)).resolves.toEqual(RECUSA)
    await expect(definirFichaAtiva('f1', false)).resolves.toEqual(RECUSA)
    await expect(apagarFicha('f1')).resolves.toEqual(RECUSA)
  })

  it('a ficha de saúde', async () => {
    const { salvarFichaDePreAtendimento, definirEnvioDoPreAtendimento } = await import('@/actions/pre-atendimento')
    await expect(salvarFichaDePreAtendimento({ name: 'X', schema: { fields: [] } })).resolves.toEqual(RECUSA)
    await expect(definirEnvioDoPreAtendimento({ ativo: true })).resolves.toEqual(RECUSA)
  })

  it('nada chegou ao banco', () => expect(gravou).toBe(false))
})

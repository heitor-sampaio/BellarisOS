import 'server-only'
import { revalidatePath, revalidateTag } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar } from '@/lib/db'
import { equipeComAUnidade, unidadesAtivasDaRede } from '@/lib/unidades/desativar'
import { principalAoDesativar } from '@/lib/unidades/o-que-fica'

/**
 * Tira uma unidade do ar: o Desativar da tela de Unidades e a escolha do que
 * fica no plano menor (R120-1, o Heitor, 17/12: deletar é desativar) passam
 * por aqui. Nada se apaga: a unidade, o histórico e o "Atende" ficam (R122-5,
 * "Mantém o Atende, como no desativar de hoje"). Quem chama já conferiu a
 * permissão e que a unidade é da rede.
 */
export async function desativarUnidade(tenantId: string, branchId: string): Promise<void> {
  await gravar(createAdminClient().from('branches').update({ is_active: false })
    .eq('id', branchId).eq('tenant_id', tenantId), 'desativar a unidade')
  revalidatePath('/admin/branches')
  revalidatePath(`/admin/branches/${branchId}`)
  revalidateTag(`branches:${tenantId}`, { expire: 0 })
  await passarAPrincipalAdiante(tenantId, branchId)
}

/**
 * Desativada a unidade, quem a tinha como a PRINCIPAL e tem outra ativa fica
 * onde está, e a próxima vira a principal (o Heitor, 28/11, à R51: "Só quem
 * tem só ela vai junto; quem tem outra fica, e a próxima vira a principal (a
 * proposta)"). A próxima é a primeira ativa das outras (`principalAoDesativar`),
 * e a desativada continua entre as dela: as unidades dela são as mesmas, então
 * o "Atende" não sai de nenhuma. A principal é a claim e o destino do login:
 * os claims se reemitem e o cache do membro expira na hora.
 */
async function passarAPrincipalAdiante(tenantId: string, branchId: string): Promise<void> {
  const admin = createAdminClient()
  const [equipe, ativas] = await Promise.all([
    equipeComAUnidade(admin, tenantId, branchId), unidadesAtivasDaRede(admin, tenantId),
  ])
  let mudou = false
  for (const m of equipe) {
    const nova = principalAoDesativar(m, branchId, ativas)
    if (!nova) continue
    await gravar(admin.from('users').update(nova)
      .eq('id', m.id).eq('tenant_id', tenantId).eq('branch_id', branchId), 'passar a principal da pessoa adiante')
    if (m.auth_id) {
      await gravar(admin.rpc('set_user_claims', {
        p_auth_id: m.auth_id, p_tenant_id: tenantId, p_branch_id: nova.branch_id, p_role_id: m.role_id,
      }), 'atualizar o acesso da pessoa')
      revalidateTag(`user:${m.auth_id}`, { expire: 0 })
    }
    mudou = true
  }
  if (mudou) {
    revalidateTag(`professionals:${tenantId}`, { expire: 0 })
    revalidatePath('/admin/team')
  }
}

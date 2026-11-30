import { getCachedRede } from '@estetica-os/nucleo/lib/redes/cache'
import { modulosForaDoPlano } from '@estetica-os/nucleo/lib/planos/recursos'
import type { createAdminClient } from '@/lib/supabase/admin'
import { avisoDeAlergia } from '@/lib/anamnese-geral'
import { ler } from '@/lib/db'

type Admin = ReturnType<typeof createAdminClient>

/**
 * O aviso da ficha de saúde respondida (R60, o Heitor, 30/11: "A alergia só a
 * quem tem o Prontuário (a proposta)"). A alergia é dado clínico: vai só a quem
 * tem o Prontuário em Ver; a quem atende sem ele, o aviso diz só que a ficha
 * foi respondida.
 */
export function corpoDoAvisoDaFicha(o: { nome: string | null; quando: string; alergia: string | null; veOProntuario: boolean }): string {
  const base = `${o.nome ?? 'A cliente'} respondeu a ficha para ${o.quando}.`
  return o.veOProntuario ? base + avisoDeAlergia(o.alergia) : base
}

export function nivelVeOProntuario(nivel: string | null | undefined): boolean {
  return nivel === 'VIEW' || nivel === 'MANAGE'
}

/**
 * O membro tem o Prontuário em Ver, pelo cargo GRAVADO (nunca a claim): a Admin
 * da rede pelo cargo de sistema (`tenant_roles.key = 'NETWORK_ADMIN'` com
 * `is_system`, que não grava linha em role_permissions), os outros pela linha
 * do módulo. O módulo fora do plano da rede não vale para ninguém (o mesmo
 * corte do buildContext). Membro desativado ou sem cargo: não vê.
 */
export async function membroVeOProntuario(admin: Admin, userId: string): Promise<boolean> {
  const membro = await ler(admin.from('users').select('tenant_id, role_id, is_active')
    .eq('id', userId).maybeSingle(), 'buscar o cargo de quem recebe o aviso') as
    { tenant_id: string | null; role_id: string | null; is_active: boolean | null } | null
  if (!membro?.tenant_id || !membro.role_id || membro.is_active === false) return false
  const rede = await getCachedRede(membro.tenant_id)
  if (modulosForaDoPlano(rede?.recursos ?? null).includes('medical_records')) return false
  const cargo = await ler(admin.from('tenant_roles').select('key, is_system')
    .eq('id', membro.role_id).eq('tenant_id', membro.tenant_id).maybeSingle(), 'buscar o cargo') as
    { key: string | null; is_system: boolean | null } | null
  if (cargo?.key === 'NETWORK_ADMIN' && cargo.is_system) return true
  const linha = await ler(admin.from('role_permissions').select('level')
    .eq('tenant_id', membro.tenant_id).eq('role_id', membro.role_id).eq('module', 'medical_records')
    .maybeSingle(), 'buscar o Prontuário do cargo') as { level: string | null } | null
  return nivelVeOProntuario(linha?.level)
}

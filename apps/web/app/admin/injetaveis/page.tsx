import { assertPermission, assertRecurso, can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { InjetavelVazio } from '@/app/_shared/injetavel-vazio'

/** Nenhum planejamento aberto. O layout cuida da lista. */
export default async function AdminInjetaveisPage() {
  // O layout também confere, mas a URL é uma porta própria (CLAUDE.md §6).
  const ctx = await portalDaRede()
  assertPermission(ctx, 'medical_records', 'VIEW')
  // O planejador é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'injetaveis')
  return <InjetavelVazio podeEditar={can(ctx, 'atendimento', 'MANAGE') && can(ctx, 'medical_records', 'VIEW')} />
}

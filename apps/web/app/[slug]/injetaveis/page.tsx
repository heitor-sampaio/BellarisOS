import { assertPermission, assertRecurso, can } from '@/lib/auth'
import { InjetavelVazio } from '@/app/_shared/injetavel-vazio'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'

/** Nenhum planejamento aberto. O layout cuida da lista. */
export default async function BranchInjetaveisPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  // O layout também confere, mas a URL é uma porta própria (CLAUDE.md §6).
  const ctx = await portalDaUnidade(slug)
  assertPermission(ctx, 'medical_records', 'VIEW')
  // O planejador é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'injetaveis')
  return <InjetavelVazio podeEditar={can(ctx, 'atendimento', 'MANAGE') && can(ctx, 'medical_records', 'VIEW')} />
}

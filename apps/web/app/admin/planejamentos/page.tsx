import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { ListaDePlanejamentos } from '@/app/_shared/lista-de-planejamentos'
import { tagsDaUrl } from '@/lib/tags/filtro-na-url'

/** Planejamentos de toda a rede. */
export default async function AdminPlanejamentosPage({ searchParams }: { searchParams: Promise<{ tags?: string }> }) {
  // A trava da PÁGINA (§6: o layout protege a navegação, não a URL).
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'planos_de_tratamento')
  assertPermission(ctx, 'atendimento', 'VIEW')
  const sp = await searchParams
  return <ListaDePlanejamentos branchId={null} branchName={null} basePath="/admin/planejamentos" tags={tagsDaUrl(sp.tags)} />
}

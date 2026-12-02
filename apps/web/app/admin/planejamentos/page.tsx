import { assertPermission, assertRecurso, alcancaUnidade } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { ListaDePlanejamentos } from '@/app/_shared/lista-de-planejamentos'
import { tagsDaUrl } from '@/lib/tags/filtro-na-url'
import { unidadesParaLer, nomeNaTela } from '@/lib/unidades/da-tela'

/** Planejamentos de toda a rede. */
export default async function AdminPlanejamentosPage({ searchParams }: { searchParams: Promise<{ tags?: string; unidade?: string }> }) {
  // A trava da PÁGINA (§6: o layout protege a navegação, não a URL).
  const ctx = await portalDaRede()
  assertRecurso(ctx, 'planos_de_tratamento')
  assertPermission(ctx, 'atendimento', 'VIEW')
  const sp = await searchParams
  // A9 da 52ª (CLAUDE.md §6): o drill-down da rede é `?unidade=<id|slug>` — a
  // unidade da rede (a desativada com o que ficou também, F72), ao alcance.
  const daUrl = sp.unidade
    ? (await unidadesParaLer(ctx.tenantId!)).find(b => b.id === sp.unidade || b.slug === sp.unidade) ?? null
    : null
  const recorte = daUrl && alcancaUnidade(ctx, daUrl.id) ? { id: daUrl.id, nome: nomeNaTela(daUrl) } : null
  return <ListaDePlanejamentos branchId={null} branchName={null} basePath="/admin/planejamentos" tags={tagsDaUrl(sp.tags)} recorte={recorte} />
}

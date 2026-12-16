import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { mapaDoTenant } from '@/lib/injetaveis/alcance'
import { getTenantContext, assertPermission, assertRecurso, can } from '@/lib/auth'
import { procedimentosParaPlano } from '@/lib/checkout/procedimentos-do-plano'
import { InjetavelAberto } from '@/components/branch/injetavel-aberto'

/**
 * Um planejamento de injetáveis, nos dois portais.
 *
 * Os produtos oferecidos no mapa são os do estoque: é o que a clínica de fato
 * aplica, e assim o nome do que se planeja bate com o nome do que sai de lá.
 * O planejamento em si é carregado pelo `MapaInjetavel`, que já o relê a cada
 * salvamento — buscá-lo aqui também só daria duas verdades para a mesma tela.
 */
export async function DetalheDeInjetavel({
  mapId, slug, basePath,
}: {
  mapId:    string
  /** Unidade do registro; vazio no portal da rede. */
  slug:     string
  basePath: string
}) {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'medical_records', 'VIEW')
  assertRecurso(ctx, 'injetaveis')

  // O que não existe, é de outra rede ou está fora do alcance é 404 (XS-03): o mapa vazio parecia a lista.
  if (!(await mapaDoTenant(createAdminClient(), mapId, ctx))) notFound()

  const catalogo = await procedimentosParaPlano(ctx.tenantId!)

  return (
    <InjetavelAberto
      mapId={mapId}
      slug={slug}
      basePath={basePath}
      produtos={catalogo.products.map(p => ({ name: p.name, unit: p.unit }))}
      podeEditar={can(ctx, 'atendimento', 'MANAGE') && can(ctx, 'medical_records', 'VIEW')}
    />
  )
}

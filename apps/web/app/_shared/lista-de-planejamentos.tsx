import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { montaPlano, buscaClienteParaPlano } from '@/lib/plano-de-tratamento/quem-monta'
import { listarPlanejamentos } from '@/actions/treatment-plans'
import { getCachedNetworkBranches } from '@/lib/cached-queries'
import { PlanejamentosClient } from '@/components/branch/planejamentos-client'
import { tagsAtivasDaRede, comAsArquivadasEmUso } from '@/lib/tags/vocabulario'
import { comONomeDoVocabulario } from '@/lib/tags/escolha'

/**
 * Planejamentos — a mesma tela nos dois portais.
 *
 * O plano deixou de morar "dentro de" alguém: ele tem nome, existe antes de
 * haver cliente e é encontrado pela busca. Esta tela é a visão geral; a aba no
 * perfil do cliente continua como o caminho de quem está com a pessoa na frente.
 *
 * Aqui é só a lista: o plano aberto é a rota `<basePath>/<id>`, que carrega o
 * catálogo de procedimentos por conta própria — esta tela não precisa dele.
 *
 * `branchId` nulo = rede inteira.
 */
export async function ListaDePlanejamentos({
  branchId, branchName, basePath, tags: tagsPedidas = [], recorte = null,
}: {
  branchId:   string | null
  branchName: string | null
  /** Rota da lista — `/admin/planejamentos` ou `/<slug>/planejamentos`. */
  basePath:   string
  /** O filtro de Tags (`?tags=`; A15 da 45ª): os planos das clientes com todas. */
  tags?:      string[]
  /**
   * A9 da 52ª (CLAUDE.md §6): na rede, a unidade do `?unidade=` (já conferida:
   * da rede e ao alcance) — recorta a lista, e o portal segue o da rede.
   */
  recorte?:   { id: string; nome: string } | null
}) {
  const ctx = await getTenantContext()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'planos_de_tratamento')
  assertPermission(ctx, 'atendimento', 'VIEW')

  // Na rede não existe "a unidade atual", e o plano precisa de uma: é ela que
  // decide o caixa que recebe e a agenda onde as sessões caem. Por isso o
  // portal da rede pergunta a unidade ao criar, em vez de recusar depois.
  const tagsDaRede = await comAsArquivadasEmUso(ctx.tenantId!, tagsAtivasDaRede(ctx.tenantId!))
  const tags = comONomeDoVocabulario(tagsPedidas, tagsDaRede)
  const [{ planos }, unidades] = await Promise.all([
    listarPlanejamentos({ branchId: branchId ?? recorte?.id ?? null, tags }),
    branchId ? Promise.resolve([]) : getCachedNetworkBranches(ctx.tenantId!),
  ])

  // UM3: monta quem tem o Atendimento em Gerenciar na unidade (ao alcance).
  // Na rede, o "Novo plano" oferece só as unidades em que ela monta.
  const unidadesQueMonta = (unidades as { id: string; name: string }[]).filter(u => montaPlano(ctx, u.id))

  return (
    <PlanejamentosClient
      planosIniciais={planos}
      branchId={branchId ?? ''}
      branchName={branchName}
      recorte={branchId ? null : recorte}
      basePath={basePath}
      unidades={unidadesQueMonta}
      podeEditar={branchId ? montaPlano(ctx, branchId) : unidadesQueMonta.length > 0}
      // D5 da 35ª (PL-02): liga a cliente quem monta o plano, mesmo sem o Clientes (só o nome).
      podeBuscarCliente={buscaClienteParaPlano(ctx) !== null}
      tagsDaRede={tagsDaRede}
      tagsEscolhidas={tags}
    />
  )
}

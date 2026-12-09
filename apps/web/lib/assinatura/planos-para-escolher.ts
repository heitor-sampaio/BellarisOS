import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { lerRecursos, TUDO_LIBERADO, type RecursosDoPlano } from '@estetica-os/nucleo/lib/planos/recursos'
import { comparativoDosPlanos, type Comparativo } from '@estetica-os/nucleo/lib/planos/comparativo'

/**
 * Os planos que a rede pode escolher (desenho de 2026-12-09): os ATIVOS do
 * catálogo, na ordem do sistema, com o preço e os adicionais que ele define
 * (os mesmos do site). O plano de agora entra também quando saiu do catálogo,
 * para a coluna "Seu plano", e essa coluna é o RETRATO da assinatura (o que a
 * rede contratou e quanto paga), não o catálogo de hoje: a tabela e "O que o
 * seu plano inclui" dizem a mesma coisa (princípio 3). A tabela é o
 * comparativo do núcleo, o mesmo do sistema e do site.
 */
export interface PlanosParaEscolher {
  comparativo: Comparativo
  /** O preço mensal de cada plano (o do cartão no celular), pelo id. */
  precos: Record<string, number>
}

/** O plano da rede: o id e o retrato gravado (recursos nulos = ainda sem retrato, como na escolha do teste). */
export interface PlanoDaRedeNaTabela { planoId: string; recursos: RecursosDoPlano | null; valorCentavos: number }

type PlanoLido = { id: string; nome: string; valor_centavos: number; ativo: boolean; recursos: unknown }

/** A montagem, pura: o catálogo lido, com a coluna da rede trocada pelo retrato. */
export function planosDaTabela(lidos: PlanoLido[], atual: PlanoDaRedeNaTabela | null): PlanosParaEscolher {
  const planos = lidos.map(p => {
    const daRede = atual && p.id === atual.planoId
    return {
      id: p.id, nome: p.nome, ativo: p.ativo,
      valorCentavos: daRede ? atual.valorCentavos : p.valor_centavos,
      recursos: (daRede && atual.recursos) || (lerRecursos(p.recursos) ?? TUDO_LIBERADO),
    }
  })
  return { comparativo: comparativoDosPlanos(planos), precos: Object.fromEntries(planos.map(p => [p.id, p.valorCentavos])) }
}

export async function planosParaEscolher(atual: PlanoDaRedeNaTabela | null): Promise<PlanosParaEscolher> {
  const admin = createAdminClient()
  const lidos = await ler(admin.from('platform_plans').select('id, nome, valor_centavos, ativo, recursos')
    .or(atual ? `ativo.eq.true,id.eq.${atual.planoId}` : 'ativo.eq.true')
    .order('ordem').order('nome'), 'ler os planos') as PlanoLido[] | null
  return planosDaTabela(lidos ?? [], atual)
}

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { lerRecursos, TUDO_LIBERADO } from '@estetica-os/nucleo/lib/planos/recursos'
import { comparativoDosPlanos, type Comparativo } from '@estetica-os/nucleo/lib/planos/comparativo'

/**
 * Os planos que a rede pode escolher (desenho de 2026-12-09): os ATIVOS do
 * catálogo, na ordem do sistema, com o preço e os adicionais que ele define
 * (os mesmos do site). O plano de agora entra também quando saiu do catálogo,
 * para a coluna "Seu plano". A tabela é o comparativo do núcleo, o mesmo do
 * sistema e do site.
 */
export async function planosParaEscolher(planoAtual: string | null): Promise<Comparativo> {
  const admin = createAdminClient()
  const lidos = await ler(admin.from('platform_plans').select('id, nome, valor_centavos, ativo, recursos')
    .or(planoAtual ? `ativo.eq.true,id.eq.${planoAtual}` : 'ativo.eq.true')
    .order('ordem').order('nome'), 'ler os planos') as { id: string; nome: string; valor_centavos: number; ativo: boolean; recursos: unknown }[] | null
  return comparativoDosPlanos((lidos ?? []).map(p => ({
    id: p.id, nome: p.nome, valorCentavos: p.valor_centavos, ativo: p.ativo, recursos: lerRecursos(p.recursos) ?? TUDO_LIBERADO,
  })))
}

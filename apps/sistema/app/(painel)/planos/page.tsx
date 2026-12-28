import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { redesPorPlano } from '@/lib/redes/simulacao'
import { PlanosDoCatalogo } from '@/components/sistema/planos-do-catalogo'
import { lerRecursos, TUDO_LIBERADO } from '@estetica-os/nucleo/lib/planos/recursos'
import { comparativoDosPlanos } from '@/lib/planos/comparativo'
import { ComparativoDePlanos } from '@/components/sistema/comparativo-de-planos'
import { Dica } from '@estetica-os/nucleo/components/dica'

/**
 * O catálogo de planos que o BellarisOS vende. A rede guarda o RETRATO do
 * valor ao escolher um plano (mudar o catálogo não muda o combinado); plano
 * não se apaga, desativa. No topo, o COMPARATIVO (2026-10-07): tudo o que
 * cada plano inclui, lado a lado — os à venda primeiro, os desativados no fim.
 */
export default async function PlanosPage() {
  const ctx = await getPlatformContext({ verSistema: true })
  const admin = createAdminClient()
  const [planos, usos] = await Promise.all([
    ler(admin.from('platform_plans').select('id, nome, descricao, valor_centavos, ativo, ordem, recursos').order('ordem').order('nome'), 'carregar os planos'),
    lerTodas((de, ate) => admin.from('tenant_subscriptions')
      .select('plan_id, tenants(name)').order('tenant_id').range(de, ate), 'contar as redes por plano'),
  ])
  const quantas = redesPorPlano(usos as unknown as Parameters<typeof redesPorPlano>[0])
  const lidos = ((planos ?? []) as { id: string; nome: string; valor_centavos: number; ativo: boolean; recursos: unknown }[])
    .map(p => ({ id: p.id, nome: p.nome, valorCentavos: p.valor_centavos, ativo: p.ativo, recursos: lerRecursos(p.recursos) ?? TUDO_LIBERADO }))
  const comparativo = comparativoDosPlanos([...lidos.filter(p => p.ativo), ...lidos.filter(p => !p.ativo)])
  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          {/* A apresentação mora na dica (2026-11-16); fora do h1, o título não muda de nome. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 className="suporte-titulo">Planos</h1>
            <Dica rotulo="Sobre os planos">O que o BellarisOS vende: o valor, as funcionalidades e os limites de cada plano. Cada rede guarda o que combinou; mudar aqui vale para as próximas.</Dica>
          </div>
        </div>
      </div>
      <ComparativoDePlanos comparativo={comparativo} />
      <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
      <PlanosDoCatalogo planos={((planos ?? []) as { id: string; nome: string; descricao: string | null; valor_centavos: number; ativo: boolean; ordem: number; recursos: unknown }[])
        .map(p => ({
          id: p.id, nome: p.nome, descricao: p.descricao, valorCentavos: p.valor_centavos, ativo: p.ativo, ordem: p.ordem,
          redes: quantas.get(p.id) ?? 0, recursos: lerRecursos(p.recursos) ?? TUDO_LIBERADO,
        }))} />
      </fieldset>
    </div>
  )
}

import { unstable_cache } from 'next/cache'
import { createAdminClient } from '../supabase/admin'
import { ler } from '../db'
import { lerRecursos, type RecursosDoPlano } from '../planos/recursos'
import { lerAdicionais, recursosEfetivos } from '../planos/adicionais'
import { comOCopilotDoTeste } from '../planos/copilot-no-teste'

// ─── Situação da REDE (bloqueada?) ────────────────────────────────────────────
// Lida a cada requisição da equipe (`buildContext`) e pelo portal do paciente.
// Quem muda a situação (o /sistema, o webhook do Asaas, o cron) expira a tag
// `rede:<id>` na hora — mesmo desenho do membro desativado.
// O RETRATO do plano (o que a rede pode usar) vem junto: o `buildContext`
// corta as permissões por ele, e mudar o plano expira a mesma tag.
// `recursos` aqui é o EFETIVO: o retrato mais os adicionais contratados (o
// WhatsApp extra no limite, o Copilot avulso nas funcionalidades) e, no teste
// grátis, o Copilot.
// `excede`: o que a rede tem ATIVO acima do plano (unidades, membros, números). Não
// vazio, a equipe inteira fica parada até a Admin da rede escolher o que fica
// (R122-1, o Heitor, 17/12: "A equipe inteira fica parada até a escolha").
export type ExcedenteDaRede = Partial<Record<'unidades' | 'membros' | 'whatsapp', { ativos: number; limite: number }>>
export type CachedRede = {
  id: string; nome: string; ativa: boolean; planStatus: string | null; recursos: RecursosDoPlano | null
  excede?: ExcedenteDaRede
}

export const tagDaRede = (tenantId: string) => `rede:${tenantId}`

export function getCachedRede(tenantId: string) {
  return unstable_cache(
    async (): Promise<CachedRede | null> => {
      const data = await ler(createAdminClient()
        .from('tenants').select('id, name, is_active, plan_status, tenant_subscriptions(recursos, adicionais)')
        .eq('id', tenantId).maybeSingle(), 'buscar a situação da rede')
      if (!data) return null
      // Um para um (a PK de tenant_subscriptions é o tenant_id): objeto, ou nulo.
      const sub = (Array.isArray(data.tenant_subscriptions) ? data.tenant_subscriptions[0] : data.tenant_subscriptions) as { recursos: unknown; adicionais: unknown } | null
      const recursos = comOCopilotDoTeste(
        recursosEfetivos(lerRecursos(sub?.recursos ?? null), lerAdicionais(sub?.adicionais ?? null)), data.plan_status ?? null)
      const excede = await ler(createAdminClient().rpc('rede_excedente_do_plano', { p_tenant: tenantId }),
        'conferir o que passa do plano') as ExcedenteDaRede | null
      return { id: data.id, nome: data.name, ativa: data.is_active !== false, planStatus: data.plan_status ?? null, recursos, excede: excede ?? {} }
    },
    [`rede-${tenantId}`],
    { revalidate: 60, tags: [tagDaRede(tenantId)] },
  )()
}

/** A rede de um cliente final (o JWT dele não leva `tenant_id`). Não muda. */
export function getCachedRedeDoCliente(clientId: string) {
  return unstable_cache(
    async (): Promise<string | null> => {
      const data = await ler(createAdminClient().from('clients').select('tenant_id').eq('id', clientId).maybeSingle(),
        'buscar a rede do cliente')
      return (data?.tenant_id as string | undefined) ?? null
    },
    [`cliente-rede-${clientId}`],
    { revalidate: 86_400 },
  )()
}

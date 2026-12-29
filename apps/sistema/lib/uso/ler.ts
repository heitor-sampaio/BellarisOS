import 'server-only'
import { unstable_cache } from 'next/cache'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { FUNCIONALIDADES, lerRecursos, temFuncionalidade, type ChaveDeFuncionalidade } from '@estetica-os/nucleo/lib/planos/recursos'
import { lerAdicionais, recursosEfetivos } from '@estetica-os/nucleo/lib/planos/adicionais'
import { comOCopilotDoTeste } from '@estetica-os/nucleo/lib/planos/copilot-no-teste'
import { FUNCIONALIDADES_DE_USO, regrasDeUso } from '@estetica-os/nucleo/lib/uso/catalogo'
import { resumoDoUso, type LinhaDeUso, type UsoDaFuncionalidade } from './resumo'

export const PERIODOS = [{ key: '30', label: '30 dias' }, { key: '90', label: '90 dias' }]
export const TAG_DO_USO = 'uso-das-funcionalidades'

export interface UsoLido { funcionalidades: UsoDaFuncionalidade[]; contaDesde: string | null; calculadoEm: string }
/** O que o endereço pede; `?teste=1&grupo=` conta só as redes do E2E (`private.rede_do_relatorio`). */
export interface PedidoDeUso { periodo?: string; area?: string; teste?: string; grupo?: string }

const diaEmSP = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const DO_PLANO = new Set<string>(FUNCIONALIDADES.map(f => f.chave))
type PlanoDaRede = { recursos: unknown; adicionais: unknown }
type RedeComPlano = { id: string; name: string; plan_status: string | null; tenant_subscriptions: PlanoDaRede | PlanoDaRede[] | null }

/** O que a rede tem: o plano e os adicionais dela, como o app da rede os lê. */
function oQueTem(r: RedeComPlano): string[] {
  // Um para um: o PostgREST devolve o objeto, os tipos dizem lista.
  const s = Array.isArray(r.tenant_subscriptions) ? r.tenant_subscriptions[0] : r.tenant_subscriptions
  const recursos = comOCopilotDoTeste(recursosEfetivos(lerRecursos(s?.recursos ?? null), lerAdicionais(s?.adicionais ?? null)), r.plan_status)
  return FUNCIONALIDADES_DE_USO.map(f => f.chave).filter(c => !DO_PLANO.has(c) || temFuncionalidade(recursos, c as ChaveDeFuncionalidade))
}

async function calcular(dias: number, teste: boolean, grupo: string | null): Promise<UsoLido> {
  const admin = createAdminClient()
  const agora = new Date()
  const [uso, redes] = await Promise.all([
    ler(admin.rpc('plataforma_uso', {
      p_desde: diaEmSP(new Date(agora.getTime() - (dias - 1) * 86_400_000)), p_regras: regrasDeUso(), p_somente_teste: teste, p_grupo: grupo,
    }), 'calcular o uso') as Promise<{ desde: string | null; linhas: LinhaDeUso[] }>,
    lerTodas<RedeComPlano>((de, ate) => admin.from('tenants')
      .select('id, name, plan_status, tenant_subscriptions(recursos, adicionais)').order('id').range(de, ate), 'carregar as redes'),
  ])
  return {
    funcionalidades: resumoDoUso(uso.linhas, redes.map(r => ({ id: r.id, nome: r.name, tem: oQueTem(r) })), diaEmSP(agora), uso.desde),
    contaDesde: uso.desde, calculadoEm: agora.toISOString(),
  }
}

/** O uso no período, guardado por uma hora (a conta lê a Auditoria inteira do período). */
export function lerUso(p: PedidoDeUso): Promise<UsoLido> {
  const dias = p.periodo === '90' ? 90 : 30
  if (p.teste === '1') return calcular(dias, true, p.grupo ?? null)
  return unstable_cache(() => calcular(dias, false, null), ['uso', String(dias)], { revalidate: 3600, tags: [TAG_DO_USO] })()
}

/** Os filtros que seguem de uma tela à outra. */
export function filtrosDoUso(p: PedidoDeUso): Record<string, string> {
  return Object.fromEntries(Object.entries({ periodo: p.periodo === '90' ? '90' : undefined, teste: p.teste, grupo: p.grupo })
    .filter((e): e is [string, string] => typeof e[1] === 'string'))
}

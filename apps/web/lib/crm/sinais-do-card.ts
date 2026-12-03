import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { lerEmLotes } from '@/lib/auditoria/em-lotes'
import { fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'

/**
 * O que o card diz da cliente ligada (A18 da 7ª simulação, 2026-11-05): o
 * próximo agendamento ("Agendado 06/11 10:30") e a última compra (o pacote
 * vendido — não o trazido de fora —, o pré-pago, ou o plano no primeiro
 * recebimento: "Uma coisa só foi vendida se foi paga.", o Heitor, 18/11), para
 * o card SUGERIR levar a oportunidade a Ganho. Nenhum card anda sozinho
 * (crm-05, princípio 6): quem move é a pessoa. Uma ida ao banco para a lista
 * toda (`crm_sinais_do_quadro`, a lista no corpo da rpc).
 */
export interface SinaisDaCliente {
  proximoAgendamento: string | null; compraEm: string | null; compra: string | null
  /** O vendido da última compra (A4 da 11ª): o card diz o vendido, não o de interesse. */
  compraValor: number | null
  /**
   * O fuso da unidade do próximo agendamento (revisão da A3 da 65ª; FU-02,
   * FU-04): o card diz a hora no relógio dela, e o nome dele quando não é o da
   * tela. Nulo (ou ausente) sem agendamento.
   */
  proximoAgendamentoFuso?: string | null
}

export async function sinaisDasClientes(tenantId: string, clientIds: string[]): Promise<Map<string, SinaisDaCliente>> {
  const ids = [...new Set(clientIds.filter(Boolean))]
  if (!ids.length) return new Map()
  const linhas = await ler(createAdminClient().rpc('crm_sinais_do_quadro', { p_tenant: tenantId, p_clientes: ids }),
    'ler o agendamento e a compra das clientes do quadro') as { client_id: string; proximo_agendamento: string | null; compra_em: string | null; compra: string | null; compra_valor: number | string | null }[] | null
  const fusos = await fusosDosProximos(tenantId, (linhas ?? []).filter(l => l.proximo_agendamento))
  return new Map((linhas ?? []).map(l => [l.client_id, {
    proximoAgendamento: l.proximo_agendamento, compraEm: l.compra_em, compra: l.compra,
    compraValor: l.compra_valor == null ? null : Number(l.compra_valor),
    proximoAgendamentoFuso: fusos.get(l.client_id) ?? null,
  }]))
}

/**
 * A unidade de cada próximo agendamento, e o fuso dela (o cache das unidades
 * da rede). `crm_sinais_do_quadro` devolve só o instante; uma leitura a mais,
 * em lotes (a lista vai na URL), pelas clientes e pelos instantes, na rede.
 */
async function fusosDosProximos(
  tenantId: string, comProximo: { client_id: string; proximo_agendamento: string | null }[],
): Promise<Map<string, string>> {
  if (!comProximo.length) return new Map()
  const quando = new Map(comProximo.map(l => [l.client_id, new Date(l.proximo_agendamento!).getTime()]))
  const admin = createAdminClient()
  const ags = await lerEmLotes(comProximo.map(l => l.client_id), lote => admin.from('appointments')
    .select('client_id, branch_id, scheduled_at, branches!inner(tenant_id)')
    .eq('branches.tenant_id', tenantId)
    .in('client_id', lote)
    .in('scheduled_at', lote.map(c => new Date(quando.get(c)!).toISOString())),
    'ler a unidade do próximo agendamento das clientes do quadro') as { client_id: string; branch_id: string | null; scheduled_at: string }[]
  const unidade = new Map<string, string>()
  for (const a of ags) {
    if (a.branch_id && new Date(a.scheduled_at).getTime() === quando.get(a.client_id)) unidade.set(a.client_id, a.branch_id)
  }
  const fusos = new Map<string, string>()
  for (const [cliente, branchId] of unidade) fusos.set(cliente, await fusoDaUnidade(tenantId, branchId))
  return fusos
}

/** Sugere o Ganho quando a cliente comprou DEPOIS de a oportunidade nascer, e ela segue aberta. */
export function sugereGanho(lead: { created_at: string }, sinais: SinaisDaCliente | undefined, aberta: boolean): boolean {
  return aberta && !!sinais?.compraEm && new Date(sinais.compraEm).getTime() >= new Date(lead.created_at).getTime()
}

/**
 * O que o card diz da compra (D2 da 30ª; crm-inbox:OP-30, "o card da cliente
 * que comprou mostra o valor VENDIDO"): aberto, a sugestão "Comprou X…" e o
 * vendido; GANHO, só o vendido — o card fechado voltava ao preço do
 * procedimento de interesse, porque o vendido dependia da sugestão. Perdido,
 * nada: a compra não foi desta oportunidade (decisão do Claude, 25/11). Uma
 * função só para as duas páginas do quadro.
 */
export function compraNoCard(
  lead: { created_at: string }, sinais: SinaisDaCliente | undefined, desfecho: string | null | undefined,
): { compra: string | null; compraValor: number | null } {
  const depois = sugereGanho(lead, sinais, true)
  return {
    compra:      depois && desfecho === 'OPEN' ? sinais!.compra : null,
    compraValor: depois && (desfecho === 'OPEN' || desfecho === 'WON') ? sinais!.compraValor : null,
  }
}

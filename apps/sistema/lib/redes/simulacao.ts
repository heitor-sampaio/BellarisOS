/**
 * A rede de simulação ([sim]) fica fora de todo número (o Heitor, 02/12/2026:
 * "só não conta para as metricas"; no banco, `private.rede_do_relatorio`) e, desde
 * 28/12, também das listas ("pode esconder as simulações"): o botão "Mostrar
 * simulações" (`?sim=1`) a traz de volta.
 */
export function ehSimulacao(nome: string | null | undefined): boolean {
  return (nome ?? '').startsWith('[sim]')
}

/** Se a rede entra na lista: a [sim] com `?sim=1`, a do E2E ([e2e]) com `?teste=1`. */
export function apareceNaLista(nome: string, filtros: { sim?: string; teste?: string }): boolean {
  if (ehSimulacao(nome)) return filtros.sim === '1'
  if (nome.startsWith('[e2e]')) return filtros.teste === '1'
  return true
}

/** Quantas redes assinam cada plano: número, então sem as de simulação. */
export function redesPorPlano(assinaturas: { plan_id: string | null; tenants: { name: string } | null }[]): Map<string, number> {
  const quantas = new Map<string, number>()
  for (const { plan_id, tenants } of assinaturas) {
    if (plan_id && !ehSimulacao(tenants?.name)) quantas.set(plan_id, (quantas.get(plan_id) ?? 0) + 1)
  }
  return quantas
}

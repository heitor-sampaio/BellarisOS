import type { LancamentoDoPlano } from '@/lib/metrics/plano'

/**
 * As linhas do dinheiro do plano fechado (J-42; DP-03). A14 da 44ª (EX-08,
 * princípio 3): o pagamento estornado aparece no resumo do plano, com a marca
 * da aba Financeiro da ficha ("Estornado"), logo antes da parcela que voltou a
 * receber (a mesma parcela); sem ela (a venda cancelada não reabre), no fim.
 * Puro.
 */
export function linhasDoResumoDoPlano(lancamentos: LancamentoDoPlano[], estornados: LancamentoDoPlano[] = []): LancamentoDoPlano[] {
  const mesma = (a: LancamentoDoPlano, b: LancamentoDoPlano) =>
    a.parcelaNumero === b.parcelaNumero && a.parcelaTotal === b.parcelaTotal && (a.descricao ?? '') === (b.descricao ?? '')
  const antes = new Map<string, LancamentoDoPlano[]>()
  const noFim: LancamentoDoPlano[] = []
  for (const e of estornados) {
    const alvo = lancamentos.find(l => !l.pago && mesma(l, e)) ?? lancamentos.find(l => mesma(l, e))
    if (alvo) antes.set(alvo.id, [...(antes.get(alvo.id) ?? []), e])
    else noFim.push(e)
  }
  return [...lancamentos.flatMap(l => [...(antes.get(l.id) ?? []), l]), ...noFim]
}

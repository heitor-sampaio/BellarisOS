/**
 * A rede de simulação ([sim]) aparece em toda lista do sistema, mas fica fora
 * de todo número (o Heitor, 02/12/2026: "não tira as redes de teste em nada,
 * só não conta para as metricas"). No banco, a mesma regra é
 * `private.rede_do_relatorio` (Relatórios e Painel).
 */
export function ehSimulacao(nome: string | null | undefined): boolean {
  return (nome ?? '').startsWith('[sim]')
}

/**
 * A rede assina, troca de plano e cancela sozinha (desenho de 2026-12-09).
 * O app da rede manda o PEDIDO ao sistema (`/api/interno/assinatura`); o
 * sistema grava pelo banco (`assinatura_rede_pedir`) e fala com o Asaas. O
 * pedido nunca leva valor: o valor sai do banco.
 */
export type PedidoDaRede =
  | { acao: 'plano'; planoId: string; documento?: string }
  | { acao: 'adicional'; chave: string; quantidade: number }
  | { acao: 'cancelar'; motivo: string }
  | { acao: 'desfazer' }

/** O que `assinatura_rede_simular` devolve, em camelCase: o que a tela mostra antes de confirmar. */
export interface SimulacaoDoPedido {
  tipo: 'escolha' | 'sobe' | 'desce' | 'igual' | 'cancela' | 'desfaz'
  totalAtual: number
  totalNovo: number
  proporcionalCentavos: number
  /** Quando a mudança vale (ISO); null = já. */
  valeEm: string | null
  /** O que a rede perde com a mudança ("O desconto de 20% … acaba com a troca."). */
  perde: string[]
  /** O motivo da recusa; null = pode. */
  recusa: string | null
  /** O fim do ciclo pago (AAAA-MM-DD): o dia da próxima mensalidade. null = sem mês pago. */
  cicloFim: string | null
  /** Os dias que o proporcional cobra (os que faltam no ciclo pago); null = sem mês pago. */
  dias: number | null
}

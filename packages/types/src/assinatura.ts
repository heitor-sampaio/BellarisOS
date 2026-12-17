/**
 * A rede assina, troca de plano e cancela sozinha (desenho de 2026-12-09).
 * O app da rede manda o PEDIDO ao sistema (`/api/interno/assinatura`); o
 * sistema grava pelo banco (`assinatura_rede_pedir`) e fala com o Asaas. O
 * pedido nunca leva valor: o valor sai do banco.
 */
export type PedidoDaRede =
  | { acao: 'plano'; planoId: string; documento?: string; escolha?: EscolhaDoPlano }
  | { acao: 'adicional'; chave: string; quantidade: number }
  | { acao: 'cancelar'; motivo: string }
  | { acao: 'desfazer' }

/** O que passa do limite de um plano: os ATIVOS e o limite, por tipo (o que não passa não vem). */
export type ExcedenteDoPlano = Partial<Record<'unidades' | 'membros' | 'whatsapp', { ativos: number; limite: number }>>

/** O repasse de quem é desativado (H6): os agendamentos, os cancelados e as oportunidades. */
export interface RepasseDoMembro {
  agendamentos: { id: string; para: string }[]
  cancelar: string[]
  oportunidades: { id: string; para: string | null }[]
}

/**
 * O plano com menos unidades, membros ou números do que a rede tem (R120 e
 * R122, o Heitor, 17/12): o que SAI (é desativado), escolhido pela Admin da
 * rede. Cada membro que sai leva o repasse dele (R122-3). `ator` é quem
 * escolheu: o app da rede o põe antes de mandar ao sistema.
 */
export interface EscolhaDoPlano {
  saem: { unidades: string[]; membros: { id: string; repasse?: RepasseDoMembro }[]; whatsapp: string[] }
  ator?: { id: string; nome: string }
}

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
  /** O que passa do plano novo (a tela pede a escolha do que fica); vazio = cabe. */
  excede?: ExcedenteDoPlano
  /** O fim do ciclo pago (AAAA-MM-DD): o dia da próxima mensalidade. null = sem mês pago. */
  cicloFim: string | null
  /** Os dias que o proporcional cobra (os que faltam no ciclo pago); null = sem mês pago. */
  dias: number | null
}

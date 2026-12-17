import type { ResumoDeDocumento } from './leitura'
import type { PagamentoDoPlano } from '@/lib/checkout/pagamento'
import { oQueFalta, faltaNoCadastro } from './o-que-falta'
import { textoDeQuemCompletaOCadastro } from '@/lib/equipe/textos-de-quem-pode'
import { FALTA_ASSINAR } from './situacao'

/**
 * Um documento do agendamento como a JANELA da agenda o mostra (A34 da 6ª
 * simulação): o título, a situação e se bloqueia (nada do conteúdo), e o que
 * quem está na janela faz dali. Puro: a action (`documentosDaJanela`) e o
 * teste usam o mesmo.
 */
export interface DocumentoDaJanela {
  id: string; titulo: string; situacao: string; bloqueia: boolean; assinado: boolean
  /**
   * Quem está na janela colhe daqui (A23 da 9ª simulação: o termo
   * que bloqueia não tinha caminho na janela — era Clientes → Documentos →
   * Colher assinatura). Só no que falta assinar, com o documento pronto.
   */
  podeColher: boolean
  /** A8 da 11ª: o link de assinatura também daqui (o documento pronto, PENDENTE). */
  podeEnviarLink: boolean
  /** Há um link valendo, até quando. */
  linkAte: string | null
  /**
   * A9 da 11ª: o que falta no cadastro, dito na janela ("Faltam dados do
   * cadastro: CPF") — só se via na tela do atendimento. Sem "Cliente · ".
   */
  faltando: string[]
  /** A ficha da cliente, para "Completar o cadastro" (quem edita Clientes). */
  clienteId: string | null
  podeCompletar: boolean
  /**
   * D3 da 46ª (DD-02): a quem não edita os Clientes, quem completa o cadastro
   * ("Quem tem os Clientes em Gerenciar completa o cadastro (…)"). Nulo: ou ela
   * completa, ou não falta dado do cadastro. A action põe os nomes.
   */
  quemCompleta: string | null
  /**
   * D4 da 43ª (DG-01: "Quem colhe a assinatura define o pagamento antes dela";
   * DQ-06: a janela é lugar de colher): o contrato do procedimento que espera o
   * pagamento combinado se define daqui, com o formulário da ficha.
   */
  podeDefinirPagamento: boolean
  /**
   * A6b da 46ª (DG-01: "O pagamento troca até a assinatura"): o combinado já
   * definido se troca daqui, como na ficha ("Trocar pagamento").
   */
  podeTrocarPagamento: boolean
  /** O preço do atendimento: sobre ele se dá o desconto do contrato. */
  valorDoAtendimento: number | null
  /** O combinado de antes (nulo: não combinado). */
  pagamento: { rotulo: string; valor: PagamentoDoPlano | null; desconto: number } | null
}

const SITUACAO: Record<string, string> = {
  ASSINADO: 'Assinado', DISPENSADO: 'Dispensado', PENDENTE: FALTA_ASSINAR, INCOMPLETO: 'Faltam dados do cadastro', A_GERAR: 'Em preparação',
}

const ABERTO = ['A_GERAR', 'INCOMPLETO', 'PENDENTE']

/**
 * A4 da 46ª (DE-15: "A tela mostra o motivo"): o dispensado diz por quê. O
 * motivo só chega a quem vê os documentos da cliente: a action o tira antes
 * (`semOMotivoSeNaoVe`; o Heitor, 17/12, fora da lista).
 */
function situacaoDe(d: ResumoDeDocumento): string {
  if (d.status === 'DISPENSADO' && d.motivo?.trim()) return `Dispensado — ${d.motivo.trim()}`
  return SITUACAO[d.status] ?? d.status
}

export function documentoNaJanela(d: ResumoDeDocumento, quem: { colhe: boolean; completa: boolean; clienteId: string | null }): DocumentoDaJanela {
  const faltando = d.status === 'INCOMPLETO' ? oQueFalta(d.faltando) : []
  return {
    id: d.id, titulo: d.titulo,
    situacao: faltando.length ? `Faltam dados: ${faltando.join(', ')}` : situacaoDe(d),
    bloqueia: d.exigencia === 'BLOQUEIA', assinado: d.status === 'ASSINADO' || d.status === 'DISPENSADO',
    podeColher: quem.colhe && (d.status === 'PENDENTE' || d.status === 'A_GERAR'),
    podeEnviarLink: quem.colhe && d.status === 'PENDENTE',
    linkAte: d.linkAte,
    faltando,
    clienteId: quem.clienteId,
    podeCompletar: quem.completa && faltaNoCadastro(faltando),
    quemCompleta: !quem.completa && faltaNoCadastro(faltando) ? textoDeQuemCompletaOCadastro(null) : null,
    podeDefinirPagamento: quem.colhe && d.pedePagamento && !d.pagamento && ABERTO.includes(d.status),
    podeTrocarPagamento: quem.colhe && d.pedePagamento && !!d.pagamento && ABERTO.includes(d.status),
    valorDoAtendimento: d.valorDoAtendimento,
    pagamento: d.pagamento ? { rotulo: d.pagamento.rotulo, valor: d.pagamento.valor, desconto: d.pagamento.desconto } : null,
  }
}

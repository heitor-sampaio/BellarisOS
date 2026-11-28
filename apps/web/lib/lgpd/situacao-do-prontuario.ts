/**
 * O que o pacote da LGPD diz do prontuário quando ele NÃO vai junto.
 *
 * Até 2026-10-20 era sempre "Não incluído nesta solicitação" — inclusive para
 * quem pediu e estava esperando a clínica liberar (a simulação de um dia de
 * clínica achou). São três situações diferentes, e a pessoa precisa saber em
 * qual está. Aprovar refaz o pacote, já com o prontuário.
 */
export type SituacaoDoProntuario = 'not_requested' | 'pending' | 'denied' | string | null

/**
 * O que o prontuário do pacote leva DE FATO (A35 da 26ª, princípio 3): as
 * respostas da ficha de saúde e o registro de cada atendimento
 * (`prontuarioLegivel`, `lib/lgpd/export.ts`). A caixa do app dizia "termos
 * assinados" (vão SEMPRE, na parte geral) e o Liberar, "as fotos" (vai só
 * quantas foram, não o arquivo). Um texto só para a caixa, o Liberar e o PDF.
 */
export const CONTEUDO_DO_PRONTUARIO =
  'a ficha de saúde respondida e o registro de cada atendimento (evolução, ficha de atendimento, dores, intercorrências, insumos e anotações)'

/** Cada pedido diz o que é (A34 da 26ª, princípio 7). */
export function oQueOPedidoLeva(incluiProntuario: boolean): string {
  return incluiProntuario ? 'com o prontuário' : 'sem o prontuário'
}

/** Quem gerou o pacote: a equipe, pela ficha (LG-10), e não um pedido da cliente. */
export interface OrigemDoPacote { pelaEquipe?: boolean }

export function textoDoProntuarioForaDoPacote(situacao: SituacaoDoProntuario, o: OrigemDoPacote = {}): { json: string; pdf: string[] } {
  if (situacao === 'pending') {
    return {
      json: 'Pedido — em análise pela equipe. Quando ela liberar, um pacote novo é preparado com o prontuário.',
      pdf: [
        `Você pediu também o prontuário (${CONTEUDO_DO_PRONTUARIO}), e o pedido está em análise pela equipe. Quando ela liberar, um pacote novo é preparado já com ele.`,
      ],
    }
  }
  if (situacao === 'denied') {
    return {
      json: 'Pedido — a equipe não liberou o prontuário nesta solicitação.',
      pdf: [
        'Você pediu também o prontuário, e a equipe não o liberou nesta',
        'solicitação. Para saber o motivo, procure a unidade onde você é atendido.',
      ],
    }
  }
  // D10 da 35ª (LG-07, LG-10): a equipe gerou o pacote pela ficha sem o
  // prontuário — a cliente não pediu nada, e "faça um novo pedido" não cabe.
  if (o.pelaEquipe) {
    return {
      json: 'Não incluído: o pacote foi gerado pela equipe sem o prontuário.',
      pdf: [`Este pacote foi gerado pela equipe sem o prontuário (${CONTEUDO_DO_PRONTUARIO}).`],
    }
  }
  // D18 da 31ª (LG-07: o pacote diz por quê): não pedido é escolha da pessoa,
  // e o caminho de pedir é o app — "procure a unidade" parecia falta da rede.
  return {
    json: 'Não incluído nesta solicitação.',
    pdf: [
      `Você não pediu o prontuário (${CONTEUDO_DO_PRONTUARIO}) nesta solicitação, por isso ele não faz parte deste pacote. Para recebê-lo, faça um novo pedido no app, em Perfil, marcando “Incluir também meu prontuário”.`,
    ],
  }
}

/**
 * A situação do prontuário NO PEDIDO, por extenso (A56 da 8ª simulação,
 * 2026-11-06): com "Incluir prontuário" marcado, o JSON dizia só
 * `incluiProntuario: false` antes da liberação, e o pedido parecia ignorado.
 * Vai ao lado do `incluiProntuario` em `solicitacao` (`lib/lgpd/export.ts`).
 */
/** O porquê do prontuário fora do pedido negado — o mesmo no pacote e no app (LG-07). */
const NAO_LIBERADO = 'não liberado pela equipe'

export function prontuarioNaSolicitacao(situacao: SituacaoDoProntuario, incluido: boolean, o: OrigemDoPacote = {}): string {
  if (incluido || situacao === 'approved') return 'pedido — liberado e incluído neste pacote'
  if (situacao === 'pending') return 'pedido — pendente de liberação pela equipe'
  if (situacao === 'denied') return `pedido — ${NAO_LIBERADO}`
  return o.pelaEquipe ? 'gerado pela equipe sem o prontuário' : 'não pedido'
}

/**
 * O rótulo do prontuário no pedido, no app da cliente (LG-07): o negado dizia
 * só "Prontuário não incluído", e o pacote dizia por quê. Nulo = o pedido não
 * levava o prontuário.
 */
export function rotuloDoProntuarioNoApp(situacao: SituacaoDoProntuario): string | null {
  if (situacao === 'pending') return 'Prontuário em análise'
  if (situacao === 'approved') return 'Prontuário incluído'
  if (situacao === 'denied') return `Prontuário ${NAO_LIBERADO}`
  return null
}

/**
 * A situação do pedido na aba LGPD da equipe (A15 da 27ª simulação, princípio
 * 3): o pacote geral pronto com o prontuário pedido e à espera da liberação
 * dizia "Entregue", ao lado de "Prontuário a liberar" — o que a cliente pediu
 * ainda não foi todo. É "Parte geral entregue", como o app diz "Parte geral
 * pronta"; liberado, o pacote é refeito (e volta a "Em preparo").
 */
export function situacaoDoPedidoNaAba(status: string, medicalStatus: SituacaoDoProntuario): { label: string; tom: 'ok' | 'warn' | 'perigo' } {
  if (status === 'failed') return { label: 'Falhou', tom: 'perigo' }
  if (status !== 'completed') return { label: 'Em preparo', tom: 'warn' }
  if (medicalStatus === 'pending') return { label: 'Parte geral entregue', tom: 'warn' }
  return { label: 'Entregue', tom: 'ok' }
}

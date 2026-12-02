/**
 * O vocabulário da tela de Documentos (2026-10-14), sem nada de servidor: a
 * situação de um documento emitido, os envios e os passos da trilha.
 *
 * A situação é calculada no banco (`documentos_emitidos`, migration
 * `20261014000002`): o status do documento mais a trilha de envios.
 */

export const SITUACOES = ['FALTAM_DADOS', 'A_ENVIAR', 'ENVIADO', 'ASSINADO', 'DISPENSADO', 'CANCELADO', 'SUBSTITUIDO'] as const
export type SituacaoDoDocumento = typeof SITUACOES[number]

export const ROTULO_DA_SITUACAO: Record<SituacaoDoDocumento, string> = {
  FALTAM_DADOS: 'Faltam dados',
  A_ENVIAR:     'A enviar',
  ENVIADO:      'Enviado',
  ASSINADO:     'Assinado',
  DISPENSADO:   'Dispensado',
  CANCELADO:    'Cancelado',
  SUBSTITUIDO:  'Substituído',
}

/**
 * O documento por assinar tem UM nome em toda tela da equipe: "Falta assinar"
 * (o da janela da agenda — DQ-07, DE-15), com "· bloqueia o início" no que
 * bloqueia. A11 da 58ª (princípios 3 e 7; decisão do Claude, 01/12): eram "A
 * enviar" na tela Documentos, "Para assinar" na ficha e "Falta assinar" na janela.
 */
export const FALTA_ASSINAR = 'Falta assinar'
export const textoDoQueFaltaAssinar = (bloqueia: boolean): string =>
  bloqueia ? `${FALTA_ASSINAR} · bloqueia o início` : FALTA_ASSINAR

/** A situação na LINHA da tela Documentos: o que falta assinar diz depois se já foi mandado. */
export function rotuloDaSituacaoNaLinha(s: SituacaoDoDocumento): string {
  if (s === 'A_ENVIAR') return `${FALTA_ASSINAR} · a enviar`
  if (s === 'ENVIADO') return `${FALTA_ASSINAR} · enviado`
  return ROTULO_DA_SITUACAO[s]
}

export const ehSituacao = (v: unknown): v is SituacaoDoDocumento =>
  typeof v === 'string' && (SITUACOES as readonly string[]).includes(v)

export const TIPOS_DE_DOCUMENTO = ['TERMO', 'CONTRATO', 'CONTRATO_PLANO', 'CONTRATO_PACOTE', 'DOCUMENTO'] as const
export type TipoDeDocumento = typeof TIPOS_DE_DOCUMENTO[number]
export const ROTULO_DO_TIPO_DE_DOCUMENTO: Record<TipoDeDocumento, string> = {
  TERMO: 'Termo', CONTRATO: 'Contrato', CONTRATO_PLANO: 'Contrato de plano',
  CONTRATO_PACOTE: 'Contrato de pacote', DOCUMENTO: 'Documento',
}
export const ehTipoDeDocumento = (v: unknown): v is TipoDeDocumento =>
  typeof v === 'string' && (TIPOS_DE_DOCUMENTO as readonly string[]).includes(v)

/** Por onde o documento foi mandado ao cliente (o envio mais recente). */
export const ROTULO_DO_ENVIO: Record<string, string> = {
  LINK_GERADO:           'Link',
  LINK_ENVIADO_CONVERSA: 'WhatsApp',
  NOTIFICADO_PORTAL:     'Portal',
}

/** Onde foi assinado. */
export const ROTULO_DO_CANAL: Record<string, string> = {
  CLINICA: 'na tela', PORTAL: 'pelo portal', LINK: 'por link', PAPEL: 'no papel',
}

/** Cada passo da trilha (`issued_document_events.kind`) — a tela e o PDF. */
export const ROTULO_DO_EVENTO: Record<string, string> = {
  EMITIDO: 'Emitido', GERADO: 'Texto montado', INCOMPLETO: 'Faltam dados', VISUALIZADO: 'Aberto pelo cliente',
  LINK_GERADO: 'Link de assinatura gerado', LINK_REVOGADO: 'Link de assinatura revogado',
  LINK_ENVIADO_CONVERSA: 'Link enviado pela conversa do WhatsApp', NOTIFICADO_PORTAL: 'Pedido de assinatura no portal',
  IDENTIDADE_OK: 'Identidade conferida', IDENTIDADE_FALHOU: 'Identidade recusada',
  ASSINADO: 'Assinado', DISPENSADO: 'Dispensado', CANCELADO: 'Cancelado', SUBSTITUIDO: 'Substituído', PDF_GERADO: 'PDF gerado',
}

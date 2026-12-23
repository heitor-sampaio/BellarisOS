/**
 * A campanha por WhatsApp (o Heitor, 23/12; desenho em
 * docs/superpowers/specs/2026-12-23-campanha-whatsapp-design.md).
 */
export type CanalDaCampanha = 'in_app' | 'whatsapp'

export interface ModeloDaCampanha { templateId: string; valores: Record<string, string>; imagem: string | null }

export type MensagemDaCampanha =
  | { tipo: 'texto'; texto: string; imagem: string | null; foraDaJanela: ModeloDaCampanha | null }
  | { tipo: 'modelo'; modelo: ModeloDaCampanha }

/** O que a campanha guarda em `notification_campaigns.whatsapp`, e a rodada copia ao sair. */
export interface ConfigDoWhatsapp {
  numeroId:     string
  mensagem:     MensagemDaCampanha
  /** Segundos entre um envio e outro. Iguais = ritmo fixo. */
  intervaloMin: number
  intervaloMax: number
  /** 'HH:MM', no relógio da rede. */
  horaInicio:   string
  horaFim:      string
  maxPorDia:    number | null
  quemRecebe:   'nao_saiu' | 'aceitou'
}

export type SituacaoDaRodada = 'NA_FILA' | 'ENVIANDO' | 'PAUSADA' | 'CONCLUIDA' | 'CANCELADA'
export type SituacaoDoDestinatario = 'FILA' | 'ENVIANDO' | 'ENVIADA' | 'FALHOU' | 'PULADA' | 'INCERTA' | 'CANCELADA'
export type MotivoDePular =
  | 'sem_telefone' | 'saiu' | 'sem_consentimento' | 'celular_repetido' | 'outra_ficha' | 'inativa' | 'fora_da_janela'

/** Uma cliente do público, como `campanha_classificar` a devolve. */
export interface Classificada {
  client_id:     string
  telefone:      string | null
  chave:         string | null
  motivo:        MotivoDePular | null
  janela_aberta: boolean
}

export { formatBRL, formatDate, formatDateTime, formatTime, formatPercent, maskCPF, maskPhone, digitosNacionais, maskPhoneDigitando, maskTelefoneDigitando, temDigitosDeMais, passaDaMascaraDoTelefone, maskCNPJ, maskCNPJDigitando, maskCPFouCNPJDigitando, maskCEPDigitando, parseDinheiro, parseDecimal, DINHEIRO_INVALIDO, NUMERO_INVALIDO, formatDinheiroCampo, formatDia, idadeEm } from './format'
export { cpfValido, telefoneNacional, telefoneInternacional, telefoneDoCadastro, documentoEstrangeiro, TIPOS_DE_DOCUMENTO, type TipoDeDocumento } from './validacao'
export { iniciaisDoNome } from './iniciais'
export {
  LEAD_SOURCES,
  LEAD_SOURCE_KEYS,
  sourceStyle,
  deriveLeadSource,
  resolveLeadSource,
  mergeTags,
  type LeadSource,
  type LeadSourceDef,
  type LeadSourceStyle,
  type AttributionInput,
  type InboundReferralAttribution,
  type DerivedSource,
  type ResolvedSource,
} from './lead-source'
export {
  AWAITING_THRESHOLDS,
  STALE_THRESHOLDS,
  AGING_STYLE,
  secondsSince,
  agingLevel,
  formatDurationShort,
  haQuanto,
  formatDurationLong,
  type AgingLevel,
  type AgingThresholds,
} from './crm-metrics'

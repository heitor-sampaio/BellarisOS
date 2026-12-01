import { formatDateTime } from '@estetica-os/utils'
import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'

/**
 * O "gerado em" do pacote da LGPD (FU-05: o pacote é da rede, no fuso da rede).
 * Fora de Brasília diz o relógio, como a tela (FU-04): "gerado em 01/12/2026
 * 10:05 (horário de Porto Velho)". Decisão do Claude, 01/12 (54ª, Decisão D2).
 */
export function geradoEmDoPacote(agora: Date, fuso: string): string {
  const relogio = fusoValido(fuso) !== FUSO_PADRAO ? ` (${nomeDoFuso(fuso)})` : ''
  return `gerado em ${formatDateTime(agora, fuso)}${relogio}`
}

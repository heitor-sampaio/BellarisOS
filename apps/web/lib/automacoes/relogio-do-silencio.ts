import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'

/**
 * De que relógio é o silêncio da automação (EV-04 e EV-06; D4 da 52ª,
 * decisão do Claude, 30/11): o silêncio vale no relógio da unidade da
 * mensagem, e a tela diz qual é — "horário de Manaus". Recebe o fuso das
 * unidades ativas da rede: um só, o nome dele; nenhum, o de Brasília (o
 * padrão); fusos diferentes, "horário de cada unidade".
 */
export function relogioDoSilencio(fusos: readonly (string | null | undefined)[]): string {
  const validos = new Set(fusos.map(fusoValido))
  if (validos.size > 1) return 'horário de cada unidade'
  return nomeDoFuso(validos.size ? [...validos][0]! : FUSO_PADRAO)
}

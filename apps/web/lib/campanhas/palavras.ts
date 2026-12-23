const SAIR = new Set(['parar', 'pare', 'sair', 'stop', 'descadastrar'])
const ACEITAR = 'quero receber'

/**
 * A palavra que tira a cliente das campanhas ou a devolve: a mensagem INTEIRA,
 * sem acento, caixa nem pontuação. "Cancelar" fica de fora: pode ser o horário.
 */
export function lerPalavra(texto: string): 'sair' | 'aceitar' | null {
  const t = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return SAIR.has(t) ? 'sair' : t === ACEITAR ? 'aceitar' : null
}

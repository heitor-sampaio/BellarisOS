import { parseDinheiro } from '@estetica-os/utils'

/**
 * O preço do procedimento no campo (o Heitor, 17/12, fora da lista:
 * "Corrigir"). O campo de dinheiro tirava tudo que não fosse dígito, vírgula
 * ou ponto: "-5" virava "5" e gravava R$ 5,00, sem aviso. Negativo é
 * impossível (princípio 2): o sinal fica à vista, a tela recusa com a frase e
 * não envia, e o servidor recusa também.
 */
export const PRECO_NEGATIVO = 'O preço não pode ser negativo.'

/** O que cabe no campo enquanto se digita: dígitos, vírgula, ponto e o menos do começo. */
export function precoDigitado(v: string): string {
  const s = v.trim()
  const corpo = s.replace(/[^\d.,]/g, '')
  return /^(R\$\s*)?-/.test(s) ? `-${corpo}` : corpo
}

/** A recusa do preço negativo (o vazio e o zero valem: o procedimento gratuito). */
export function recusaDoPreco(texto: string): string | null {
  const n = parseDinheiro(texto.trim())
  return Number.isFinite(n) && n < 0 ? PRECO_NEGATIVO : null
}

import { describe, it, expect } from 'vitest'
import { efeitoDaFalha } from '@/lib/campanhas/falhas'

/** O que cada falha faz com a fila: do número, a cliente volta; dela, fica como falha. */
describe('o efeito da falha', () => {
  it.each([
    [190, 'pausar'], [131042, 'pausar'], [131048, 'pausar'], [132001, 'pausar'], [132015, 'pausar'], [132016, 'pausar'],
    [130429, 'esperar'], [131056, 'esperar'], [4, 'esperar'], [80007, 'esperar'],
    [131050, 'saiu'], [131026, 'cliente'], [131047, 'cliente'], [131049, 'cliente'], [999, 'cliente'], [null, 'cliente'],
  ] as const)('oficial, código %s: %s', (codigo, efeito) => { expect(efeitoDaFalha(codigo, 'x', true)).toBe(efeito) })

  it('no WhatsApp Web, a instância fora do ar pausa e o excesso espera', () => {
    expect(efeitoDaFalha(null, 'uazapi 503: WhatsApp disconnected', false)).toBe('pausar')
    expect(efeitoDaFalha(null, 'uazapi 401: Invalid token', false)).toBe('pausar')
    expect(efeitoDaFalha(null, 'uazapi 429: Too many requests', false)).toBe('esperar')
    expect(efeitoDaFalha(null, 'uazapi 500: the number is not on WhatsApp', false)).toBe('cliente')
  })
})

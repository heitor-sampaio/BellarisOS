import { describe, it, expect } from 'vitest'
import { linksDaClinica } from '@/lib/links'

/** O link do anúncio chega ao cadastro (o funil da aba "Em teste", o Heitor, 2026-12-24). */
describe('os links do site', () => {
  it('"Começar grátis" leva a origem; os outros links, não', () => {
    const l = linksDaClinica('?utm_source=google')
    expect(l.comecar).toMatch(/\/register\?utm_source=google$/)
    expect(l.entrar).toMatch(/\/login$/)
    expect(l.privacidade).toMatch(/\/privacidade$/)
  })
  it('sem origem, o link de sempre', () => {
    expect(linksDaClinica().comecar).toMatch(/\/register$/)
  })
})

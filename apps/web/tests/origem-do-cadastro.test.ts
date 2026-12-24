import { describe, it, expect } from 'vitest'
import { buscaParaOCadastro, origemDoCadastro, textoDaOrigem } from '@estetica-os/nucleo/lib/cadastro/origem'

/**
 * De qual anúncio veio quem se cadastrou (o funil da aba "Em teste", o Heitor,
 * 2026-12-24). O site leva os dados do link do anúncio até o /register, e o
 * cadastro os lê do endereço.
 */
const q = (s: string) => new URLSearchParams(s)

describe('o que o site leva ao cadastro', () => {
  it('leva só as marcas do anúncio, com o valor codificado', () => {
    expect(buscaParaOCadastro({ utm_source: 'google', utm_campaign: 'teste grátis', outra: 'x', gclid: 'abc' }, null))
      .toBe('?utm_source=google&utm_campaign=teste+gr%C3%A1tis&gclid=abc')
  })
  it('sem marca, leva de que site a pessoa veio; do próprio BellarisOS, nada', () => {
    expect(buscaParaOCadastro({}, 'https://www.instagram.com/p/123?x=1')).toBe('?veio_de=instagram.com')
    expect(buscaParaOCadastro({}, 'https://app.bellarisos.com/login')).toBe('')
    expect(buscaParaOCadastro({}, null)).toBe('')
    expect(buscaParaOCadastro({}, 'lixo')).toBe('')
  })
  it('marca repetida no link vale a primeira, e o valor enorme é cortado', () => {
    expect(buscaParaOCadastro({ utm_source: ['meta', 'x'] }, null)).toBe('?utm_source=meta')
    expect(buscaParaOCadastro({ gclid: 'a'.repeat(5000) }, null).length).toBeLessThan(600)
  })
})

describe('a origem lida no cadastro', () => {
  it('lê a campanha, o anúncio e o clique, sem guardar o código do clique', () => {
    const o = origemDoCadastro(q('utm_source=google&utm_medium=cpc&utm_campaign=Busca&utm_content=A1&utm_term=sistema&gclid=segredo'), null)
    expect(o).toEqual({ fonte: 'google', meio: 'cpc', campanha: 'Busca', anuncio: 'A1', termo: 'sistema', clique: 'google', veio_de: null })
    expect(JSON.stringify(o)).not.toContain('segredo')
  })
  it('sem utm, o clique diz a rede de anúncio, e o referrer diz o site', () => {
    expect(origemDoCadastro(q('gbraid=1'), null)?.clique).toBe('google')
    expect(origemDoCadastro(q('fbclid=1'), null)?.clique).toBe('meta')
    expect(origemDoCadastro(q('ttclid=1'), null)?.clique).toBe('tiktok')
    expect(origemDoCadastro(q('veio_de=instagram.com'), 'https://bellarisos.com/')?.veio_de).toBe('instagram.com')
    expect(origemDoCadastro(q(''), 'https://www.google.com/')?.veio_de).toBe('google.com')
  })
  it('sem nada, não há origem', () => {
    expect(origemDoCadastro(q(''), 'https://bellarisos.com/')).toBeNull()
    expect(origemDoCadastro(q('utm_source='), '')).toBeNull()
  })
})

describe('a origem na tela', () => {
  const nada = { fonte: null, meio: null, campanha: null, anuncio: null, termo: null, clique: null, veio_de: null }
  it('diz o anúncio e a campanha', () => {
    expect(textoDaOrigem({ ...nada, fonte: 'google', clique: 'google', campanha: 'Busca', anuncio: 'A1' })).toBe('Google Ads · Busca · A1')
    expect(textoDaOrigem({ ...nada, fonte: 'ig', meio: 'paid', campanha: 'Reels' })).toBe('Instagram · Reels')
  })
  it('o fbclid vem também no link comum: não diz anúncio', () => {
    expect(textoDaOrigem({ ...nada, clique: 'meta' })).toBe('Facebook ou Instagram')
  })
  it('fonte desconhecida aparece como veio; o site, pelo nome', () => {
    expect(textoDaOrigem({ ...nada, fonte: 'newsletter' })).toBe('newsletter')
    expect(textoDaOrigem({ ...nada, veio_de: 'blog.com' })).toBe('blog.com')
  })
  it('abriu sem link de origem nenhum: veio direto; sem registro, nada', () => {
    expect(textoDaOrigem(nada)).toBe('Direto')
    expect(textoDaOrigem(null)).toBeNull()
  })
})

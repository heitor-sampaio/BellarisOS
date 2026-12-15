import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UmSistema, EAinda } from '@/components/conteudo'

/**
 * Os Anúncios saíram do ar no sistema (o Heitor, 2026-12-14: "pode desabilitar
 * por hora, ainda nao estamos homologados"). No site, os cartões que falam dos
 * anúncios ficam onde estão, com o selo "Em breve" (o Heitor, 14/12: "No site,
 * adicione um 'Em breve' nos cartões que falam sobre os anúncios").
 */
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('os anúncios no site levam o "Em breve"', () => {
  it('o item "Anúncio ligado à venda", na frente de Marketing', () => {
    const html = renderToStaticMarkup(createElement(UmSistema))
    const item = html.match(/<li[^>]*>(?:(?!<\/li>)[\s\S])*Anúncio ligado à venda(?:(?!<\/li>)[\s\S])*<\/li>/)?.[0]
    expect(item, 'o item existe').toBeTruthy()
    expect(texto(item!)).toContain('Em breve')
  })

  it('o cartão "Anúncios", em "E ainda"', () => {
    const html = renderToStaticMarkup(createElement(EAinda))
    const cartao = html.split('class="site-item').find(c => /<h3[^>]*>Anúncios<\/h3>/.test(c))
    expect(cartao, 'o cartão existe').toBeTruthy()
    expect(texto(cartao!)).toContain('Em breve')
  })

  it('só eles: os outros cartões de "E ainda" seguem sem o selo', () => {
    const html = renderToStaticMarkup(createElement(EAinda))
    expect(texto(html).match(/Em breve/g)?.length).toBe(1)
  })
})

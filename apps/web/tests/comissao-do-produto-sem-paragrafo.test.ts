import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ComissaoNaVendaDaRede } from '@/components/branch/comissao-do-produto'

/**
 * A7 da 57ª simulação (princípio 7, o Heitor, 26/11: "isso não é ser
 * intuitivo, é ser explicativo e não isso que eu quero. Ser intuitivo é
 * justamente o contrario, ser facil de usar mesmo sem muitas explicações.").
 * Estoque → Novo produto com "Venda direta", na rede com "Uma regra sobre o
 * total": o bloco "Comissão na venda" era um parágrafo que explicava a tela.
 * Fica o rótulo, o valor que vale (curto) e o caminho para mudar ("Mudar",
 * para Configurações → Comissões e taxas). Nada some: o modo, o percentual e
 * o caminho continuam.
 */
const html = (geralPct: number | null) => renderToStaticMarkup(createElement(ComissaoNaVendaDaRede, { geralPct }))
const texto = (geralPct: number | null) => html(geralPct).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('a comissão na venda do produto, na regra sobre o total da rede', () => {
  it('sem comissão: o rótulo, o valor que vale e o "Mudar", sem o parágrafo', () => {
    const t = texto(null)
    expect(t).toBe('Comissão na venda Para todo produto, uma regra sobre o total: sem comissão hoje. Mudar')
    expect(t).not.toContain('A rede comissiona')
    expect(t).not.toContain('Para cada produto ter a sua')
  })

  it('com o percentual: o percentual do vendido', () => {
    expect(texto(5)).toBe('Comissão na venda Para todo produto, uma regra sobre o total: 5% do vendido. Mudar')
    expect(texto(2.5)).toContain('2,5% do vendido')
  })

  it('o "Mudar" leva a Configurações → Comissões e taxas, e o nome dele diz para onde', () => {
    const h = html(null)
    expect(h).toMatch(/<a [^>]*href="\/admin\/settings\?tab=comissoes"[^>]*>Mudar<\/a>/)
    expect(h).toMatch(/aria-label="Mudar em Configurações → Comissões e taxas"/)
  })
})

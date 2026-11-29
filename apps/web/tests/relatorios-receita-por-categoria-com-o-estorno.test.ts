import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { HBarChart } from '@/components/admin/reports-charts'

/**
 * D3 da 48ª simulação (RE-01, RE-06: o estorno conta no período em que foi
 * feito, "com a forma de pagamento e a categoria do pagamento que ele
 * estornou"; princípio 3). A rede estornou em novembro uma receita de outubro
 * da categoria "Outro" (R$ 500): a receita bruta de novembro é 2.160 − 500 =
 * 1.660. `metrics_relatorio` devolve "Serviços" 2.160 e "Outro" −500 (a soma
 * bate), mas o gráfico de barras tirava a linha negativa — os Relatórios
 * mostravam só Serviços, R$ 2,2 mil, ao lado da receita de R$ 1.660.
 */
const texto = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('a receita por categoria com o estorno de um mês anterior', () => {
  it('a categoria que ficou negativa aparece, com o valor', () => {
    const t = texto(createElement(HBarChart, {
      data: [{ name: 'Serviços', value: 2160 }, { name: 'Outro', value: -500 }],
    }))
    expect(t).toContain('Outro')
    expect(t).toMatch(/−\s?R\$\s500,00/)
  })

  it('só com a categoria negativa, ela aparece (não "sem dados")', () => {
    const t = texto(createElement(HBarChart, {
      data: [{ name: 'Outro', value: -500 }], emptyMsg: 'Sem categorias registradas.',
    }))
    expect(t).toContain('Outro')
    expect(t).not.toContain('Sem categorias registradas.')
  })

  it('sem negativo, nada muda', () => {
    const t = texto(createElement(HBarChart, { data: [], emptyMsg: 'Sem categorias registradas.' }))
    expect(t).toContain('Sem categorias registradas.')
  })
})

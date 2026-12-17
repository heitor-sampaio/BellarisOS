import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { destinoDaAbaPedida } from '@/lib/relatorios/aba-pedida'

/**
 * `?tab=funil` leva à aba do funil dos Relatórios (o Heitor, 17/12, fora da
 * lista: "Corrigir"). A aba se chama Oportunidades e a chave é `comercial`
 * (FO-04); o `funil` caía na primeira aba, com "Essa aba não existe".
 */
describe('?tab=funil', () => {
  const todas = ['overview', 'financeiro', 'vendas', 'comercial'] as const

  it('leva à aba Oportunidades, sem aviso, com o período, a unidade, as tags e o funil', () => {
    expect(destinoDaAbaPedida('/admin/reports', { tab: 'funil', period: '7d', unidade: 'b1', tags: 'VIP', funil: 'f1' }, todas))
      .toBe('/admin/reports?tab=comercial&period=7d&unidade=b1&tags=VIP&funil=f1')
    expect(destinoDaAbaPedida('/lavanda/reports', { tab: 'funil' }, todas)).toBe('/lavanda/reports?tab=comercial')
  })

  it('sem a aba Oportunidades na permissão, vai à primeira dela com o aviso de fora da permissão', () => {
    expect(destinoDaAbaPedida('/admin/reports', { tab: 'funil' }, ['vendas']))
      .toBe('/admin/reports?tab=vendas&aviso=aba-de-relatorio')
  })

  it('a página da rede manda o funil do endereço junto', () => {
    const src = readFileSync(join(__dirname, '..', 'app/admin/reports/page.tsx'), 'utf8')
    expect(src).toMatch(/destinoDaAbaPedida\('\/admin\/reports', \{[^}]*funil: rawFunil/)
  })
})

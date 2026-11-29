import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A2 da 48ª simulação (design.md, "Tabela com coluna de ações cabe no cartão",
 * a regra da A36 da 12ª): a 1440 px, a lista de Movimentações do Financeiro da
 * UNIDADE cortava a coluna de ações — a correção da 12ª foi só na tabela da
 * rede. A mesma regra na da unidade: o nome não faz a largura mínima da coluna
 * (`nowrap`), o limite de largura mora num elemento de dentro (o `maxWidth` de
 * um `td` a tabela ignora) e as ações quebram a linha.
 */
const tabela = readFileSync(join(__dirname, '..', 'components/branch/financial-table.tsx'), 'utf8')
const celula = (rotulo: string) => {
  const i = tabela.indexOf(`<td data-label="${rotulo}"`)
  return tabela.slice(i, tabela.indexOf('>', i) + 1)
}

describe('a lista de lançamentos da unidade cabe no cartão', () => {
  it('o nome da cliente quebra, com o limite dentro da célula', () => {
    expect(celula('Cliente')).not.toContain('nowrap')
    expect(celula('Cliente')).not.toContain('maxWidth')
    expect(tabela).toMatch(/data-cliente-do-lancamento[^>]*WebkitLineClamp: 2/)
  })
  it('a descrição tem o limite num elemento de dentro', () => {
    const i = tabela.indexOf('{/* Descrição */}')
    const td = tabela.slice(i, tabela.indexOf('>', tabela.indexOf('<td', i)) + 1)
    expect(td).not.toContain('maxWidth')
    expect(tabela).toMatch(/data-descricao-do-lancamento[^>]*maxWidth/)
  })
  it('as ações quebram a linha', () => {
    const i = tabela.indexOf('{/* Ações')
    const acoes = tabela.slice(i, i + 300)
    expect(acoes).toMatch(/flexWrap: 'wrap'/)
  })
})

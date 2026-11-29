import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Clicar no item do menu da tela em que a pessoa já está não fazia nada (A2 da
 * 46ª: a troca feita em outra aba não aparecia). Não era o Link do Next: o
 * `NavItem` engolia o clique no item ativo (`if (active && !isPending) return`)
 * — também numa tela de dentro dele (o detalhe de um agendamento, com a Agenda
 * ativa), de onde o menu não levava de volta à lista.
 *
 * Princípio 3 (o que a tela mostra é o que vale): no item da tela aberta, o
 * clique relê a tela pelo servidor (`router.refresh()`, que mantém o que está
 * na URL); numa tela de dentro dele, leva ao item. Decisão do Claude, 29/11.
 */
const fonte = readFileSync(path.join(__dirname, '..', 'components/shared/nav-item.tsx'), 'utf8')
const clique = fonte.slice(fonte.indexOf('function handleClick'), fonte.indexOf('// Expandido'))

describe('o item do menu da tela aberta', () => {
  it('não engole o clique', () => {
    expect(clique).not.toMatch(/if \(active && !isPending\) return/)
  })
  it('na própria tela, relê pelo servidor; numa tela de dentro dele, leva ao item', () => {
    expect(clique).toMatch(/pathname === href[\s\S]*router\.refresh\(\)/)
    expect(clique).toMatch(/router\.push\(href\)/)
  })
})

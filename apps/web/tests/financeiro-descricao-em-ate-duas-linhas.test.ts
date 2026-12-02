import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A8 da 62ª (design.md, "Tabela com coluna de ações cabe no cartão": o texto
 * longo quebra em até duas linhas, com `-webkit-line-clamp`). Nas Movimentações
 * da unidade, a 1440 px, a descrição partia a palavra no meio ("Drenage m") e a
 * linha ocupava várias alturas: o `overflowWrap: 'anywhere'` deixava a coluna
 * encolher até caber uma letra, e a descrição não tinha limite de linhas.
 */
const tabela = readFileSync(join(__dirname, '..', 'components/branch/financial-table.tsx'), 'utf8')
const i = tabela.indexOf('data-descricao-do-lancamento')
const descricao = tabela.slice(i, tabela.indexOf('{/* A52', i))

describe('a descrição do lançamento na lista da unidade', () => {
  it('não parte a palavra: sem "anywhere", que deixa a coluna encolher até uma letra', () => {
    expect(descricao).not.toContain("overflowWrap: 'anywhere'")
    expect(descricao).toContain("overflowWrap: 'break-word'")
  })
  it('a coluna tem uma largura mínima, dentro da célula', () => {
    expect(descricao).toMatch(/data-descricao-do-lancamento[^>]*minWidth: \d+/)
  })
  it('o texto quebra em até duas linhas, com o inteiro no title', () => {
    expect(descricao).toMatch(/title=\{tx\.description[^}]*\}[^>]*WebkitLineClamp: 2/)
  })
})

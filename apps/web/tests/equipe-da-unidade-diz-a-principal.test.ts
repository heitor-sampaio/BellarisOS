import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A Equipe da unidade não dizia qual é a unidade principal de quem tem mais de
 * uma; a da rede diz "Umuarama (principal) e Cianorte" (D2 da 46ª). A regra:
 * plataforma:EQ-06 — com mais de uma unidade marcada, a linha diz qual é a
 * principal. As duas Equipes pela mesma conta (`unidadesDaLinhaDaEquipe`).
 * Com uma unidade só (a desta página), a linha não repete o nome (decisão do
 * Claude, 29/11: o endereço já diz a unidade).
 */
const fonte = (f: string) => readFileSync(path.join(__dirname, '..', f), 'utf8')

describe('D2: a Equipe da unidade marca a principal', () => {
  it('a linha de quem tem mais de uma unidade usa a mesma conta da Equipe da rede', () => {
    const f = fonte('app/[slug]/team/page.tsx')
    expect(f).toContain('unidadesDaLinhaDaEquipe(')
    expect(f).toContain('data-unidades-do-membro')
  })
})

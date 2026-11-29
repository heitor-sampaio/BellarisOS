import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * O repasse do Desativar (e do "Atende" desmarcado) sugeria "Marcar Cianorte no
 * Atende de Marinalva" — uma Admin da rede — a quem não é Admin da rede, e a
 * action recusava ("Só quem é Admin da rede altera uma Admin da rede."). D1 da
 * 46ª. A regra: só a Admin da rede altera outra Admin, "Atende" incluído (o
 * Heitor, 2026-10-29: "somente admin pode alterar admin"; plataforma:EQ-10, "Na
 * linha de uma Admin, a tela não mostra o que a pessoa não pode mexer"), e o
 * botão que a pessoa não pode usar, a tela esconde (CLAUDE.md §14).
 *
 * A lista "Atende em outra unidade" é a de quem a pessoa pode incluir (A11 da
 * 8ª, EQ-17): a Admin sai dela para quem não é Admin da rede, e fica para a
 * Admin (ela mesma ou outra). Decisão do Claude, 29/11.
 */
describe('quem a linha do repasse sugere marcar no "Atende"', () => {
  const admins = new Set(['marinalva'])

  it('quem não é Admin da rede não marca a Admin', async () => {
    const { mexeNoAtendeDe } = await import('@/lib/equipe/admin-da-rede')
    const terezinha = { id: 'terezinha', souAdmin: false }
    expect(mexeNoAtendeDe({ id: 'marinalva' }, terezinha, admins)).toBe(false)
    expect(mexeNoAtendeDe({ id: 'jaqueline' }, terezinha, admins)).toBe(true)
  })

  it('a Admin da rede marca outra Admin, e a própria Admin marca a si mesma', async () => {
    const { mexeNoAtendeDe } = await import('@/lib/equipe/admin-da-rede')
    expect(mexeNoAtendeDe({ id: 'marinalva' }, { id: 'lucimara', souAdmin: true }, admins)).toBe(true)
    expect(mexeNoAtendeDe({ id: 'marinalva' }, { id: 'marinalva', souAdmin: true }, admins)).toBe(true)
  })

  it('o repasse aplica a regra na lista "Atende em outra unidade"', () => {
    const repasse = readFileSync(path.join(__dirname, '..', 'lib/equipe/repasse.ts'), 'utf8')
    const linha = repasse.slice(repasse.indexOf('emOutraUnidade: equipe.filter('))
    expect(linha.slice(0, 300)).toMatch(/mexeNoAtendeDe\(p, quemAge, admins\)/)
  })
})

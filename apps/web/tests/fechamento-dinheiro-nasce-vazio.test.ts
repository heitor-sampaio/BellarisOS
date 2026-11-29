import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A12 da 45ª simulação (Time D, objetivo F2): a caixa "Conferido" do Dinheiro
 * no Fechamento mostrava "0,00" — o exemplo do campo, que parecia um valor
 * já digitado (princípio 3). O campo já nascia vazio (FC-02, e o E2E confere
 * `toHaveValue('')`); o que muda é a aparência: o do Dinheiro nasce sem
 * exemplo, e o das outras formas continua dizendo "Não conferido".
 */
describe('o conferido do Dinheiro nasce vazio, sem "0,00"', () => {
  it('o campo do conferido não mostra "0,00" no Dinheiro', () => {
    const tela = readFileSync(join(__dirname, '..', 'components', 'shared', 'fechamento-do-dia-tela.tsx'), 'utf8')
    const campo = tela.slice(tela.indexOf("aria-label={dinheiro ? (semDinheiro"), tela.indexOf('/>', tela.indexOf("aria-label={dinheiro ? (semDinheiro")))
    expect(campo).not.toMatch(/placeholder=\{dinheiro \? '0,00'/)
    expect(campo).toContain("'Não conferido'")
  })
})

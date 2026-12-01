import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * D4 da 54ª simulação (AT-15: a tela mostra o que falta): o cartão Insumos só
 * diz "falta N no estoque" antes de concluir se a página lhe passa o saldo de
 * cada produto na unidade (`LotesDosInsumos.saldos`).
 */
describe('a tela do atendimento passa o saldo dos insumos (D4 da 54ª)', () => {
  it('em aberto, os lotes dos insumos levam os saldos da unidade', () => {
    const p = readFileSync(path.resolve(__dirname, '../app/_shared/sessao-de-atendimento.tsx'), 'utf8')
    expect(p).toMatch(/import \{ saldosDosInsumos \} from '@\/lib\/estoque\/saldos-dos-insumos'/)
    expect(p).toMatch(/return \{ feita: null, prever, fatores, embalagens, saldos: await saldosDosInsumos\(branchId, fatores\) \}/)
  })
})

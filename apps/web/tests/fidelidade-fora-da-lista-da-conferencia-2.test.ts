import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { avisoDoAvisoAlemDaValidade } from '@/lib/fidelidade/config'

/**
 * Fora da lista da Conferência 2, etapa 7 (o Heitor, 17/12: "Corrigir").
 */
const fonte = () => fs.readFileSync(path.join(__dirname, '..', 'components/admin/fidelidade-config.tsx'), 'utf8')

describe('o aviso de vencimento com mais dias que a validade dos pontos avisa (princípio 2)', () => {
  it('mais dias que a validade: avisa, sem recusar', () => {
    expect(avisoDoAvisoAlemDaValidade(40, 1)).toBe(
      'Mais dias que a validade dos pontos (1 mês): o aviso sai assim que o ponto nasce. Confira: o valor vale como está.')
    expect(avisoDoAvisoAlemDaValidade(400, 12)).toContain('(12 meses)')
    expect(avisoDoAvisoAlemDaValidade(366, 12)).not.toBeNull()
  })
  it('dentro da validade, nada', () => {
    expect(avisoDoAvisoAlemDaValidade(30, 1)).toBeNull()
    expect(avisoDoAvisoAlemDaValidade(7, 12)).toBeNull()
    expect(avisoDoAvisoAlemDaValidade(365, 12)).toBeNull()
  })
  it('sem número legível, nada', () => {
    expect(avisoDoAvisoAlemDaValidade(Number.NaN, 12)).toBeNull()
    expect(avisoDoAvisoAlemDaValidade(40, Number.NaN)).toBeNull()
  })
  it('o campo "Dias antes" mostra o aviso', () => {
    expect(fonte()).toMatch(/avisoDoAvisoAlemDaValidade\(inteiroOuNada\(diasAviso\), inteiroOuNada\(meses\)\)/)
  })
})

describe('"300 pontos é uma sugestão" aparece sempre com o prêmio em pontos (BO-07)', () => {
  it('não depende mais de a rede nunca ter salvo os pontos da indicação', () => {
    const f = fonte()
    expect(f).toMatch(/data-sugestao-de-pontos/)
    expect(f).not.toMatch(/!inicial\.indicacao_pontos && \(\s*<span data-sugestao-de-pontos/)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * FU-02 (o Heitor, 2026-11-11: "Não, deixa a clinica configurar o seu fuso"):
 * todo dia de uma unidade sai no fuso dela. O período personalizado do
 * Financeiro completava a outra ponta com o dia UTC
 * (`new Date().toISOString().slice(0, 10)`): depois das 21:00 de Brasília o
 * "até" virava amanhã. Achado na correção do D2 da 59ª (decisão do Claude, 02/12).
 */
const fonte = readFileSync(join(__dirname, '../components/branch/financial-hub.tsx'), 'utf8')

describe('o período personalizado do Financeiro completa com o dia da unidade', () => {
  it('não usa o dia UTC', () => {
    expect(fonte).not.toMatch(/new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/)
  })
  it('usa o hoje no fuso da tela', () => {
    expect(fonte).toMatch(/dayKeyTZ\(new Date\(\), fusoDaTela\)/)
  })
})

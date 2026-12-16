import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Conferência 2, Indicadores (PI-03: "o fim antes do início não se aceita (ou os
 * dois se trocam)"; princípio 3): no Financeiro da rede, "de 20/11 até 10/11"
 * valia como 10/11 a 20/11, e os dois campos seguiam dizendo 20/11 e 10/11.
 */
describe('Financeiro da rede: as datas invertidas trocam também nos campos', () => {
  it('ao aplicar, os campos ficam com o intervalo que vale', () => {
    const s = readFileSync(join(__dirname, '../components/admin/admin-financial-view.tsx'), 'utf8')
    const navigate = s.slice(s.indexOf('function navigate(p: string'), s.indexOf('function verUnidade('))
    expect(navigate).toMatch(/intervaloEmOrdem\(f, t\)/)
    expect(navigate).toMatch(/setCustomF\(de \?\? ''\)/)
    expect(navigate).toMatch(/setCustomT\(ate \?\? ''\)/)
  })
})

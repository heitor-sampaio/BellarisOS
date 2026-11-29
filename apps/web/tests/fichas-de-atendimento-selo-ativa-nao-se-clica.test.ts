import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A4 da 47ª (princípio 7; docs/regras/design.md, "O selo não se clica"): na
 * lista de Configurações → Fichas, a etiqueta "Ativa" era um botão — um clique
 * desativava a ficha, e a dona desativou a Limpeza sem querer. A etiqueta é só
 * selo; desativar e ativar são comandos com nome, como no modelo de documento.
 */

const fonte = () => readFileSync(join(__dirname, '..', 'components/admin/settings-fichas.tsx'), 'utf8')

describe('A4: o selo da ficha de atendimento não se clica', () => {
  it('"Ativa"/"Inativa" é um selo (span), não um botão', () => {
    const c = fonte()
    const selo = c.indexOf('data-selo-da-ficha')
    expect(selo).toBeGreaterThan(-1)
    expect(c.slice(c.lastIndexOf('<', selo), selo)).toMatch(/^<span/)
    expect(c).not.toMatch(/<button[^>]*onClick=\{\(\) => toggleActive\(f\)\}[^>]*>[\s\S]{0,400}\{f\.isActive \? 'Ativa' : 'Inativa'\}/)
  })
  it('desativar e ativar são comandos com nome', () => {
    const c = fonte()
    expect(c).toMatch(/f\.isActive \? 'Desativar' : 'Ativar'/)
  })
})

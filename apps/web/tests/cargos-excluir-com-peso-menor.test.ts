import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A14 da 45ª simulação (Time D, a dona nos Cargos): "Renomear", "Duplicar" e
 * "Excluir" tinham o mesmo peso — os três ícones em rosé, lado a lado, e o que
 * não se desfaz parecia tão à mão quanto renomear (princípio 7). O "Excluir"
 * fica mais apagado e afastado dos outros; a confirmação continua (o
 * ConfirmDialog "Excluir cargo"), e o título "Excluir" também (E2E).
 */
describe('nos Cargos, o Excluir pesa menos que o Renomear', () => {
  const tela = readFileSync(join(__dirname, '..', 'components', 'admin', 'roles-editor.tsx'), 'utf8')
  const botaoDe = (titulo: string) => {
    const i = tela.indexOf(`title="${titulo}"`)
    return tela.slice(tela.lastIndexOf('<button', i), tela.indexOf('</button>', i))
  }
  it('o Renomear segue em rosé; o Excluir, apagado', () => {
    expect(botaoDe('Renomear')).toContain('style={iconBtn()}')
    expect(botaoDe('Excluir')).not.toContain('style={iconBtn()}')
    expect(botaoDe('Excluir')).toContain('iconBtnDeExcluir()')
    const estilo = tela.slice(tela.indexOf('function iconBtnDeExcluir'), tela.indexOf('}', tela.indexOf('function iconBtnDeExcluir') + 40) + 40)
    expect(estilo).toContain("color: 'var(--text-faint)'")
  })
})

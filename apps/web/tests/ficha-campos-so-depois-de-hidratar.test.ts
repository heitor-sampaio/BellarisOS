import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// A ficha chega pronta do servidor, mas o campo só passa a valer depois que o
// navegador hidrata a tela. O "Fototipo" escolhido nesse meio ficava no seletor
// e não chegava às respostas: o "Finalizar" dizia "Falta 1 resposta
// obrigatória" e, no próximo desenho, o seletor voltava a "Selecione…"
// (e2e/atendimento-ficha-do-procedimento:136, na 48ª). Como os botões do
// atendimento (atendimento-botoes-so-depois-de-hidratar), os campos que se
// preenchem ficam desligados até hidratar.
const fonte = readFileSync(join(__dirname, '../components/branch/anamnesis-form-renderer.tsx'), 'utf8')
const campo = fonte.slice(fonte.indexOf('function FieldView('), fonte.indexOf('function ReadOnlyValue('))

describe('os campos da ficha só valem depois de hidratar', () => {
  it('o campo lê o gancho antes de qualquer retorno', () => {
    expect(campo).toMatch(/function FieldView\([\s\S]*?\}\) \{(\s*\/\/[^\n]*)*\s*const hidratado = useHidratado\(\)/)
  })

  const controles: [string, RegExp][] = [
    ['texto', /<input id=\{idDoCampo\} className="field" disabled=\{!hidratado\}/],
    ['texto longo', /<textarea id=\{idDoCampo\} className="field" disabled=\{!hidratado\}/],
    ['número', /<input id=\{idDoCampo\} type="number" className="field" disabled=\{!hidratado\}/],
    ['data', /<input id=\{idDoCampo\} type="date" className="field" disabled=\{!hidratado\}/],
    ['seletor', /<select id=\{idDoCampo\} className="field" disabled=\{!hidratado\}/],
    ['opção única', /<input type="radio" name=\{f\.id\} disabled=\{!hidratado\}/],
    ['várias opções', /<input type="checkbox" disabled=\{!hidratado\}/],
  ]
  for (const [nome, regra] of controles) {
    it(nome, () => expect(campo).toMatch(regra))
  }
})

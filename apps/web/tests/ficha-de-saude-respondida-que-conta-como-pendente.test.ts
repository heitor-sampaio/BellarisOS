import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D7 da 47ª (FI-08: a ficha respondida numa versão sem a obrigatória nova conta
 * como pendente; AT-03: o selo "Ficha de saúde pendente" na janela do
 * agendamento, com a mesma conta do "Finalizar"). A janela dizia "Ficha de
 * saúde respondida em …" para a ficha respondida para ESTE agendamento antes da
 * pergunta obrigatória nova — o app voltava a pedir e o "Finalizar" barrava.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('D7: a respondida que falta a obrigatória nova é pendente na janela', () => {
  it('a situação da respondida para o agendamento traz a conta do "Finalizar"', () => {
    const a = fonte('actions/pre-atendimento.ts')
    const respondida = a.slice(a.indexOf('if (deste) {'), a.indexOf('// Nenhuma ficha mandada'))
    expect(respondida).toContain('obrigatoriasDaFichaDeSaudeQueFaltam(')
    expect(respondida).toContain('fichaDeSaudePendente')
  })
  it('o selo da respondida vira "Ficha de saúde pendente" quando ela conta como pendente', () => {
    const c = fonte('components/branch/pre-atendimento-do-agendamento.tsx')
    const selo = c.slice(c.indexOf('const seloDaRespondida'), c.indexOf('if (respondida && !podeMandar)'))
    expect(selo).toContain('situacao.fichaDeSaudePendente')
    expect(selo).toContain('Ficha de saúde pendente')
  })
})

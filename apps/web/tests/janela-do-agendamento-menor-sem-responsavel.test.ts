import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A6 da 63ª (documentos DA-11, crm-inbox CL-06; princípios 3 e 7): a janela do
 * agendamento da menor de 15 anos sem responsável dizia "Sem responsável legal
 * no cadastro: é ele quem assina o termo." O "ele" não existe, e quem assina,
 * sem responsável, é a própria menor (`quemAssina`, lib/clients/menor.ts). Ao
 * lado do selo "Menor de idade" fica a frase da grade, sem a segunda parte
 * (decisão do Claude, 02/12, 63ª).
 */
const janela = readFileSync(join(__dirname, '..', 'components', 'branch', 'appointment-sheet.tsx'), 'utf8')

describe('a janela do agendamento: a menor sem responsável', () => {
  const aviso = janela.match(/<span data-aviso-do-menor[^>]*>([^<]*)<\/span>/)

  it('diz só que falta o responsável no cadastro', () => {
    expect(aviso?.[1]).toBe('Sem responsável legal no cadastro')
  })

  it('não diz que "ele" assina o termo', () => {
    expect(janela).not.toContain('é ele quem assina o termo')
  })
})

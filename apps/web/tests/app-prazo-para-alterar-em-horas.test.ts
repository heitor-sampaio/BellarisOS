import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { horasDoPrazo, prazoEntreParenteses } from '@/lib/clientes/agenda-do-portal'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * AG-53 (catálogo do Atendimento): o prazo da rede vai de 0 hora para cima.
 * A2 da 52ª (princípio 7): com o prazo 0, o app dizia "(0 horas antes do
 * horário)"; com 1, "1 horas". Com 0, a frase não diz prazo nenhum; com 1,
 * "1 hora".
 */
describe('o prazo do app em horas (A2)', () => {
  it('"1 hora" e "N horas"', () => {
    expect(horasDoPrazo(1)).toBe('1 hora')
    expect(horasDoPrazo(24)).toBe('24 horas')
  })
  it('o parêntese some com o prazo 0', () => {
    expect(prazoEntreParenteses(0)).toBe('')
    expect(prazoEntreParenteses(1)).toBe(' (1 hora antes do horário)')
    expect(prazoEntreParenteses(24)).toBe(' (24 horas antes do horário)')
  })
  it('a tela de alterar usa as duas, também no "a menos de"', () => {
    const t = ler('components/client-portal/alterar-agendamento.tsx')
    expect(t).toMatch(/Pelo app, você cancela ou remarca até \{limite\}\{prazoEntreParenteses\(prazoHoras\)\}\./)
    expect(t).toMatch(/Este horário fica a menos de \{horasDoPrazo\(prazoHoras\)\}/)
    expect(t).not.toMatch(/\(\{prazoHoras\} horas antes do horário\)\.\{' '\}/)
  })
  it('a recusa do servidor também', () => {
    const t = ler('actions/portal-agendamentos.ts')
    expect(t).not.toMatch(/só até \$\{prazoHoras\} horas antes do horário/)
    expect(t).toMatch(/horasDoPrazo\(prazoHoras\)/)
  })
})

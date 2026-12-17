import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): só a profissional do
 * agendamento tinha o "Check-in e iniciar" na janela da agenda. Ele aparece
 * para quem pode fazer as duas coisas: a Agenda em Gerenciar (o check-in) e o
 * Atendimento em Gerenciar (iniciar), dentro da abrangência (CLAUDE.md §11:
 * decide a permissão, não quem é a pessoa do agendamento).
 */
const JANELA = readFileSync(join(__dirname, '..', 'components/branch/appointment-sheet.tsx'), 'utf8')

describe('o "Check-in e iniciar" da janela da agenda', () => {
  it('depende das duas permissões, não de ser o agendamento dela', () => {
    const linha = JANELA.match(/const mostraChegarEIniciar = [^\n]+/)?.[0] ?? ''
    expect(linha).toMatch(/podeGerenciar/)
    expect(linha).toMatch(/podeAtenderEste/)
    expect(linha).not.toMatch(/ehMeu/)
  })

  it('o destaque do gesto continua só no agendamento dela (o próximo passo dela)', () => {
    expect(JANELA).toMatch(/const principal = mostraChegarEIniciar && ehMeu \? 'chegarEIniciar'/)
  })
})

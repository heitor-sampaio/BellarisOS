import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * AG-38 e princípio 7: depois de marcar a falta na tela do atendimento, o
 * próximo passo está ali — o "Reagendar", para quem pode cancelar (a Agenda em
 * Gerenciar, `canCheckin`), com a cliente, o procedimento e quem atende
 * (`buscaDoReagendar`). Antes a tela terminava em "Cliente não compareceu.", e
 * o Reagendar só se achava no cartão aberto por "Mostrar cancelados e faltas".
 * Decisão do Claude, 28/11.
 */
const ler = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

describe('a falta na tela do atendimento leva ao Reagendar', () => {
  it('o botão, só para quem pode, com as três peças', () => {
    const f = ler('components/branch/appointment-session.tsx')
    expect(f).toContain("from '@/components/shared/novo-agendamento-da-url'")
    expect(f).toMatch(/status === 'NO_SHOW' && canCheckin && \(/)
    expect(f).toContain('data-reagendar-da-falta')
    expect(f).toMatch(/buscaDoReagendar\('', \{ cliente: client\.id, procedimento: appointment\.procedureId, profissional: appointment\.professionalId \|\| null \}\)/)
  })
  it('a página manda o procedimento do agendamento', () => {
    expect(ler('app/_shared/sessao-de-atendimento.tsx')).toMatch(/procedureId:\s+procedureId,/)
  })
})

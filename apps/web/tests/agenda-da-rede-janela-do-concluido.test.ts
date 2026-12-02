import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const fonte = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

/** O objeto que a tela passa como `appointment` ao AppointmentSheet. */
function janelaDe(f: string): string {
  const m = fonte(f).match(/<AppointmentSheet\s+appointment=\{\{([\s\S]*?)\}\}/)
  expect(m, `${f} monta a janela com o objeto à mão`).not.toBeNull()
  return m![1]!
}

// A1 da 62ª (AG-24: a hora real "na agenda da unidade e da rede, na janela";
// CLAUDE.md §6, telas iguais nos dois portais): aberta em /admin/agenda, a
// janela do concluído dizia "20:00, quarta-feira", sem "· concluído às 11:20".
// A agenda da unidade passa o `completedAt` (app/[slug]/agenda/page.tsx); a da rede não.
describe('a janela do agendamento na agenda da rede recebe a hora real da conclusão', () => {
  it('a agenda da unidade passa o completedAt (a referência)', () => {
    expect(fonte('app/[slug]/agenda/page.tsx')).toMatch(/completedAt:\s+\(a as \{ completed_at\?: string \| null \}\)\.completed_at \?\? null/)
  })
  it('a agenda da rede passa o completedAt do agendamento de verdade (o instante, não o da grade)', () => {
    expect(janelaDe('components/admin/admin-agenda-view.tsx')).toMatch(/completedAt:\s+selecionado\.completed_at \?\? null/)
    // `selecionado` é o agendamento das props, não o "de parede" da grade.
    expect(fonte('components/admin/admin-agenda-view.tsx')).toMatch(/const abrir = \(a: Appointment\) => setSelecionado\(appointments\.find\(x => x\.id === a\.id\) \?\? a\)/)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { colunasDeQuemNaoAtendeNoPeriodo } from '@/lib/agenda/coluna-de-quem-nao-atende'

// D3 da 60ª (AG-68: "a coluna aparece no dia do agendamento"): a Dra. Gilvanete
// foi desativada e a C07 de 03/12 foi repassada; a coluna "Não atende mais
// nesta unidade" dela seguia em 03/12, porque a página a montava sobre a janela
// de três meses que vem do servidor, não sobre o dia mostrado.
// A grade é "de parede" (os campos locais são o relógio da unidade).
const dia = (d: string) => new Date(`${d}T12:00:00`)
const ev = (professionalId: string, start: string, durationMin = 60, status = 'SCHEDULED') =>
  ({ professionalId, start: `${start}:00`, durationMin, status })

const gilvanete = { id: 'g', name: 'Dra. Gilvanete', foraDoAtende: true as const }
const outra     = { id: 'o', name: 'Dra. Outra', foraDoAtende: true as const }

describe('colunasDeQuemNaoAtendeNoPeriodo (D3 da 60ª, AG-68)', () => {
  const eventos = [ev('g', '2026-12-04T10:00'), ev('o', '2026-12-03T09:00')]

  it('no dia sem agendamento dela, a coluna não aparece', () =>
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete, outra], eventos, [dia('2026-12-03')])).toEqual([outra]))

  it('no dia do agendamento, aparece', () =>
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete, outra], eventos, [dia('2026-12-04')])).toEqual([gilvanete]))

  it('na semana, aparece se ela tem agendamento em algum dia da semana mostrada', () => {
    const semana = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].map(dia)
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete, outra], eventos, semana)).toEqual([gilvanete, outra])
    const seguinte = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map(dia)
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete, outra], eventos, seguinte)).toEqual([])
  })

  it('o atendimento que atravessa a meia-noite traz a coluna também no dia seguinte (a grade o desenha lá)', () =>
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete], [ev('g', '2026-12-04T23:00', 120)], [dia('2026-12-05')])).toEqual([gilvanete]))

  it('o cancelado à vista ("Mostrar cancelados") fica só no dia dele, como o cartão', () => {
    const cancelado = [ev('g', '2026-12-04T10:00', 60, 'CANCELLED')]
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete], cancelado, [dia('2026-12-04')])).toEqual([gilvanete])
    expect(colunasDeQuemNaoAtendeNoPeriodo([gilvanete], cancelado, [dia('2026-12-05')])).toEqual([])
  })
})

describe('a agenda da unidade monta a coluna pelo período mostrado (D3 da 60ª)', () => {
  const fonte = readFileSync(join(__dirname, '..', 'components', 'branch', 'agenda-calendar.tsx'), 'utf8')
  it('as colunas de quem não atende passam por colunasDeQuemNaoAtendeNoPeriodo com os dias do período', () => {
    expect(fonte).toMatch(/colunasDeQuemNaoAtendeNoPeriodo\(colunasDeQuemNaoAtende, eventosNaParede, diasDoPeriodo\(view, currentDate\)/)
  })
})

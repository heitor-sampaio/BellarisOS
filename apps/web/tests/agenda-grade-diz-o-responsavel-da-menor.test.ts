import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AgendaWeekView } from '@/components/branch/agenda-week-view'
import { AgendaDayView } from '@/components/branch/agenda-day-view'
import type { CalendarEvent } from '@/components/branch/agenda-month-view'

/**
 * CL-06 (crm-inbox; o Heitor, 05/11: "concordo"): "a agenda (a grade e a janela
 * nos dois portais…) e a tela do atendimento mostram 'Menor' e o responsável,
 * ou a falta dele". A grade só dizia "Menor": o responsável ficava na dica do
 * selo, que ninguém vê sem passar o mouse (A5 da 58ª). O bloco que tem altura
 * diz a linha do responsável, como a "Minha agenda" já fazia.
 */
const DIA = new Date('2026-12-02T00:00:00')
const evento = (id: string, durationMin: number, responsavel: string | null, hora = '10:00'): CalendarEvent => ({
  id, start: `2026-12-02T${hora}:00`, end: `2026-12-02T${hora}:00`, durationMin, status: 'CONFIRMED',
  clientName: `Beatriz ${id}`, procedureName: 'Limpeza de pele', professionalId: 'p1', professionalName: 'Rosa',
  price: '100', menor: { responsavel },
})
const COM = 'Responsável: Marta Lima (Mãe) · (71) 98888-7777'
const SEM = 'Menor de idade, sem responsável legal no cadastro'
const comoTexto = (html: string, t: string) => html.includes(`>${t}<`)
const nada = () => {}

describe('a semana da agenda: o bloco da menor diz o responsável', () => {
  const html = renderToStaticMarkup(createElement(AgendaWeekView, {
    currentDate: DIA, professionals: [{ id: 'p1', name: 'Rosa' }], canWrite: false, onEventClick: nada, onSlotClick: nada,
    events: [evento('a', 30, COM), evento('b', 30, null, '11:00')],
  }))
  it('com responsável, a linha dele à vista (não só na dica)', () => {
    expect(comoTexto(html, COM)).toBe(true)
  })
  it('sem responsável, a falta dele à vista', () => {
    expect(comoTexto(html, SEM)).toBe(true)
  })
})

describe('o dia da agenda: o bloco que tem altura diz o responsável', () => {
  const desenhar = (ev: CalendarEvent) => renderToStaticMarkup(createElement(AgendaDayView, {
    currentDate: DIA, professionals: [{ id: 'p1', name: 'Rosa' }], canWrite: false,
    onEventClick: nada, onSlotClick: nada, onDrop: async () => {}, events: [ev],
  }))
  it('o de 60 min mostra a linha do responsável', () => {
    expect(comoTexto(desenhar(evento('a', 60, COM)), COM)).toBe(true)
  })
  it('o de 60 min sem responsável mostra a falta dele', () => {
    expect(comoTexto(desenhar(evento('b', 60, null)), SEM)).toBe(true)
  })
  it('o curto (30 min) não tem altura: o responsável vai na dica do bloco inteiro', () => {
    const html = desenhar(evento('c', 30, COM))
    expect(html).toMatch(new RegExp(`data-agendamento="c"[^>]*title="[^"]*Marta Lima`))
  })
})

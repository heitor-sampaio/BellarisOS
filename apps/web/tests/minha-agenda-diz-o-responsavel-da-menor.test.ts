import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CalendarEvent } from '@/components/branch/agenda-month-view'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }))
vi.mock('@/components/shared/realtime-refresher', () => ({ useSinais: () => {} }))

const { ProfessionalAgendaView } = await import('@/components/branch/professional-agenda')

/**
 * CL-06 (crm-inbox; o Heitor, 05/11: "concordo"): "a agenda (… e a 'Minha
 * agenda' de quem atende) … mostram 'Menor' e o responsável". D3 da 59ª: a
 * Minha agenda só dizia a linha do responsável no bloco de 72 min ou mais
 * (96 px); o de 60 min (80 px) mostrava só "Menor", com o responsável na dica.
 * O critério é o da grade do dia (A5 da 58ª): o bloco de 60 min ou mais diz o
 * responsável, ou a falta dele; o curto o diz na dica do bloco inteiro.
 */
const COM = 'Responsável: Marta Lima (Mãe) · (71) 98888-7777'
const SEM = 'Menor de idade, sem responsável legal no cadastro'
const evento = (id: string, durationMin: number, responsavel: string | null, hora: string): CalendarEvent => ({
  id, start: `2026-12-02T${hora}:00-03:00`, end: `2026-12-02T${hora}:00-03:00`, durationMin, status: 'CONFIRMED',
  clientName: `Beatriz ${id}`, procedureName: 'Limpeza de pele', professionalId: 'p1', professionalName: 'Rosa',
  price: '100', menor: { responsavel },
})
const desenhar = (ev: CalendarEvent) => renderToStaticMarkup(createElement(ProfessionalAgendaView, {
  events: [ev], slug: 'centro', professionalName: 'Rosa', branchName: 'Centro', professionalId: 'p1', branchId: 'b1',
  horarioDaUnidade: null, horarioDaProfissional: null, ocupadoFora: [], dataInicial: '2026-12-02',
}))
/** O trecho do cartão do agendamento, até o fim do link dele. */
const cartao = (html: string, id: string) => {
  const i = html.indexOf(`data-cartao-minha-agenda="${id}"`)
  expect(i, 'o cartão está na grade').toBeGreaterThan(-1)
  return html.slice(html.lastIndexOf('<a', i), html.indexOf('</a>', i))
}
const aVista = (trecho: string, t: string) => trecho.includes(`>${t}<`)

describe('a Minha agenda: o bloco de 60 min da menor diz o responsável', () => {
  it('com responsável, a linha dele à vista (não só na dica do "Menor")', () => {
    expect(aVista(cartao(desenhar(evento('a', 60, COM, '10:00')), 'a'), COM)).toBe(true)
  })
  it('sem responsável, a falta dele à vista', () => {
    expect(aVista(cartao(desenhar(evento('b', 60, null, '10:00')), 'b'), SEM)).toBe(true)
  })
  it('no de 60 min, a cliente e o procedimento dividem uma linha, para o responsável caber embaixo', () => {
    const c = cartao(desenhar(evento('c', 60, COM, '10:00')), 'c')
    expect(c).toMatch(/flex-direction:row[^>]*><p data-cliente-do-cartao/)
  })
  it('o bloco alto (90 min) segue com a cliente e o procedimento em duas linhas, e o responsável embaixo', () => {
    const c = cartao(desenhar(evento('d', 90, COM, '10:00')), 'd')
    expect(aVista(c, COM)).toBe(true)
    expect(c).toMatch(/flex-direction:column[^>]*><p data-cliente-do-cartao/)
  })
  it('o curto (30 min) não tem altura: o responsável vai na dica do bloco inteiro', () => {
    const c = cartao(desenhar(evento('e', 30, COM, '10:00')), 'e')
    expect(aVista(c, COM)).toBe(false)
    expect(c).toMatch(/data-cartao-minha-agenda="e"[^>]*title="[^"]*Marta Lima/)
  })
})

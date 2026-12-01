import { describe, it, expect, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { diaQueJaPassou } from '@/lib/checkout/grade-de-horarios'
import { GradeDeHorarios } from '@/components/shared/grade-de-horarios'

// D1 da 53ª (atendimento:AG-06, "Não se agenda no passado"; AG-07, a lista deixa
// de fora "o horário que passou"): a grade de um dia ANTERIOR a hoje oferecia o
// dia inteiro (29/11 às 10:00, com a grade das 09:00 às 17:00) — o limite de
// agora valia só para hoje, e qualquer outro dia ficava sem limite.
const RIO_BRANCO = 'America/Rio_Branco' // UTC−5, o fuso do Time A
const todoDia = (de: string, ate: string) =>
  ({ dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [{ de, ate }]])) })

describe('o dia que já passou, no relógio da unidade', () => {
  const agora = new Date('2026-11-30T15:00:00Z') // 30/11 às 10:00 em Rio Branco
  it('o dia anterior a hoje já passou; hoje e amanhã, não', () => {
    expect(diaQueJaPassou('2026-11-29', agora, RIO_BRANCO)).toBe(true)
    expect(diaQueJaPassou('2026-11-30', agora, RIO_BRANCO)).toBe(false)
    expect(diaQueJaPassou('2026-12-01', agora, RIO_BRANCO)).toBe(false)
  })
  it('o "hoje" é o do fuso da unidade', () => {
    // 01/12 às 03:00 UTC é 30/11 às 22:00 em Rio Branco: o 30/11 ainda é hoje lá.
    const tarde = new Date('2026-12-01T03:00:00Z')
    expect(diaQueJaPassou('2026-11-30', tarde, RIO_BRANCO)).toBe(false)
    expect(diaQueJaPassou('2026-11-30', tarde, 'America/Sao_Paulo')).toBe(true)
  })
})

describe('a grade de horários de um dia que já passou', () => {
  afterEach(() => { vi.useRealTimers() })
  const desenhar = (data: string) => renderToStaticMarkup(createElement(GradeDeHorarios, {
    data,
    horarioDaUnidade: todoDia('09:00', '17:00'),
    horarioDoProfissional: null,
    nomeDoProfissional: 'Herondina',
    duracaoMin: 30,
    ocupado: () => null,
    selecionado: '',
    onEscolher: () => {},
    carregando: false,
    fuso: RIO_BRANCO,
  }))

  it('não oferece horário nenhum, nem o encaixe, e diz que o dia passou', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T15:00:00Z'))
    const html = desenhar('2026-11-29')
    expect(html, 'o 29/11 às 10:00 não aparece').not.toContain('data-horario="10:00"')
    expect(html).not.toMatch(/data-horario=/)
    expect(html).not.toContain('Outro horário (encaixe)')
    expect(html).toContain('Este dia já passou')
  })
  it('controle: hoje, a grade começa em agora (10:00 em Rio Branco)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T15:00:00Z'))
    const html = desenhar('2026-11-30')
    expect(html).toContain('data-horario="10:00"')
    expect(html).not.toContain('data-horario="09:30"')
    expect(html).toContain('Outro horário (encaixe)')
  })
})

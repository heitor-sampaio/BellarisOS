import { describe, it, expect, vi, afterEach } from 'vitest'
import { mesDeBrasilia } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'

/**
 * FU-07, da conferência das regras sem teste (17/12): a cobrança do Copilot
 * fica no horário de Brasília. O mês do consumo (`copilot_uso_mensal.mes`) é o
 * de Brasília, e não o do relógio do processo (o Vitest roda em UTC).
 */
describe('FU-07: o mês da cobrança do Copilot é o de Brasília', () => {
  afterEach(() => { vi.useRealTimers() })

  it('FU-07: 01/11 às 02:30 UTC (23h30 de 31/10 em Brasília) ainda é outubro', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-01T02:30:00Z'))
    expect(mesDeBrasilia()).toBe('2026-10-01')
  })

  it('FU-07: 01/11 às 03:30 UTC (00h30 de 01/11 em Brasília) já é novembro', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-01T03:30:00Z'))
    expect(mesDeBrasilia()).toBe('2026-11-01')
  })

  it('FU-07: a virada do ano segue Brasília (31/12 às 23h30 é dezembro)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T02:30:00Z'))
    expect(mesDeBrasilia()).toBe('2026-12-01')
  })
})

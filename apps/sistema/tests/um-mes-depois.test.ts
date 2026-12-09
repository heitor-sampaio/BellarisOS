import { describe, it, expect } from 'vitest'
import { umMesDepois } from '@/lib/redes/um-mes-depois'

/**
 * Um mês depois de um dia, como o `date + interval '1 month'` do Postgres (o
 * mesmo do ciclo pago, private.ciclo_pago): o dia que não existe no mês
 * seguinte vira o último dele.
 */
describe('um mês depois', () => {
  it('o mesmo dia no mês seguinte, e a virada do ano', () => {
    expect(umMesDepois('2026-12-29')).toBe('2027-01-29')
    expect(umMesDepois('2026-12-31')).toBe('2027-01-31')
    expect(umMesDepois('2026-11-30')).toBe('2026-12-30')
  })
  it('o dia que o mês seguinte não tem vira o último dele', () => {
    expect(umMesDepois('2027-01-31')).toBe('2027-02-28')
    expect(umMesDepois('2028-01-30')).toBe('2028-02-29')
    expect(umMesDepois('2027-03-31')).toBe('2027-04-30')
  })
})

import { describe, it, expect } from 'vitest'
import { resolvePeriod, rotuloDoAnterior, rotuloDoAnteriorInteiro } from '@/lib/metrics/period'
import { dayKeyTZ } from '@/lib/datetime'

/**
 * "Esta semana" compara com o MESMO trecho da semana passada (o Heitor, 17/12,
 * fora da lista: "Corrigir"; CLAUDE.md §14, "Comparar período parcial com
 * período anterior inteiro"). Comparava com os dias logo antes da segunda, do
 * mesmo tamanho: na sexta às 10:00, de sábado (09/09) 14:00 a domingo, e não
 * de segunda (07/09) a sexta (11/09) até as 10:00.
 */

// Sexta, 18/09/2026, 10:00 em Brasília.
const SEXTA = new Date('2026-09-18T13:00:00Z')

describe('"Esta semana"', () => {
  it('o anterior começa na segunda da semana passada e vai até o mesmo dia e hora', () => {
    const p = resolvePeriod('week', undefined, undefined, SEXTA)
    expect(dayKeyTZ(p.from)).toBe('2026-09-14')
    expect(p.prevFrom.toISOString()).toBe('2026-09-07T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-09-11T13:00:00.000Z')
    expect(p.prevTo.getTime() - p.prevFrom.getTime()).toBe(p.to.getTime() - p.from.getTime())
  })

  it('o anterior inteiro é a semana passada toda, até o domingo', () => {
    const p = resolvePeriod('week', undefined, undefined, SEXTA)
    expect(p.prevFullTo.toISOString()).toBe('2026-09-14T02:59:59.999Z')
  })

  it('a tela diz com o que compara', () => {
    const p = resolvePeriod('week', undefined, undefined, SEXTA)
    expect(rotuloDoAnterior(p, undefined, SEXTA)).toBe('07/09 a 11/09 até 10:00')
    expect(rotuloDoAnteriorInteiro(p, undefined, SEXTA)).toBe('07/09 a 13/09')
  })

  it('na segunda de manhã, a segunda passada até a mesma hora', () => {
    const segunda = new Date('2026-09-14T11:30:00Z') // 08:30
    const p = resolvePeriod('week', undefined, undefined, segunda)
    expect(p.prevFrom.toISOString()).toBe('2026-09-07T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-09-07T11:30:00.000Z')
  })

  it('no fuso da unidade', () => {
    // Sexta 18/09, 10:00 em Manaus (−04).
    const agora = new Date('2026-09-18T14:00:00Z')
    const p = resolvePeriod('week', undefined, undefined, agora, 'America/Manaus')
    expect(p.prevFrom.toISOString()).toBe('2026-09-07T04:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-09-11T14:00:00.000Z')
  })
})

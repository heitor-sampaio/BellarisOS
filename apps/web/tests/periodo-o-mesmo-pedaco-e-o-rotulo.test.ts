import { describe, it, expect } from 'vitest'
import * as periodo from '@/lib/metrics/period'

const { resolvePeriod } = periodo

/**
 * O período anterior da comparação e o rótulo que diz qual é (PI-01; a Decisão
 * E3 da 54ª simulação, decisão do Claude, 01/12: o "mesmo pedaço" se mede pelo
 * tempo decorrido; o personalizado que inclui hoje segue a mesma regra do
 * atalho "Hoje").
 */

// 01/12/2026, 02:30 em Brasília.
const MADRUGADA = new Date('2026-12-01T05:30:00Z')

describe('D2: o personalizado que inclui hoje compara com o mesmo pedaço, não com o anterior inteiro', () => {
  it('"01/12 a 01/12" às 02:30 compara com 30/11 das 00:00 às 02:30 (o atalho "Hoje" faz o mesmo)', () => {
    const p = resolvePeriod('custom', '2026-12-01', '2026-12-01', MADRUGADA)
    expect(p.prevFrom.toISOString()).toBe('2026-11-30T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-11-30T05:30:00.000Z')
    // O anterior INTEIRO (o que vai até o fim do período) continua o dia todo.
    expect(p.prevFullTo.toISOString()).toBe('2026-12-01T02:59:59.999Z')
    const hoje = resolvePeriod('today', undefined, undefined, MADRUGADA)
    expect(p.prevFrom.getTime()).toBe(hoje.prevFrom.getTime())
    expect(p.prevTo.getTime()).toBe(hoje.prevTo.getTime())
  })

  it('"29/11 a 01/12" às 02:30 compara com os 3 dias antes, até o mesmo tempo decorrido (2 dias e 2h30)', () => {
    const p = resolvePeriod('custom', '2026-11-29', '2026-12-01', MADRUGADA)
    expect(p.prevFrom.toISOString()).toBe('2026-11-26T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-11-28T05:30:00.000Z')
  })

  it('o personalizado que termina depois de hoje também conta só o decorrido', () => {
    const p = resolvePeriod('custom', '2026-12-01', '2026-12-05', MADRUGADA)
    expect(p.prevFrom.toISOString()).toBe('2026-11-26T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-11-26T05:30:00.000Z')
  })

  it('o personalizado já encerrado continua comparando com os mesmos dias antes dele, inteiros', () => {
    const p = resolvePeriod('custom', '2026-11-01', '2026-11-10', MADRUGADA)
    expect(p.prevFrom.toISOString()).toBe('2026-10-22T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-11-01T02:59:59.999Z')
  })
})

describe('A8: o personalizado com o "até" antes do "de" vale do menor para o maior', () => {
  it('"de 10/11 até 01/11" é o período de 01/11 a 10/11, não um período vazio', () => {
    const p = resolvePeriod('custom', '2026-11-10', '2026-11-01', MADRUGADA)
    expect(p.from.toISOString()).toBe('2026-11-01T03:00:00.000Z')
    expect(p.to.toISOString()).toBe('2026-11-11T02:59:59.999Z')
    expect(p.label).toBe('01/11/2026 – 10/11/2026')
  })

  it('intervaloEmOrdem devolve as duas datas na ordem', () => {
    const f = (periodo as Record<string, unknown>).intervaloEmOrdem as ((de?: string, ate?: string) => [string | undefined, string | undefined]) | undefined
    expect(typeof f).toBe('function')
    expect(f!('2026-11-10', '2026-11-01')).toEqual(['2026-11-01', '2026-11-10'])
    expect(f!('2026-11-01', '2026-11-10')).toEqual(['2026-11-01', '2026-11-10'])
    expect(f!('2026-11-01', undefined)).toEqual(['2026-11-01', undefined])
  })
})

describe('A7: o rótulo curto do período com que se compara', () => {
  const rotulo = (p: periodo.ResolvedPeriod, tz?: string, agora?: Date) => {
    const f = (periodo as Record<string, unknown>).rotuloDoAnterior as
      ((p: periodo.ResolvedPeriod, tz?: string, agora?: Date) => string | null) | undefined
    expect(typeof f).toBe('function')
    return f!(p, tz, agora)
  }

  it('"Hoje" às 02:30: ontem até 02:30', () => {
    expect(rotulo(resolvePeriod('today', undefined, undefined, MADRUGADA), undefined, MADRUGADA)).toBe('ontem até 02:30')
  })

  it('"Este mês" no dia 1º às 02:30: 01/11 até 02:30', () => {
    expect(rotulo(resolvePeriod('month', undefined, undefined, MADRUGADA), undefined, MADRUGADA)).toBe('01/11 até 02:30')
  })

  it('"Este mês" no dia 15 às 10:00: de 01/11 a 15/11 até 10:00', () => {
    const agora = new Date('2026-12-15T13:00:00Z')
    expect(rotulo(resolvePeriod('month', undefined, undefined, agora), undefined, agora)).toBe('01/11 a 15/11 até 10:00')
  })

  it('o personalizado de hoje diz o mesmo pedaço de ontem', () => {
    expect(rotulo(resolvePeriod('custom', '2026-12-01', '2026-12-01', MADRUGADA), undefined, MADRUGADA)).toBe('ontem até 02:30')
  })

  it('o período fechado diz os dias inteiros, sem hora', () => {
    expect(rotulo(resolvePeriod('custom', '2026-11-01', '2026-11-10', MADRUGADA), undefined, MADRUGADA)).toBe('22/10 a 31/10')
    expect(rotulo(resolvePeriod('last_month', undefined, undefined, MADRUGADA), undefined, MADRUGADA)).toBe('01/10 a 31/10')
  })

  it('de outro ano, com o ano', () => {
    expect(rotulo(resolvePeriod('custom', '2021-03-01', '2021-03-31', MADRUGADA), undefined, MADRUGADA)).toBe('29/01/2021 a 28/02/2021')
  })

  it('no relógio da unidade (Manaus)', () => {
    const agora = new Date('2026-12-01T06:30:00Z') // 02:30 em Manaus
    const p = resolvePeriod('today', undefined, undefined, agora, 'America/Manaus')
    expect(rotulo(p, 'America/Manaus', agora)).toBe('ontem até 02:30')
  })

  it('"Todo período" não tem com o que comparar', () => {
    expect(rotulo(resolvePeriod('all', undefined, undefined, MADRUGADA), undefined, MADRUGADA)).toBeNull()
  })
})

describe('D4 da 55ª: o personalizado sem datas é o "Este mês" e compara como ele (PI-01)', () => {
  const comoOMes = (agora: Date) => {
    const p = resolvePeriod('custom', undefined, undefined, agora)
    const mes = resolvePeriod('month', undefined, undefined, agora)
    expect(p.from.getTime()).toBe(mes.from.getTime())
    expect(p.to.getTime()).toBe(mes.to.getTime())
    expect(p.prevFrom.toISOString()).toBe(mes.prevFrom.toISOString())
    expect(p.prevTo.toISOString()).toBe(mes.prevTo.toISOString())
    expect(p.prevFullTo.toISOString()).toBe(mes.prevFullTo.toISOString())
    expect(p.fullTo.toISOString()).toBe(mes.fullTo.toISOString())
    return p
  }

  it('no dia 1º às 02:30 compara com 01/11 até 02:30, não com a janela de ontem', () => {
    const p = comoOMes(MADRUGADA)
    expect(p.prevFrom.toISOString()).toBe('2026-11-01T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-11-01T05:30:00.000Z')
    expect(p.fullTo.toISOString()).toBe('2027-01-01T02:59:59.999Z')
  })

  it('no dia 1º às 16:27 diz "vs 01/11 até 16:27"', () => {
    const tarde = new Date('2026-12-01T19:27:00Z')
    const p = comoOMes(tarde)
    const f = (periodo as Record<string, unknown>).rotuloDoAnterior as (p: periodo.ResolvedPeriod, tz?: string, agora?: Date) => string | null
    expect(f(p, undefined, tarde)).toBe('01/11 até 16:27')
  })

  it('no meio do mês compara com o mesmo pedaço do mês passado', () => {
    const p = comoOMes(new Date('2026-12-15T13:00:00Z'))
    expect(p.prevFrom.toISOString()).toBe('2026-11-01T03:00:00.000Z')
    expect(p.prevTo.toISOString()).toBe('2026-11-15T13:00:00.000Z')
  })

  it('só uma das datas também vale o "Este mês"', () => {
    comoOMes(MADRUGADA)
    const p = resolvePeriod('custom', '2026-11-10', undefined, MADRUGADA)
    expect(p.prevTo.getTime()).toBe(resolvePeriod('month', undefined, undefined, MADRUGADA).prevTo.getTime())
  })
})

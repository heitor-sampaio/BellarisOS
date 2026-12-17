import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { occupancyPct } from '@/lib/metrics'
import { minutosAgendadosNoPeriodo, foraSemOQueOcupaAqui, ocupacaoDoDia } from '@/lib/metrics/ocupacao'
import { zonedToUtc } from '@/lib/datetime'

/**
 * A ocupação conta o tempo ocupado sem somar duas vezes a sobreposição (o
 * Heitor, 17/12, fora da lista: "Corrigir"). Com dois atendimentos da mesma
 * pessoa ao mesmo tempo, um em cada unidade, cada unidade somava o seu nos
 * minutos agendados E tirava o da outra da capacidade: a mesma hora entrava
 * em cima e saía embaixo. E dois atendimentos dela sobrepostos na mesma
 * unidade somavam os dois trechos.
 */

const seg = zonedToUtc(2026, 10, 19) // segunda, 19/10/2026
const fim = new Date(seg.getTime() + 86_399_999)
const as = (hhmm: string) => `2026-10-19T${hhmm}:00-03:00`
const ag = (hhmm: string, min: number, profissionalId?: string, status = 'SCHEDULED') =>
  ({ start: as(hhmm), durationMin: min, status, profissionalId })
// O horário padrão: seg–sáb, 08–20 = 720 min no dia.
const umaPessoa = (ocupadoFora: { inicio: string; minutos: number; onde?: string }[] = []) =>
  ({ unidade: null, profissionais: [null], ocupadoFora: [ocupadoFora] })

describe('os minutos agendados', () => {
  it('a mesma pessoa com dois atendimentos sobrepostos: a sobreposição conta uma vez', () => {
    expect(minutosAgendadosNoPeriodo([ag('10:00', 60, 'p1'), ag('10:30', 60, 'p1')], seg, fim)).toBe(90)
  })

  it('pessoas diferentes no mesmo horário somam', () => {
    expect(minutosAgendadosNoPeriodo([ag('10:00', 60, 'p1'), ag('10:00', 60, 'p2')], seg, fim)).toBe(120)
  })

  it('o cancelado e a falta não entram', () => {
    expect(minutosAgendadosNoPeriodo([ag('10:00', 60, 'p1'), ag('10:30', 60, 'p1', 'CANCELLED'), ag('10:45', 60, 'p1', 'NO_SHOW')], seg, fim)).toBe(60)
  })
})

describe('o que ela tem em outra unidade ao mesmo tempo', () => {
  it('a hora que ela tem aqui não sai da capacidade daqui', () => {
    const aqui = [ag('10:00', 60, 'p1')]
    const fora = [{ inicio: as('10:00'), minutos: 60, onde: 'Água Verde' }]
    expect(foraSemOQueOcupaAqui(fora, aqui)).toEqual([])
    // Era 60 ÷ (720 − 60) = 9%; a hora está ocupada AQUI: 60 ÷ 720 = 8%.
    expect(occupancyPct(minutosAgendadosNoPeriodo(aqui, seg, fim), umaPessoa(foraSemOQueOcupaAqui(fora, aqui)), seg, fim)).toBe(8)
  })

  it('só a parte de fora que não cai sobre a daqui sai', () => {
    const r = foraSemOQueOcupaAqui([{ inicio: as('10:30'), minutos: 60, onde: 'Água Verde' }], [ag('10:00', 60, 'p1')])
    expect(r).toHaveLength(1)
    expect(new Date(r[0]!.inicio).toISOString()).toBe(new Date(as('11:00')).toISOString())
    expect(r[0]).toMatchObject({ minutos: 30, onde: 'Água Verde' })
  })

  it('o de fora que vai além dos dois lados vira dois pedaços', () => {
    const r = foraSemOQueOcupaAqui([{ inicio: as('09:00'), minutos: 180 }], [ag('10:00', 60, 'p1')])
    expect(r.map(b => [new Date(b.inicio).toISOString(), b.minutos])).toEqual([
      [new Date(as('09:00')).toISOString(), 60],
      [new Date(as('11:00')).toISOString(), 60],
    ])
  })

  it('o cancelado daqui não protege nada', () => {
    const fora = [{ inicio: as('10:00'), minutos: 60 }]
    expect(foraSemOQueOcupaAqui(fora, [ag('10:00', 60, 'p1', 'CANCELLED')])).toEqual(fora)
  })
})

describe('a Minha agenda (ocupacaoDoDia)', () => {
  it('os dela sobrepostos contam uma vez, e o de fora sobre eles não sai da capacidade', () => {
    // 10:00–11:30 dela aqui (90 min), e 10:00–11:00 em outra unidade: 90 ÷ 720 = 13%. Era 120 ÷ 660 = 18%.
    const pct = ocupacaoDoDia([ag('10:00', 60), ag('10:30', 60)],
      { unidade: null, profissional: null, ocupadoFora: [{ inicio: as('10:00'), minutos: 60 }] }, seg)
    expect(pct).toBe(13)
  })
})

describe('as telas usam a mesma conta', () => {
  const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
  it('a agenda da unidade', () => {
    expect(fonte('components/branch/agenda-calendar.tsx')).toMatch(/foraSemOQueOcupaAqui\(/)
  })
  it('o dashboard da unidade (com quem atende em cada agendamento)', () => {
    const f = fonte('app/[slug]/dashboard/page.tsx')
    expect(f).toMatch(/foraSemOQueOcupaAqui\(/)
    expect(f).toMatch(/profissionalId: a\.professional_id/)
  })
})

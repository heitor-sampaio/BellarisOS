import { describe, it, expect } from 'vitest'
import { sortearIntervalo, proximaAbertura, preverTermino, type DadosDaPrevisao } from '@/lib/campanhas/ritmo'

/** O ritmo da campanha por WhatsApp (o Heitor, 23/12: "um ritmo fixo, ou, variavel randomico"). */
const SP = 'America/Sao_Paulo'
const sp = (dia: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, dia, h + 3, m))

describe('o intervalo', () => {
  it('sorteia na faixa, com os dois extremos', () => {
    expect(sortearIntervalo(30, 60, () => 0)).toBe(30)
    expect(sortearIntervalo(30, 60, () => 0.999)).toBe(60)
    expect(sortearIntervalo(30, 60, () => 0.5)).toBe(45)
  })
  it('fixo é sempre o mesmo', () => {
    for (const s of [0, 0.4, 0.999]) expect(sortearIntervalo(45, 45, () => s)).toBe(45)
  })
})

describe('o horário permitido, no relógio da rede', () => {
  it('dentro do horário pode agora; no fim em ponto, já não', () => {
    expect(proximaAbertura(sp(23, 9), '09:00', '20:00', SP)).toBeNull()
    expect(proximaAbertura(sp(23, 19, 59), '09:00', '20:00', SP)).toBeNull()
    expect(proximaAbertura(sp(23, 20), '09:00', '20:00', SP)).toEqual(sp(24, 9))
  })
  it('antes de abrir, espera o mesmo dia; perto da meia-noite, o seguinte', () => {
    expect(proximaAbertura(sp(23, 7), '09:00', '20:00', SP)).toEqual(sp(23, 9))
    expect(proximaAbertura(sp(23, 23, 59), '09:00', '20:00', SP)).toEqual(sp(24, 9))
    expect(proximaAbertura(sp(24, 0, 1), '09:00', '20:00', SP)).toEqual(sp(24, 9))
  })
  it('em Manaus a hora é a de lá', () => {
    // 20:30 em Brasília são 19:30 em Manaus.
    expect(proximaAbertura(sp(23, 20, 30), '09:00', '20:00', 'America/Manaus')).toBeNull()
    expect(proximaAbertura(sp(23, 21), '09:00', '20:00', 'America/Manaus')).toEqual(sp(24, 10))
  })
})

describe('a previsão de término', () => {
  const base: DadosDaPrevisao = { faltam: 980, intervaloMin: 30, intervaloMax: 60, horaInicio: '09:00', horaFim: '20:00',
    maxPorDia: null, limiteEm24h: null, enviadasHoje: 0, agora: sp(23, 9), fuso: SP }
  const dia = (d: Date) => Number(new Intl.DateTimeFormat('en-CA', { timeZone: SP, day: 'numeric' }).format(d))
  it('980 a 45 segundos, de 09:00 às 20:00: termina no segundo dia', () => {
    const t = preverTermino(base)
    expect(dia(t)).toBe(24)
    // 880 cabem no primeiro dia; as 100 do segundo levam 74 minutos e 15 segundos.
    expect(t).toEqual(new Date(sp(24, 9).getTime() + 99 * 45_000))
  })
  it('com 200 por dia, no quinto; o que já saiu hoje conta', () => {
    expect(dia(preverTermino({ ...base, maxPorDia: 200 }))).toBe(27)
    expect(dia(preverTermino({ ...base, maxPorDia: 200, enviadasHoje: 200 }))).toBe(28)
  })
  it('com o limite de 250 da Meta e 1.000 pessoas, no quarto', () => {
    expect(dia(preverTermino({ ...base, faltam: 1000, limiteEm24h: 250 }))).toBe(26)
  })
  it('fora do horário começa na abertura; ninguém na fila termina agora', () => {
    expect(preverTermino({ ...base, faltam: 1, agora: sp(23, 21) })).toEqual(sp(24, 9))
    expect(preverTermino({ ...base, faltam: 0 })).toEqual(base.agora)
  })
})

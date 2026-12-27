import { describe, expect, it } from 'vitest'
import { custoPeloServidor } from '@/lib/custos/servidor-do-supabase'
import { montarCustos } from '@/lib/custos/montar'

/**
 * O Supabase calculado (o Heitor, 26/12/2026: "quero leitura automatica"):
 * enquanto a API de cobrança dele não abre, plano + servidor − crédito, pelo
 * tamanho que o próprio banco informa (90 conexões = Small).
 */
const lida = (dia: string, conexoes = 90) => ({ dia, conexoes, lidoEm: `${dia}T09:00:00.000Z` })

describe('o custo pelo tamanho do servidor', () => {
  it('o ciclo fechado cobra todas as horas: 25 + 744 h de Small − 10', () => {
    const r = custoPeloServidor([lida('2026-12-10')], new Date('2027-01-20T12:00:00Z'))
    expect(r['2027-01-01']).toEqual({ usd: expect.closeTo(30.3264, 4), origem: 'calculado' })
  })
  it('o ciclo aberto cobra até agora e diz quando fecha', () => {
    const r = custoPeloServidor([lida('2026-12-10'), lida('2026-12-26')], new Date('2026-12-26T21:00:00Z'))
    // 16 dias e 21 horas = 405 h.
    expect(r).toEqual({ '2027-01-01': { usd: 25, origem: 'calculado', fecha: '2027-01-10T00:00:00.000Z', lidoEm: '2026-12-26T09:00:00.000Z' } })
  })
  it('o servidor que cresceu no meio cobra cada tamanho pelos dias dele, e o dia sem leitura vale o anterior', () => {
    const r = custoPeloServidor([lida('2026-12-10'), lida('2026-12-25', 120)], new Date('2027-01-20T12:00:00Z'))
    expect(r['2027-01-01']).toMatchObject({ usd: expect.closeTo(25 + 360 * 0.0206 + 384 * 0.0822 - 10, 4) })
  })
  it('o ciclo que começou antes da primeira leitura fica sem valor, com o motivo', () => {
    const r = custoPeloServidor([lida('2026-12-12')], new Date('2027-01-20T12:00:00Z'))
    expect(r['2027-01-01']).toHaveProperty('motivo')
    expect(r['2027-02-01']).toHaveProperty('usd')
  })
  it('tamanho que não se reconhece: o motivo, nunca o preço de outro', () => {
    expect(custoPeloServidor([lida('2026-12-10', 100)], new Date('2026-12-26T21:00:00Z'))['2027-01-01']).toHaveProperty('motivo')
  })
  it('sem leitura nenhuma, nada', () => {
    expect(custoPeloServidor([], new Date('2026-12-26T21:00:00Z'))).toEqual({})
  })
})

describe('na montagem do mês', () => {
  const base = { meses: ['2027-01-01'], cotacao: 5, agora: new Date('2027-01-05T12:00:00Z'), pagantes: {}, railway: {}, openai: {}, digitados: [] }
  const supabase = (x: object) => montarCustos({ ...base, supabase: null, ...x })[0]!.linhas.find(l => l.servico === 'Supabase')!
  const calculado = { '2027-01-01': { usd: 30.33, origem: 'calculado' as const, fecha: '2027-01-10T00:00:00.000Z', lidoEm: '2027-01-05T09:00:00.000Z' } }

  it('o calculado entra quando a cobrança não vem, e a fatura vale sobre ele', () => {
    expect(supabase({ supabase: { erro: 'fechada' }, supabaseCalculado: calculado })).toMatchObject({ usd: 30.33, origem: 'calculado', motivo: null })
    expect(supabase({ supabase: { porMes: { '2027-01-01': { usd: 29, origem: 'fatura' } } }, supabaseCalculado: calculado })).toMatchObject({ usd: 29, origem: 'fatura' })
  })
  it('sem nenhum dos dois, o motivo de quem respondeu', () => {
    expect(supabase({ supabase: { erro: 'fechada' }, supabaseCalculado: { '2027-01-01': { motivo: 'sem leitura' } } })).toMatchObject({ usd: null, motivo: 'fechada' })
    expect(supabase({ supabaseCalculado: { '2027-01-01': { motivo: 'sem leitura' } } })).toMatchObject({ usd: null, motivo: 'sem leitura' })
  })
  it('a leitura do servidor que parou no ciclo aberto fica marcada; no fechado, não', () => {
    const agora = new Date('2027-01-09T12:00:00Z')
    expect(supabase({ agora, supabaseCalculado: calculado }).antiga).toBe(true)
    expect(supabase({ agora, supabaseCalculado: { '2027-01-01': { usd: 30, origem: 'calculado' } } }).antiga).toBe(false)
  })
})

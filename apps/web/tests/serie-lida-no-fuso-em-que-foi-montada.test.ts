import { describe, it, expect } from 'vitest'
import { inicioDosMeses, mesesDoFaturamento, pontosDaEvolucao } from '@/lib/metrics/evolucao'
import { montarBarras } from '@/lib/financeiro/barras'

/**
 * D1 da 54ª simulação: o banco monta cada fatia de `metrics_series` no fuso do
 * RECORTE (`fuso_do_recorte` das unidades pedidas), e a tela lia a fatia no
 * fuso do PORTAL. Com unidades de fusos diferentes (Manaus e Brasília), o
 * recorte é Brasília: a fatia de dezembro começa em 01/12 00:00 de Brasília
 * (03:00Z), que em Manaus ainda é 30/11, e o faturamento de dezembro caía em
 * novembro no "Meu faturamento" de quem está numa unidade de Manaus.
 * A fatia se lê no fuso em que foi montada (o `fuso` que a série traz).
 */
const SP = 'America/Sao_Paulo'
const MANAUS = 'America/Manaus'

describe('D1: a fatia da série se lê no fuso em que o banco a montou', () => {
  it('"Meu faturamento" em Manaus com a série montada em Brasília: dezembro fica em dezembro', () => {
    const agora = new Date('2026-12-01T16:00:00Z') // 01/12, 12:00 em Manaus
    const meses = mesesDoFaturamento([{ bucket: '2026-12-01T03:00:00+00:00', revenue: 1230, expenses: 0, fuso: SP }], agora, MANAUS)
    expect(meses).toHaveLength(6)
    expect(meses[5]!.value).toBe(1230)
    expect(meses[4]!.value).toBe(0)
  })

  it('a janela dos 6 meses começa na virada do mês mais antigo no relógio de cada unidade do dinheiro (FU-03)', () => {
    const agora = new Date('2026-12-01T16:00:00Z')
    // Portal de Manaus, dinheiro em Manaus e em Brasília: o 01/07 começa às
    // 03:00Z em Brasília, uma hora antes da virada de Manaus (04:00Z). A venda
    // de 00:30 de Brasília no dia 1º entra na primeira barra.
    expect(inicioDosMeses(agora, MANAUS, [MANAUS, SP]).toISOString()).toBe('2026-07-01T03:00:00.000Z')
    expect(mesesDoFaturamento([{ bucket: '2026-07-01T03:00:00+00:00', revenue: 70, expenses: 0, fuso: SP }], agora, MANAUS)[0]!.value).toBe(70)
    // Só Manaus: a virada de Manaus.
    expect(inicioDosMeses(agora, MANAUS, [MANAUS]).toISOString()).toBe('2026-07-01T04:00:00.000Z')
    // Na virada do mês em Manaus (30/11 23:30), os 6 meses ainda são jun a nov, em todo relógio.
    expect(inicioDosMeses(new Date('2026-12-01T03:30:00Z'), MANAUS, [MANAUS, SP]).toISOString()).toBe('2026-06-01T03:00:00.000Z')
  })

  it('sem o fuso na série, lê no da tela (como antes)', () => {
    const agora = new Date('2026-12-15T16:00:00Z')
    const meses = mesesDoFaturamento([{ bucket: '2026-12-01T04:00:00+00:00', revenue: 50, expenses: 0 }], agora, MANAUS)
    expect(meses[5]!.value).toBe(50)
  })

  it('o gráfico por hora do Financeiro: a hora da fatia é a do fuso dela', () => {
    // 10:00 em Manaus = 14:00Z = 11:00 em Brasília: a barra é a das 10h.
    const barras = montarBarras(
      [{ bucket: '2026-12-01T14:00:00+00:00', revenue: 100, expenses: 0, fuso: MANAUS } as Parameters<typeof montarBarras>[0][number]],
      'today', '2026-12-01T03:00:00Z', new Date('2026-12-01T20:00:00Z'), SP)
    expect(barras[10]!.income).toBe(100)
    expect(barras[11]!.income).toBe(0)
  })

  it('a evolução por dia: a fatia de 01/12 em Brasília, na tela de Manaus, é 01/12', () => {
    const pontos = pontosDaEvolucao(
      [{ bucket: '2026-12-01T03:00:00+00:00', revenue: 80, expenses: 0, fuso: SP }],
      { granularidade: 'day', de: new Date('2026-11-30T04:00:00Z'), ate: new Date('2026-12-02T03:59:59.999Z') },
      [], MANAUS)
    expect(pontos.map(p => [p.rotulo, p.revenue])).toEqual([['30/11', 0], ['01/12', 80]])
  })
})

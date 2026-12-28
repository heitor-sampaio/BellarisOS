import { describe, it, expect } from 'vitest'
import { gastoDoCopilotPorMes } from '@/lib/custos/copilot'
import { montarRelatorio, type MesDoBanco, type RelatorioDoBanco } from '@/lib/relatorios/comercial'

/** O gasto com o Copilot é um só, o real quando houver, na Receita e nos Custos (plano de 28/12/2026). */
const estimado = [
  { mes: '2026-10-01', custoUsd: 1 }, { mes: '2026-11-01', custoUsd: 4 }, { mes: '2026-12-01', custoUsd: 2 },
]
describe('gastoDoCopilotPorMes', () => {
  it('com a leitura da OpenAI, o real; o mês corrente é "até agora" e o fechado sem gasto não é um custo', () => {
    expect(gastoDoCopilotPorMes({ porMes: { '2026-11-01': 5 } }, estimado, '2026-12-01')).toEqual({
      '2026-11-01': { usd: 5, origem: 'real' }, '2026-12-01': { usd: 0, origem: 'ate-agora' },
    })
  })
  it.each([[null], [{ erro: 'caiu' }]])('sem ela (%j), o estimado', real => {
    expect(gastoDoCopilotPorMes(real, [...estimado, { mes: '2026-09-01', custoUsd: null }], '2026-12-01')).toEqual({
      '2026-10-01': { usd: 1, origem: 'estimado' }, '2026-11-01': { usd: 4, origem: 'estimado' }, '2026-12-01': { usd: 2, origem: 'estimado' },
    })
  })
})

const mes = (m: string, usd: number | null, redes: number, fechado = true): MesDoBanco => ({
  mes: m, fechado, mrr_fim: 0, pagantes_inicio: 0, pagantes_fim: 0, novo: 0, reativado: 0, expansao: 0, contracao: 0,
  perdido: 0, perdidas: 0, testes_iniciados: 0, convertidas: 0, recebido: 0, copilot_tokens: 0, copilot_usd: usd, copilot_redes: redes,
})
const banco = (meses: MesDoBanco[]): RelatorioDoBanco => ({
  agora: { mrr: 0, pagantes: 0, em_atraso: 0, mrr_em_atraso: 0, vencido: 0, cortesia: 0, sem_cobranca: 0, valor_sem_cobranca: 0, em_teste: 0, testes_encerrados_12m: 0, convertidas_12m: 0 },
  por_plano: [], meses,
})

describe('a Receita com o gasto dos Custos', () => {
  it('troca o gasto pelo real e rateia o médio na proporção do estimado de cada rede', () => {
    // Dezembro: a fatura foi US$ 6 e o estimado de TODAS as redes, US$ 3, dos quais 2 das duas redes que contam.
    const r = montarRelatorio(banco([mes('2026-12', 2, 2, false), mes('2026-11', 1, 1)]), {
      gasto: { '2026-12-01': { usd: 6, origem: 'ate-agora' } }, estimado: { '2026-12-01': 3, '2026-11-01': 1 },
    })
    expect(r.copilot).toMatchObject({ usd: 6, medioUsd: 2 })
    expect(r.copilotEstimado).toBe(false)
    expect(r.meses.map(m => [m.mes, m.copilot_usd, m.copilotMedioUsd])).toEqual([['2026-12', 6, 2], ['2026-11', null, null]])
  })
  it('sem o gasto dos Custos (o cenário fechado dos testes), o estimado do banco', () => {
    const r = montarRelatorio(banco([mes('2026-12', 2, 2, false)]))
    expect(r.copilot).toMatchObject({ usd: 2, medioUsd: 1 })
    expect(r.copilotEstimado).toBe(true)
  })
})

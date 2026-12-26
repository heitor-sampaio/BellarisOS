import { describe, it, expect } from 'vitest'
import { conferirCiclos, mesDoCiclo, valorDoCiclo, valorDoConsumo } from '@/lib/custos/railway'

/**
 * A Railway na aba Custos (o Heitor, 26/12/2026: "muda o desenho para a railway
 * automática"). O consumo vem do serviço Custos Cron; os números do ciclo de
 * 27/10 a 27/11 são os reais, conferidos com a fatura de US$ 10,86.
 */
const BELLARIS = { MEMORY_USAGE_GB: 23757.29, CPU_USAGE: 497.695, NETWORK_TX_GB: 17.919, DISK_USAGE_GB: 0, BACKUP_USAGE_GB: 0 }
const CONTA    = { MEMORY_USAGE_GB: 42527.41, CPU_USAGE: 508.303, NETWORK_TX_GB: 18.509, DISK_USAGE_GB: 0, BACKUP_USAGE_GB: 0 }
const ciclo = (x = {}) => ({
  inicio: '2026-10-27T14:29:59.000Z', fim: '2026-11-27T14:29:59.000Z', fechado: true,
  projeto: BELLARIS, conta: CONTA, faturaCentavos: 1086 as number | null, ...x,
})

describe('o valor do consumo pela tabela da Railway', () => {
  it('memória, processador e tráfego do ciclo conferido', () => {
    expect(valorDoConsumo(BELLARIS)).toBeCloseTo(6.63, 2)
    expect(valorDoConsumo(CONTA)).toBeCloseTo(11.01, 2)
  })
  it('disco e backup a US$ 0,15 por GB no mês de 43.200 minutos', () => {
    expect(valorDoConsumo({ DISK_USAGE_GB: 43200, BACKUP_USAGE_GB: 43200 })).toBeCloseTo(0.30, 6)
  })
  it('medida sem preço: sem valor, nunca um pedaço da conta', () => {
    expect(valorDoConsumo({ ...BELLARIS, GPU_USAGE: 1 })).toBeNull()
  })
})

describe('o valor do ciclo', () => {
  it('fechado: a fatura rateada pela parte do BellarisOS', () => {
    const v = valorDoCiclo(ciclo())
    expect(v?.origem).toBe('fatura')
    expect(v?.usd).toBeCloseTo(10.86 * 6.6256 / 11.0046, 2)
  })
  it('aberto: o consumo até agora, mesmo com uma fatura informada', () => {
    const v = valorDoCiclo(ciclo({ fechado: false }))
    expect(v).toEqual({ usd: valorDoConsumo(BELLARIS), origem: 'ate-agora' })
  })
  it('fechado sem fatura, ou com uma longe do consumo: o calculado', () => {
    for (const faturaCentavos of [null, 11, 9999]) expect(valorDoCiclo(ciclo({ faturaCentavos }))?.origem).toBe('calculado')
  })
  it('consumo abaixo da mensalidade: a fatura mínima de US$ 5 se rateia', () => {
    const v = valorDoCiclo(ciclo({ projeto: { NETWORK_TX_GB: 20 }, conta: { NETWORK_TX_GB: 40 }, faturaCentavos: 500 }))
    expect(v).toEqual({ usd: 2.5, origem: 'fatura' })
  })
  it('o mês é o do dia em que o ciclo fecha, em Brasília', () => {
    expect(mesDoCiclo('2026-11-27T14:29:59.000Z')).toBe('2026-11-01')
    expect(mesDoCiclo('2026-12-01T01:00:00.000Z')).toBe('2026-11-01')
  })
})

describe('o que a rota aceita do serviço', () => {
  it('ciclos bem formados', () => {
    expect(conferirCiclos({ ciclos: [ciclo()] })).toEqual([ciclo()])
  })
  it('recusa corpo vazio, número inválido, projeto maior que a conta e datas trocadas', () => {
    const ruins = [null, {}, { ciclos: [] }, { ciclos: [ciclo({ projeto: { CPU_USAGE: -1 } })] }, { ciclos: [ciclo({ conta: { CPU_USAGE: 'x' } })] },
      { ciclos: [ciclo({ projeto: CONTA, conta: BELLARIS })] }, { ciclos: [ciclo({ fim: '2026-10-01T00:00:00Z' })] },
      { ciclos: [ciclo({ projeto: { GPU_USAGE: 1 }, conta: { GPU_USAGE: 1 } })] }, { ciclos: [ciclo({ faturaCentavos: 1.5 })] }]
    for (const r of ruins) expect(conferirCiclos(r), JSON.stringify(r)).toBeNull()
  })
  it('recusa a leitura em que o projeto não gastou nada: seria um zero no lugar do valor bom', () => {
    expect(conferirCiclos({ ciclos: [ciclo({ projeto: {} })] })).toBeNull()
  })
  it('recusa a leitura sem consumo nenhum: ela apagaria o valor bom', () => {
    expect(conferirCiclos({ ciclos: [ciclo({ projeto: { CPU_USAGE: 0 }, conta: { CPU_USAGE: 0 } })] })).toBeNull()
  })
})

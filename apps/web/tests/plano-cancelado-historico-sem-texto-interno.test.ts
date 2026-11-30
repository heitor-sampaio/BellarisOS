import { describe, it, expect } from 'vitest'
import { historicoDoCancelamento } from '@/lib/pacotes/cancelamento'

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`

/**
 * A8 da 52ª, o lado do plano (E07; princípio 7): o histórico da ficha dizia
 * "R$ 150,00 estornados (o pagamento inteiro estornado e o usado lançado de
 * novo)" — a mecânica do estorno, texto interno. O histórico diz o que
 * aconteceu com a cliente: o que voltou a ela. Os dois lançamentos (o estorno e
 * o usado lançado de novo) seguem no Financeiro, cada um com a sua linha.
 */
describe('o histórico do plano cancelado sem a mecânica do estorno (A8)', () => {
  const base = { cancelado_em: '2026-11-30T12:00:00Z', cancelamento_motivo: 'Mudou de cidade' }
  it('estorno inteiro com o usado lançado de novo: "R$ 150,00 estornados"', () => {
    const h = historicoDoCancelamento({ ...base, cancelamento: { destino: 'ESTORNO', estorno: 'INTEIRO', devolver: 150, restantes: 2 } }, 'Manchas', brl, 'Plano')
    expect(h!.subtitle).toBe('2 sessões canceladas · R$ 150,00 estornados · Motivo: Mudou de cidade')
    expect(h!.subtitle).not.toMatch(/lançado de novo/)
  })
  it('o parcial fica como era', () => {
    const h = historicoDoCancelamento({ ...base, cancelamento: { destino: 'ESTORNO', estorno: 'PARCIAL', devolver: 150, restantes: 1 } }, 'Manchas', brl, 'Plano')
    expect(h!.subtitle).toBe('1 sessão cancelada · R$ 150,00 estornados · Motivo: Mudou de cidade')
  })
})

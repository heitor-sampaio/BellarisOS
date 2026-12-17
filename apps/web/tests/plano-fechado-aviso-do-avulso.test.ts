import { describe, it, expect } from 'vitest'
import { textoDoPlano, type PlanoComOProcedimento } from '@/lib/checkout/plano-e-avulso'

/**
 * PL-23 (o Heitor, 17/12, fora da lista: "Corrigir"): agendar avulso um
 * procedimento que está num plano da cliente avisa "Agendar pelo plano?
 * Avulso, ele é cobrado à parte." O plano fechado dizia outra coisa ("Agendar
 * pela sessão do plano? Avulso, ele é cobrado de novo.").
 */
const plano = (status: 'PROPOSED' | 'ACCEPTED'): PlanoComOProcedimento =>
  ({ id: 'p', nome: null, status, procedimento: 'Bioestimulador', sessoes: 2, valor: 3600 })

describe('o aviso do avulso com plano', () => {
  it('no plano fechado, o texto da regra', () => {
    const t = textoDoPlano('Rosana', plano('ACCEPTED'))
    expect(t).toMatch(/Agendar pelo plano\? Avulso, ele é cobrado à parte\.$/)
    expect(t).not.toMatch(/cobrado de novo|pela sessão do plano/)
  })

  it('no proposto, o mesmo fim', () => {
    expect(textoDoPlano('Rosana', plano('PROPOSED'))).toMatch(/Agendar pelo plano\? Avulso, ele é cobrado à parte\.$/)
  })
})

import { describe, it, expect } from 'vitest'
import { oQueMudouNosAdicionais } from '@/lib/redes/texto-do-agendado'

/**
 * O aviso do sino quando a mudança agendada só nos adicionais passa a valer
 * (revisão final de 09/12): "Sua assinatura mudou: <o que mudou>.". Curto, e
 * só o que de fato mudou entre antes e depois.
 */
describe('o que mudou nos adicionais', () => {
  it('a conexão de WhatsApp que sai, no singular e no plural', () => {
    expect(oQueMudouNosAdicionais({ whatsapp: { quantidade: 2 } }, { whatsapp: { quantidade: 1 } }))
      .toBe('Sua assinatura mudou: 1 conexão de WhatsApp adicional.')
    expect(oQueMudouNosAdicionais({ whatsapp: { quantidade: 3 } }, { whatsapp: { quantidade: 2 } }))
      .toBe('Sua assinatura mudou: 2 conexões de WhatsApp adicionais.')
    expect(oQueMudouNosAdicionais({ whatsapp: { quantidade: 2 } }, {}))
      .toBe('Sua assinatura mudou: sem conexão de WhatsApp adicional.')
  })
  it('o Copilot avulso que sai, junto com a conexão', () => {
    expect(oQueMudouNosAdicionais({ copilot: { quantidade: 1 } }, {})).toBe('Sua assinatura mudou: sem o Copilot avulso.')
    expect(oQueMudouNosAdicionais({ whatsapp: { quantidade: 1 }, copilot: { quantidade: 1 } }, {}))
      .toBe('Sua assinatura mudou: sem conexão de WhatsApp adicional, sem o Copilot avulso.')
  })
  it('nada mudou (a redução não coube e saiu do agendado): sem aviso', () => {
    expect(oQueMudouNosAdicionais({ whatsapp: { quantidade: 2 } }, { whatsapp: { quantidade: 2 } })).toBeNull()
    expect(oQueMudouNosAdicionais(null, null)).toBeNull()
  })
})

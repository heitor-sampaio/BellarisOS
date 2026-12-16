import { describe, it, expect } from 'vitest'
import { opcoesDeProfissional, profissionalDeQuemMonta, recusaDeTrocarAProfissional } from '@/lib/plano-de-tratamento/profissional'

/**
 * R109 (o Heitor, 16/12: "O plano mostra e deixa trocar a profissional (a
 * proposta)"). A proposta: "o plano mostra a profissional responsável e deixa
 * trocar, entre quem atende na unidade, até o contrato ser assinado. Quem monta
 * e atende já vem escolhido; se quem monta não atende, o plano pede para
 * escolher. Os planos que já existem ficam como estão."
 */
const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'

describe('R109: quem vem escolhida no plano novo', () => {
  it('quem monta e atende na unidade do plano já vem escolhida', () => {
    expect(profissionalDeQuemMonta({ internalUserId: 'ana', atendeEm: [A] }, A)).toBe('ana')
  })
  it('quem monta sem atender naquela unidade deixa por escolher', () => {
    expect(profissionalDeQuemMonta({ internalUserId: 'ana', atendeEm: [] }, A)).toBeNull()
    expect(profissionalDeQuemMonta({ internalUserId: 'ana', atendeEm: [B] }, A)).toBeNull()
    expect(profissionalDeQuemMonta({ internalUserId: null, atendeEm: [A] }, A)).toBeNull()
  })
})

describe('R109: até quando se troca', () => {
  it('antes do contrato assinado troca, inclusive com o plano aceito', () => {
    for (const status of ['DRAFT', 'PROPOSED', 'ACCEPTED']) {
      expect(recusaDeTrocarAProfissional({ status, contratoAssinado: false })).toBeNull()
    }
  })
  it('com o contrato assinado não troca', () => {
    expect(recusaDeTrocarAProfissional({ status: 'ACCEPTED', contratoAssinado: true })).toMatch(/contrato deste plano já foi assinado/)
  })
  it('o plano concluído, cancelado ou recusado não muda (PL-15)', () => {
    for (const status of ['COMPLETED', 'CANCELLED', 'REJECTED']) {
      expect(recusaDeTrocarAProfissional({ status, contratoAssinado: false })).toMatch(/já foi fechado/)
    }
  })
})

describe('R109: as opções da lista', () => {
  const atendem = [{ id: 'bia', name: 'Bia' }, { id: 'caio', name: 'Caio' }]
  it('são quem atende na unidade', () => {
    expect(opcoesDeProfissional(atendem, null)).toEqual(atendem)
    expect(opcoesDeProfissional(atendem, { id: 'bia', name: 'Bia' })).toEqual(atendem)
  })
  it('a do plano que já existe continua na lista, mesmo sem atender', () => {
    expect(opcoesDeProfissional(atendem, { id: 'ana', name: 'Ana' })).toEqual([{ id: 'ana', name: 'Ana' }, ...atendem])
  })
})

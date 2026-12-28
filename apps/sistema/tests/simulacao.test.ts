import { describe, it, expect } from 'vitest'
import { apareceNaLista, redesPorPlano } from '@/lib/redes/simulacao'

/** O Heitor, 28/12/2026: "pode esconder as simulações" (era "não tira as redes de teste em nada", 02/12). */
describe('que redes a lista mostra', () => {
  const nomes = ['Clínica Bela', '[sim] Rede', '[e2e] Rede']
  const lista = (f: { sim?: string; teste?: string }) => nomes.filter(n => apareceNaLista(n, f))
  it('sem pedir, só as de verdade', () => expect(lista({})).toEqual(['Clínica Bela']))
  it('?sim=1 traz as simulações', () => expect(lista({ sim: '1' })).toEqual(['Clínica Bela', '[sim] Rede']))
  it('?teste=1 traz as do E2E', () => expect(lista({ teste: '1' })).toEqual(['Clínica Bela', '[e2e] Rede']))
  it('outro valor não traz nada', () => expect(lista({ sim: '0', teste: 'x' })).toEqual(['Clínica Bela']))
})

describe('quantas redes cada plano tem', () => {
  it('conta as de verdade, nunca a simulação nem a assinatura sem plano', () => {
    const quantas = redesPorPlano([
      { plan_id: 'a', tenants: { name: 'Clínica Bela' } },
      { plan_id: 'a', tenants: { name: '[sim] Rede' } },
      { plan_id: 'b', tenants: { name: 'Clínica Flor' } },
      { plan_id: null, tenants: { name: 'Clínica Sol' } },
    ])
    expect([...quantas]).toEqual([['a', 1], ['b', 1]])
  })
})

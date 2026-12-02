import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unidadeQueOPdvAbre } from '@/lib/pdv/situacoes'

/**
 * O PDV da rede abria na primeira unidade da lista (Boa Vista, "Nenhuma comanda
 * aberta"), e a comanda de Manaus ficava atrás da troca de unidade (A10 da 58ª;
 * princípio 7, "o caso comum aparece"). Sem unidade no endereço, ele abre na
 * primeira unidade com comanda aberta, como o Fechamento da rede abre na que
 * teve movimento (A45 da 8ª). Decisão do Claude, 01/12.
 */
const U = [{ id: 'bv', slug: 'boa-vista' }, { id: 'mao', slug: 'manaus' }, { id: 'rb', slug: 'rio-branco' }]

describe('em qual unidade o PDV da rede abre', () => {
  it('sem unidade pedida, na primeira com comanda aberta', () => {
    expect(unidadeQueOPdvAbre(U, undefined, { bv: 0, mao: 1, rb: 2 }).id).toBe('mao')
  })
  it('sem comanda aberta em nenhuma, na primeira', () => {
    expect(unidadeQueOPdvAbre(U, undefined, { bv: 0, mao: 0, rb: 0 }).id).toBe('bv')
    expect(unidadeQueOPdvAbre(U, undefined, {}).id).toBe('bv')
  })
  it('a unidade pedida (id ou endereço) vence, com ou sem comanda', () => {
    expect(unidadeQueOPdvAbre(U, 'bv', { bv: 0, mao: 1 }).id).toBe('bv')
    expect(unidadeQueOPdvAbre(U, 'rio-branco', { mao: 1 }).id).toBe('rb')
  })
  it('pedida fora da lista: como sem pedido', () => {
    expect(unidadeQueOPdvAbre(U, 'outra', { rb: 3 }).id).toBe('rb')
  })
})

describe('a página do PDV da rede usa a regra', () => {
  it('conta as abertas de cada unidade só quando não há unidade pedida', () => {
    const f = readFileSync(join(__dirname, '..', 'app', 'admin', 'pdv', 'page.tsx'), 'utf8')
    expect(f).toMatch(/unidadeQueOPdvAbre\(unidades, sp\.unidade, /)
  })
})

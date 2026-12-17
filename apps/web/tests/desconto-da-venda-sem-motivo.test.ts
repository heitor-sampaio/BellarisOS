import { describe, it, expect } from 'vitest'
import { textosDosDescontos } from '@/lib/financeiro/desconto-do-lancamento'

/**
 * AG-56 (o Heitor, 17/12, fora da lista: "Corrigir"): o Financeiro e o
 * Histórico do app mostravam o valor cobrado do pré-pago (R$ 180,00), mas não
 * o desconto (R$ 20,00). A venda guarda o desconto nela, e o texto só saía no
 * lançamento que levava o MOTIVO: sem motivo, nada. O atendimento recebido no
 * PDV mostra "Desconto R$ 20,00" mesmo sem motivo; a venda também, uma vez,
 * no primeiro lançamento dela.
 */
const sp = (s: string | undefined) => s?.replace(/ /g, ' ')
const l = (x: Record<string, unknown> & { id: string }) => ({ sale_discount: 0, desconto_motivo: null, ...x })

describe('o desconto da venda sem motivo', () => {
  it('o pré-pago com desconto e sem motivo mostra o desconto', () => {
    const t = textosDosDescontos([l({ id: 'pp', procedure_sale_id: 'v1' })], new Map([['v1', 20]]))
    expect(sp(t.pp)).toBe('Desconto R$ 20,00')
  })

  it('uma vez por venda: no primeiro lançamento (a primeira parcela)', () => {
    const t = textosDosDescontos([
      l({ id: 'p2', client_package_id: 'pk', parcela_numero: 2, parcela_total: 2 }),
      l({ id: 'p1', client_package_id: 'pk', parcela_numero: 1, parcela_total: 2 }),
    ], new Map([['pk', 50]]))
    expect(sp(t.p1)).toBe('Desconto R$ 50,00')
    expect(t.p2).toBeUndefined()
  })

  it('com motivo, continua no lançamento do motivo', () => {
    const t = textosDosDescontos([
      l({ id: 'a', product_sale_id: 'ps', parcela_numero: 1 }),
      l({ id: 'b', product_sale_id: 'ps', parcela_numero: 2, desconto_motivo: 'Kit' }),
    ], new Map([['ps', 10]]))
    expect(sp(t.b)).toBe('Desconto R$ 10,00 · Kit')
    expect(t.a).toBeUndefined()
  })

  it('a primeira da venda vem do banco quando a lista não a tem (o recibo da parcela 2 não repete o desconto)', () => {
    const valor = new Map([['pk', 50]])
    const primeiro = new Map([['pk', 'p1']])
    expect(textosDosDescontos([l({ id: 'p2', client_package_id: 'pk', parcela_numero: 2 })], valor, primeiro)).toEqual({})
    expect(sp(textosDosDescontos([l({ id: 'p1', client_package_id: 'pk', parcela_numero: 1 })], valor, primeiro).p1)).toBe('Desconto R$ 50,00')
  })

  it('o estorno da venda não leva o desconto', () => {
    const t = textosDosDescontos([
      l({ id: 'e', procedure_sale_id: 'v3', category: 'Estorno', created_at: '2026-12-01T10:00:00Z' }),
      l({ id: 'r', procedure_sale_id: 'v3', created_at: '2026-12-02T10:00:00Z' }),
    ], new Map([['v3', 20]]))
    expect(t.e).toBeUndefined()
    expect(sp(t.r)).toBe('Desconto R$ 20,00')
  })

  it('a venda sem desconto não diz nada', () => {
    expect(textosDosDescontos([l({ id: 'z', procedure_sale_id: 'v2' })], new Map([['v2', 0]]))).toEqual({})
  })
})

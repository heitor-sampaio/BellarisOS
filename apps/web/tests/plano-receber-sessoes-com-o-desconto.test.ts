import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sessoesComODesconto } from '@/lib/checkout/sessoes-com-o-desconto'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

const sessao = (id: string, ...precos: number[]) => ({ id, procedures: precos.map(price => ({ price })) })

/**
 * DP-07 (catálogo de Vendas e financeiro): do aceite em diante a comanda, a
 * agenda, a ficha, o app e o contrato mostram o preço com desconto, rateado
 * pelos procedimentos pelo maior resto (`plano_aplicar_desconto`; o centavo do
 * desempate na primeira — decisão do Claude 11 da 52ª). D6 da 52ª: o "Receber o
 * plano" listava cada sessão ao preço de TABELA (200, 350) enquanto o banco, o
 * contrato e o app tinham 180 e 315 — a mesma sessão com dois preços. As
 * sessões do "Receber o plano" passam a ter o preço com o desconto da tela
 * (o mesmo rateio do banco), e somam o total.
 */
describe('o "Receber o plano" mostra cada sessão com o desconto (D6)', () => {
  it('E01: 200×3 e 350×2 com 10% → 180×3 e 315×2', () => {
    const s = sessoesComODesconto([sessao('a', 200), sessao('b', 200), sessao('c', 200), sessao('d', 350), sessao('e', 350)], 1170)
    expect(s.map(x => x.totalPrice)).toEqual([180, 180, 180, 315, 315])
  })
  it('E02: 150, 150, 350 por 600 → 138,46, 138,46, 323,08 (o centavo no maior resto)', () => {
    const s = sessoesComODesconto([sessao('a', 150), sessao('b', 150), sessao('c', 350)], 600)
    expect(s.map(x => x.totalPrice)).toEqual([138.46, 138.46, 323.08])
  })
  it('o rateio é por procedimento, como o banco: a sessão soma os dela', () => {
    const s = sessoesComODesconto([sessao('a', 100, 100), sessao('b', 100)], 200)
    expect(s.map(x => x.procedures.map(p => p.price))).toEqual([[66.67, 66.67], [66.66]])
    expect(s.map(x => x.totalPrice)).toEqual([133.34, 66.66])
  })
  it('no empate, o centavo vai na primeira sessão', () => {
    const s = sessoesComODesconto([sessao('a', 100), sessao('b', 100), sessao('c', 100)], 200)
    expect(s.map(x => x.totalPrice)).toEqual([66.67, 66.67, 66.66])
  })
  it('sem desconto, os preços ficam', () => {
    const s = sessoesComODesconto([sessao('a', 150), sessao('b', 350)], 500)
    expect(s.map(x => x.totalPrice)).toEqual([150, 350])
  })
  it('a tela do "Receber o plano" lista as sessões pelo rateio do desconto escolhido', () => {
    const t = ler('components/branch/checkout-wizard.tsx')
    expect(t).toMatch(/sessoesComODesconto\(plan\.sessions, contaDesc\.liquido\)/)
  })
})

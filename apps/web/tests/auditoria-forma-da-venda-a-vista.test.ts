import { describe, it, expect } from 'vitest'
import { gruposDaAuditoria } from '@/lib/auditoria/frase'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * R95 (o Heitor, 10/12: "A venda diz a forma (a proposta)"): a venda paga à
 * vista dizia só "Vendeu o pacote X (R$ 420,00)", igual no Pix, no dinheiro e
 * no crédito 3x. Agora diz como foi paga; com duas formas, quanto em cada uma.
 * Vale para o pacote, o pré-pago e o crédito interno.
 */

const sp = (s: string) => s.replace(/[  ]/g, ' ')

let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-10T14:12:09.123Z', branch_id: 'bM', client_id: 'cB', tabela: 'tags', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Caio', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cB: 'Bárbara Lima' }, membros: {}, unidades: { bM: 'Moinhos' },
  produtos: {}, pacotes: { pk1: 'Pele Nova' },
}
const grupos = (rs: RegistroDaAuditoria[]) => gruposDaAuditoria(rs, nomes, '/admin/auditoria', null)
const pago = (forma: string, valor: number, extra: Record<string, unknown> = {}) => r({ tabela: 'financial_transactions',
  depois: { type: 'INCOME', amount: valor, payment_method: forma, paid_at: '2026-12-10T14:12:00Z', category: 'Serviços', ...extra } })
const pacote = [r({ tabela: 'comandas', depois: { status: 'PAGA' } }),
  r({ tabela: 'client_packages', depois: { price: 420, package_id: 'pk1', status: 'ACTIVE' } })]

describe('R95: a venda paga à vista diz a forma', () => {
  it('o pacote no Pix', () => {
    expect(sp(grupos([pago('PIX', 420), ...pacote])[0]!.oQue))
      .toBe('Vendeu o pacote Pele Nova (R$ 420,00), pago no Pix — Bárbara Lima')
  })
  it('o pacote no crédito 3x', () => {
    expect(sp(grupos([pago('CREDIT_CARD', 420, { cartao_vezes: 3 }), ...pacote])[0]!.oQue))
      .toBe('Vendeu o pacote Pele Nova (R$ 420,00), pago no Crédito 3x — Bárbara Lima')
  })
  it('com duas formas, quanto em cada uma', () => {
    expect(sp(grupos([pago('CASH', 120), pago('PIX', 300), ...pacote])[0]!.oQue))
      .toBe('Vendeu o pacote Pele Nova (R$ 420,00), pago em Dinheiro R$ 120,00 e Pix R$ 300,00 — Bárbara Lima')
  })
  it('o pré-pago e o crédito interno também', () => {
    const prePago = grupos([pago('DEBIT_CARD', 250), r({ tabela: 'comandas', depois: { status: 'PAGA' } }),
      r({ tabela: 'procedure_sale_units' }), r({ tabela: 'procedure_sales', depois: { price: 250, quantity: 1 } })])
    expect(sp(prePago[0]!.oQue)).toBe('Vendeu o pré-pago de 1 sessão (R$ 250,00), pago no Débito — Bárbara Lima')
  })
})

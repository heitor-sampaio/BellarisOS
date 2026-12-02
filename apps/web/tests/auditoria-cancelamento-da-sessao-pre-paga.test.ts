import { describe, it, expect } from 'vitest'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A4 da 61ª simulação (AD-13, AD-04; vizinha da AD-15): cancelar a sessão 2 do pré-pago da C06 saía "Estornou um
 * pagamento (R$ 150,00 · Pix)" e, no detalhe, "Editou a sessão pré-paga (motivo do cancelamento, cancelamento,
 * quem cancelou e situação)". A frase do cancelamento (A10 da 35ª) esperava a situação `CANCELLED`, mas a sessão
 * do pré-pago grava `CANCELADA` (`procedimento_cancelar_unidade_devolvendo`; a situação de antes é `DISPONIVEL`).
 * O cancelamento se lê como cancelamento, com os valores que o banco grava.
 */
const sp = (s: string | undefined) => (s ?? '').replace(/[  ]/g, ' ')
let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-02T10:34:00.000Z', branch_id: 'bA', client_id: 'cA', tabela: 'appointments', operacao: 'editou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Josélia', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cA: 'Cecília Prado' }, membros: {}, unidades: { bA: 'Centro' },
  motivosDaVendaCancelada: { su2: 'Mudou de cidade' },
  sessoesDoPrePago: { su2: 'a sessão 2 do pré-pago de Limpeza de pele' },
}
const sessaoCancelada = () => r({
  tabela: 'procedure_sale_units', registro_id: 'su2',
  colunas: ['status', 'cancelled_at', 'cancelled_by', 'cancel_reason', 'cancelamento'],
  antes: { status: 'DISPONIVEL' }, depois: { status: 'CANCELADA' },
})
const estornoParcial = (valor: number) => r({
  tabela: 'financial_transactions', operacao: 'criou',
  depois: { category: 'Estorno', amount: valor, type: 'EXPENSE', payment_method: 'PIX', paid_at: '2026-12-02T10:34:00Z' },
})

describe('A4 da 61ª: a sessão do pré-pago cancelada, com a situação que o banco grava', () => {
  it('a gravação é "Cancelou a sessão…", com o motivo e o estorno — não "Estornou um pagamento"', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria([estornoParcial(150), sessaoCancelada()], nomes, '/admin/auditoria', null)
    expect(sp(g?.oQue)).toBe('Cancelou a sessão 2 do pré-pago de Limpeza de pele (motivo: Mudou de cidade) e estornou R$ 150,00 — Cecília Prado')
  })
  it('o detalhe da sessão também é o cancelamento, não "Editou a sessão pré-paga (…)"', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(sp(fraseDaAuditoria(sessaoCancelada(), nomes)))
      .toBe('Cancelou a sessão 2 do pré-pago de Limpeza de pele (motivo: Mudou de cidade) — Cecília Prado')
  })
})

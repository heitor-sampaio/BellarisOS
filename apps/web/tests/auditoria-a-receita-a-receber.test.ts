import { describe, it, expect } from 'vitest'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * R80 (o Heitor, 02/12, na página das perguntas: "\"Lançou R$ 150,00 a receber
 * (Serviços)\" (a proposta)"), da A4 da 62ª simulação (AD-13: a linha diz o fato).
 * A receita lançada sem receber dizia "Criou a receita Serviços (R$ 150,00)",
 * igual a qualquer receita, e quem conferia não soube que nada tinha entrado no
 * caixa. Agora diz "Lançou R$ 150,00 a receber (Serviços)", com a cliente quando
 * houver. Só a frase muda. A receita sem `is_paid` gravado (a gravação de antes)
 * segue "Criou a receita": ela não diz se ficou a receber.
 */

const sp = (s: string) => s.replace(/[  ]/g, ' ')
let id = 8000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-02T12:00:00.000Z', branch_id: 'bA', client_id: null, tabela: 'financial_transactions', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Iraci', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = { clientes: { cE: 'Edileusa' }, membros: {}, unidades: { bA: 'Mossoró' } }

describe('R80: a receita lançada a receber diz que ficou a receber', () => {
  it('com a categoria', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(sp(fraseDoGrupo([r({ depois: { type: 'INCOME', amount: 150, is_paid: false, category: 'Serviços' } })], nomes)))
      .toBe('Lançou R$ 150,00 a receber (Serviços)')
  })
  it('com a cliente', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(sp(fraseDoGrupo([r({ client_id: 'cE', depois: { type: 'INCOME', amount: 200, is_paid: false, category: 'Serviços' } })], nomes)))
      .toBe('Lançou R$ 200,00 a receber (Serviços) — Edileusa')
  })
  it('sem a categoria', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(sp(fraseDoGrupo([r({ depois: { type: 'INCOME', amount: 89, is_paid: false } })], nomes)))
      .toBe('Lançou R$ 89,00 a receber')
  })
  it('a linha da tela diz o mesmo', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(sp(fraseDaAuditoria(r({ depois: { type: 'INCOME', amount: 150, is_paid: false, category: 'Serviços' } }), nomes)))
      .toBe('Lançou R$ 150,00 a receber (Serviços)')
  })
  it('a despesa em aberto e a receita sem is_paid gravado seguem como estavam', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(sp(fraseDaAuditoria(r({ depois: { type: 'EXPENSE', amount: 120, is_paid: false, category: 'Energia' } }), nomes)))
      .toBe('Criou a despesa Energia (R$ 120,00)')
    expect(sp(fraseDaAuditoria(r({ depois: { type: 'INCOME', amount: 89 } }), nomes)))
      .toBe('Criou a receita (R$ 89,00)')
  })
})

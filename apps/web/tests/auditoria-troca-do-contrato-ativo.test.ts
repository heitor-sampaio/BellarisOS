import { describe, it, expect, vi } from 'vitest'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 30_000 })

/**
 * D8 da 49ª simulação (plataforma:AD-13, AD-08; documentos:DQ-01): trocar o
 * contrato ativo (`documento_contrato_de_plano_ativar`: desliga o atual e liga o
 * escolhido, numa transação) saía "Editou 2 modelos de documento" — sem os
 * nomes nem o que aconteceu.
 */

let id = 8000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-11-29T15:00:00.000Z', branch_id: null, client_id: null, tabela: 'document_templates', operacao: 'editou',
  registro_id: 'm1', colunas: ['is_active'], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Haydée', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = { clientes: {}, membros: {}, unidades: {} }

describe('D8 da 49ª: a troca do contrato ativo diz qual sai e qual entra', () => {
  it('"Trocou o contrato ativo de A para B" (a ordem da leitura: o mais novo primeiro)', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const gravacao = [
      r({ registro_id: 'mB', antes: { is_active: false }, depois: { name: 'Contrato do plano 2026', is_active: true } }),
      r({ registro_id: 'mA', antes: { is_active: true }, depois: { name: 'Contrato do plano', is_active: false } }),
    ]
    const [g] = gruposDaAuditoria(gravacao, nomes, '/admin/auditoria', null)
    expect(g!.oQue).toBe('Trocou o contrato ativo de Contrato do plano para Contrato do plano 2026')
  })

  it('dois modelos editados de outro jeito seguem "Editou 2 modelos de documento"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const gravacao = [
      r({ registro_id: 'mB', colunas: ['name'], antes: { name: 'B' }, depois: { name: 'B2' } }),
      r({ registro_id: 'mA', colunas: ['name'], antes: { name: 'A' }, depois: { name: 'A2' } }),
    ]
    expect(fraseDoGrupo(gravacao, nomes)).toBe('Editou 2 modelos de documento')
  })
})

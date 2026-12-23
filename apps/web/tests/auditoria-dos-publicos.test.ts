import { describe, it, expect } from 'vitest'
import { fraseDaAuditoria } from '@/lib/auditoria/frase'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/** Os públicos das campanhas (18/12) na Auditoria: o fato, e o envio da campanha segue "Enviou". */
const reg = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: 1, em: '2026-12-18T10:00:00Z', operacao: 'editou', tabela: 'publicos', branch_id: null, client_id: null,
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Helena', ator_tipo: 'membro',
  incompleto: false, ...x,
} as RegistroDaAuditoria)
const nomes = { clientes: {}, membros: {}, unidades: {}, cargos: {}, produtos: {} } as unknown as NomesDaAuditoria

describe('os públicos na Auditoria', () => {
  it('criar, arquivar, reativar e mudar as regras', () => {
    expect(fraseDaAuditoria(reg({ operacao: 'criou', depois: { nome: 'VIPs' } }), nomes)).toBe('Criou o público VIPs')
    expect(fraseDaAuditoria(reg({ colunas: ['arquivado_em'], antes: { nome: 'VIPs', arquivado_em: null }, depois: { nome: 'VIPs', arquivado_em: '2026-12-18' } }), nomes))
      .toBe('Arquivou o público VIPs')
    expect(fraseDaAuditoria(reg({ colunas: ['arquivado_em'], antes: { nome: 'VIPs', arquivado_em: '2026-12-18' }, depois: { nome: 'VIPs', arquivado_em: null } }), nomes))
      .toBe('Reativou o público VIPs')
    expect(fraseDaAuditoria(reg({ colunas: ['regras'], depois: { nome: 'VIPs' } }), nomes)).toBe('Editou o público VIPs (regras)')
  })
  it('o envio da campanha continua sendo o envio, com a cópia do público gravada junto', () => {
    const camp = (x: Partial<RegistroDaAuditoria>) => fraseDaAuditoria(reg({ tabela: 'notification_campaigns', ...x }), nomes)
    expect(camp({ colunas: ['last_run_at', 'publico_enviado', 'status', 'total_sent'], antes: { name: 'Natal', status: 'DRAFT' }, depois: { name: 'Natal', status: 'COMPLETED' } }))
      .toBe('Enviou a campanha Natal')
    expect(camp({ colunas: ['last_run_at', 'publico_enviado', 'total_sent'], depois: { name: 'Mães' } })).toBe('Enviou a campanha Mães')
    expect(camp({ colunas: ['publico_id'], depois: { name: 'Mães' } })).toBe('Editou a campanha Mães (público)')
  })
})

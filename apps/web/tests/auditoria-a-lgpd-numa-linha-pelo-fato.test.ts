import { describe, it, expect } from 'vitest'
import { agruparAuditoria, fraseDoGrupo } from '@/lib/auditoria/frase'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * plataforma:AD-12 (uma gravação, uma linha) e AD-13 (a gravação se lê pelo
 * fato), AD-14 (nada de nome técnico).
 *
 * - Liberar ou recusar o prontuário na LGPD grava a decisão e, logo depois, a
 *   preparação do pacote em outras duas idas ao banco (`processExportRequest`:
 *   "em preparo", depois "pronto" com os arquivos). Eram três linhas — a
 *   decisão e duas "Editou o pedido de LGPD (situação…)". A preparação do
 *   MESMO pedido, da mesma pessoa, logo depois, entra na gravação da decisão.
 * - A exportação pela ficha (a equipe, LG-10) saía "Criou o pedido de LGPD":
 *   não dizia que foi exportação nem se levou o prontuário.
 */
let id = 100
const linha = (p: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id++, criado_em: '2026-11-28T19:38:04.374Z', branch_id: null, client_id: 'c1', tabela: 'lgpd_requests',
  operacao: 'editou', registro_id: 'p1', colunas: [], antes: {}, depois: {},
  ator_user_id: 'u1', ator_nome: 'Dona', ator_tipo: 'membro', incompleto: false, ...p,
})
const nomes: NomesDaAuditoria = { clientes: { c1: 'Josefina Barros' }, membros: {}, unidades: {} }

/** A decisão e a preparação do pacote, como o banco grava (a mais nova primeiro). */
function decisaoEPreparo(decisao: 'approved' | 'denied'): RegistroDaAuditoria[] {
  return [
    linha({ criado_em: '2026-11-28T19:38:05.176Z', colunas: ['completed_at', 'expires_at', 'export_json_path', 'export_pdf_path', 'status'],
      antes: { status: 'processing' }, depois: { status: 'completed' } }),
    linha({ criado_em: '2026-11-28T19:38:04.569Z', colunas: ['status'], antes: { status: 'pending' }, depois: { status: 'processing' } }),
    linha({ criado_em: '2026-11-28T19:38:04.374Z',
      colunas: ['completed_at', 'export_json_path', 'export_pdf_path', 'medical_reviewed_at', 'medical_reviewed_by', 'medical_status', 'status'],
      antes: { medical_status: 'pending', status: 'completed' }, depois: { medical_status: decisao, status: 'pending' } }),
  ]
}

describe('a decisão do prontuário na LGPD é uma linha só', () => {
  it('liberar: uma gravação, pelo fato', () => {
    const grupos = agruparAuditoria(decisaoEPreparo('approved'))
    expect(grupos).toHaveLength(1)
    expect(grupos[0]).toHaveLength(3)
    expect(fraseDoGrupo(grupos[0]!, nomes)).toBe('Liberou o prontuário no pedido da LGPD de Josefina Barros')
  })

  it('recusar: uma gravação, pelo fato', () => {
    const grupos = agruparAuditoria(decisaoEPreparo('denied'))
    expect(grupos).toHaveLength(1)
    expect(fraseDoGrupo(grupos[0]!, nomes)).toBe('Recusou o prontuário no pedido da LGPD de Josefina Barros')
  })

  it('a preparação de OUTRO pedido, ou de outra pessoa, fica à parte', () => {
    const [pronto, emPreparo, decisao] = decisaoEPreparo('approved')
    expect(agruparAuditoria([{ ...pronto!, registro_id: 'p2' }, emPreparo!, decisao!])).toHaveLength(2)
    expect(agruparAuditoria([pronto!, { ...emPreparo!, ator_user_id: null, ator_nome: 'O sistema', ator_tipo: 'sistema' }, decisao!])).toHaveLength(2)
  })
})

describe('a exportação pela ficha diz o fato', () => {
  const exportacao = (medical: 'approved' | 'not_requested') => [
    linha({ criado_em: '2026-11-28T19:44:16.884Z', colunas: ['completed_at', 'expires_at', 'export_json_path', 'export_pdf_path', 'status'],
      antes: { status: 'processing' }, depois: { status: 'completed' } }),
    linha({ criado_em: '2026-11-28T19:44:16.427Z', colunas: ['status'], antes: { status: 'pending' }, depois: { status: 'processing' } }),
    linha({ criado_em: '2026-11-28T19:44:16.353Z', operacao: 'criou', depois: { type: 'export', status: 'pending', medical_status: medical } }),
  ]

  it('com o prontuário', () => {
    const grupos = agruparAuditoria(exportacao('approved'))
    expect(grupos).toHaveLength(1)
    expect(fraseDoGrupo(grupos[0]!, nomes)).toBe('Exportou os dados da cliente, com o prontuário — Josefina Barros')
  })

  it('sem o prontuário', () => {
    const grupos = agruparAuditoria(exportacao('not_requested'))
    expect(grupos).toHaveLength(1)
    expect(fraseDoGrupo(grupos[0]!, nomes)).toBe('Exportou os dados da cliente, sem o prontuário — Josefina Barros')
  })
})

import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 30_000 })

/**
 * A1 da 49ª simulação (plataforma:AD-13 — a frase diz o fato e de quem;
 * AD-25 — a unidade do registro): o link de assinatura saía "Criou o link de
 * assinatura", sem o documento nem a cliente, e na coluna Unidade "Da rede". O
 * link não guarda a unidade nem a cliente: elas são as do documento dele.
 */

const WEB = join(__dirname, '..')
const RAIZ = join(WEB, '..', '..')

let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-11-29T15:00:00.000Z', branch_id: null, client_id: null, tabela: 'document_sign_links', operacao: 'criou',
  registro_id: 'l1', colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Haydée', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cA: 'Aurélia Prates' }, membros: {}, unidades: { bA: 'Mirtilo Botucatu' },
  documentosDosLinks: { l1: { titulo: 'Termo do peeling', cliente: 'cA', unidade: 'bA' } },
}

describe('A1 da 49ª: o link de assinatura diz o documento e a cliente, na unidade do documento', () => {
  it('criado: "Criou o link de assinatura do documento X — Cliente", na unidade do documento', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria([r({})], nomes, '/admin/auditoria', null)
    expect(g!.oQue).toBe('Criou o link de assinatura do documento Termo do peeling — Aurélia Prates')
    expect(g!.unidade).toBe('Mirtilo Botucatu')
  })

  it('revogado: "Revogou o link de assinatura do documento X — Cliente"', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria([r({ operacao: 'editou', colunas: ['revoked_at'] })], nomes, '/admin/auditoria', null)
    expect(g!.oQue).toBe('Revogou o link de assinatura do documento Termo do peeling — Aurélia Prates')
    expect(g!.unidade).toBe('Mirtilo Botucatu')
  })

  it('a leitura traz o documento de cada link, pela rede da sessão', () => {
    const leitura = readFileSync(join(WEB, 'lib', 'auditoria', 'leitura.ts'), 'utf8')
    expect(leitura).toContain('documentosDosLinks(ctx, registros)')
    const modulo = readFileSync(join(WEB, 'lib', 'auditoria', 'documentos-dos-links.ts'), 'utf8')
    expect(modulo).toMatch(/from\('document_sign_links'\)[\s\S]*\.eq\('tenant_id', tenant\)/)
    expect(modulo).toMatch(/from\('issued_documents'\)[\s\S]*\.eq\('tenant_id', tenant\)/)
  })

  it('daqui em diante o gatilho grava a unidade e a cliente do documento no link', () => {
    const PASTA = join(RAIZ, 'supabase', 'migrations')
    const com = readdirSync(PASTA).filter(f => /^202612281\d{5}_.*\.sql$/.test(f)).sort()
      .map(f => readFileSync(join(PASTA, f), 'utf8'))
      .filter(s => /on public\.document_sign_links/.test(s) && s.includes('private.auditar('))
    const vale = com[com.length - 1] ?? ''
    for (const t of ['auditoria_ins', 'auditoria_upd', 'auditoria_del']) {
      expect(vale).toMatch(new RegExp(`create trigger ${t}[^;]*on public\\.document_sign_links[^;]*private\\.auditar\\('segredo', '', '', 'issued_documents:issued_document_id', ''\\)`))
    }
    expect(vale.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})

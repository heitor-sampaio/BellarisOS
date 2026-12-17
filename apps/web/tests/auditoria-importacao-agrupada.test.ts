import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import type { RegistroDaAuditoria, NomesDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * Depois de uma importação grande, a Auditoria se enchia de "Criou a ficha de
 * …", uma linha por cliente (Conferência 2, CR5): cada ficha é gravada sozinha
 * (`processarImportacao`), e a tela agrupa pela gravação. As fichas criadas
 * por uma importação aparecem agrupadas: uma linha da importação que abre as
 * fichas, sem perder cada registro (o Heitor, 17/12, fora da lista:
 * "Corrigir"). A marca é a `via` da linha (`importacao:<id>`), gravada pelo
 * gatilho com a chave de serviço, como a do Copilot.
 */

const raiz = path.join(__dirname, '..', '..', '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')
const IMP = '11111111-2222-3333-4444-555555555555'
const via = `importacao:${IMP}`

const linha = (id: number, extra: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id, criado_em: `2026-12-17T12:00:${String(60 - id).padStart(2, '0')}Z`, branch_id: null, client_id: `c${id}`,
  tabela: 'clients', operacao: 'criou', registro_id: `c${id}`, colunas: [], antes: {}, depois: { is_active: true },
  ator_user_id: 'u1', ator_nome: 'Irene', ator_tipo: 'membro', incompleto: false, via, ...extra,
})
const nomes: NomesDaAuditoria = {
  clientes: { c1: 'Ana', c2: 'Bia', c3: 'Cris', c4: 'Duda' }, membros: {}, unidades: {},
  importacoes: { [IMP]: { arquivo: 'clientes.csv', destino: 'clientes', total: 4, novas: 3, completadas: 1, comErro: 0 } as never },
}

describe('as fichas de uma importação, agrupadas na Auditoria', () => {
  it('a escrita da importação leva a via dela (o cabeçalho do cliente de serviço)', async () => {
    const { comViaDaImportacao, comVia, CABECALHO_DA_VIA, viaDaEscrita } = await import('@estetica-os/nucleo/lib/supabase/via-da-escrita')
    let cabecalho: string | null = null
    const base = (async (_: RequestInfo | URL, init?: RequestInit) => { cabecalho = new Headers(init?.headers).get(CABECALHO_DA_VIA); return new Response('{}') }) as typeof fetch
    await comViaDaImportacao(IMP, () => comVia(base)('http://x/rest/v1/clients', { method: 'POST' }))
    expect(cabecalho).toBe(via)
    expect(viaDaEscrita()).toBeNull()
  })

  it('a importação roda dentro da via dela', () => {
    expect(fonte('apps/web/lib/importacao/processar.ts')).toMatch(/comViaDaImportacao\(importacaoId,/)
  })

  it('o gatilho grava a via da importação (e o "pelo Copilot" só no Copilot)', () => {
    const f = 'supabase/migrations/20270207500002_auditoria_agrupa_a_importacao.sql'
    expect(existsSync(path.join(raiz, f)), f).toBe(true)
    const sql = fonte(f)
    expect(sql).toMatch(/'private\.auditar\(\)'::regprocedure/)
    expect(sql).toMatch(/\^importacao:/)
    expect(sql).toMatch(/v_via = 'copilot' then ' \(pelo Copilot\)'/)
    expect(sql).toMatch(/auditoria_via_conhecida/)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })

  it('as linhas da importação (de instantes diferentes) viram um grupo só, com a frase da importação', async () => {
    const { agruparAuditoria, fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const avulsa = linha(9, { via: null, client_id: 'c9', registro_id: 'c9', ator_nome: 'Outra' })
    const registros = [
      linha(5, { tabela: 'leads', registro_id: 'l5', client_id: null }),
      linha(4, {}), avulsa, linha(3, {}), linha(2, {}),
      linha(1, { operacao: 'editou', colunas: ['email'], depois: { email: 'x@y.z' } }),
    ]
    const grupos = agruparAuditoria(registros)
    const daImportacao = grupos.find(g => g.some(l => l.via === via))!
    expect(daImportacao.map(l => l.id).sort()).toEqual([1, 2, 3, 4, 5])
    expect(grupos.find(g => g.includes(avulsa))).toEqual([avulsa])
    expect(fraseDoGrupo(daImportacao, nomes)).toBe('Importou a planilha clientes.csv: criou 3 fichas, completou 1 ficha e criou 1 oportunidade')
  })

  it('a leitura traz a via, o nome da importação e completa as linhas dela que passam da página', () => {
    const leitura = fonte('apps/web/lib/auditoria/leitura.ts')
    expect(leitura).toMatch(/const COLUNAS = '[^']*\bvia\b/)
    expect(leitura).toMatch(/importacaoDaVia\(/)
    expect(leitura).toMatch(/completar a importação da página/)
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O envio da planilha que falha no meio apagava a importação, e a tela não
 * dizia isso (Conferência 2, CR5: só "A tela não conseguiu carregar…"). A tela
 * diz que a importação foi descartada (o Heitor, 17/12, fora da lista:
 * "Corrigir"): a falha ao guardar as linhas (o servidor) e o envio que nem
 * chegou ao fim (a chamada que cai no navegador).
 */

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('@/lib/importacao/referencias', () => ({ referenciasDaRede: async () => ({}) }))
vi.mock('@/lib/crm/oportunidade', () => ({ criarOportunidadeCore: vi.fn() }))
vi.mock('@/lib/contatos/propagar', () => ({ propagarDadosDaPessoa: vi.fn() }))
vi.mock('@/lib/importacao/processar', () => ({ processarImportacao: vi.fn() }))

let apagar: { error: { message: string } | null } = { error: null }
const apagadas: string[] = []
function construtor(tabela: string) {
  let acao = 'select'
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'in', 'is', 'limit', 'order', 'range', 'maybeSingle', 'single']) b[op] = () => b
  b.insert = () => { acao = 'insert'; return b }
  b.delete = () => { acao = 'delete'; return b }
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    if (tabela === 'importacoes' && acao === 'insert') return Promise.resolve({ data: { id: 'imp1' }, error: null }).then(ok, falhou)
    if (tabela === 'importacao_linhas') return Promise.resolve({ data: null, error: { message: 'canceling statement due to statement timeout' } }).then(ok, falhou)
    if (tabela === 'importacoes' && acao === 'delete') { if (!apagar.error) apagadas.push('imp1'); return Promise.resolve({ data: null, ...apagar }).then(ok, falhou) }
    return Promise.resolve({ data: null, error: null }).then(ok, falhou)
  }
  return b
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => construtor(t) }) }))
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ({ tenantId: 't', branchId: null, isNetworkAdmin: true, internalUserId: 'u1', permissions: { clients: 'MANAGE' } }),
  can: () => true, assertPermission: vi.fn(), assertRecurso: vi.fn(), alcancaUnidade: () => true,
}))

beforeEach(() => { apagar = { error: null }; apagadas.length = 0 })

const pedido = { destino: 'clientes', nomeArquivo: 'clientes.csv', mapeamento: ['name', 'phone'], linhas: [['Ana', '48999990000']] }

describe('o envio da planilha que falha no meio diz que a importação foi descartada', () => {
  it('a falha ao guardar as linhas apaga a importação e diz isso', async () => {
    const { importarContatos } = await import('@/actions/importacao')
    const r = await importarContatos(pedido as never)
    expect(apagadas).toEqual(['imp1'])
    expect(r).toEqual({ ok: false, error: 'O envio da planilha falhou e a importação foi descartada. Envie de novo.' })
  })

  it('se nem apagar deu, a tela não diz que descartou', async () => {
    apagar = { error: { message: 'falhou' } }
    const { importarContatos } = await import('@/actions/importacao')
    const r = await importarContatos(pedido as never)
    expect(r.ok).toBe(false)
    expect((r as { error: string }).error).not.toMatch(/descartada/)
  })

  it('o envio que cai no navegador também diz que a importação foi descartada', () => {
    const tela = readFileSync(join(__dirname, '..', 'components/branch/importador-de-contatos.tsx'), 'utf8')
    expect(tela).toMatch(/catch \{\s*setErroEnvio\(IMPORTACAO_DESCARTADA\)/)
  })
})

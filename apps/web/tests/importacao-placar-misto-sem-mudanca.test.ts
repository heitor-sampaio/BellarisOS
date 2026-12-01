import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { TenantContext } from '@estetica-os/types'

/**
 * R72 (o Heitor, 01/12: "A linha sem mudança fica fora das que entraram (a
 * proposta)"; IM-18). No placar misto (8 novos, 1 sem mudança, 1 recusada, 1
 * com aviso), "das 9 que entraram" contava a linha que não mudou nada. Passa a
 * ser "das 8 que entraram": a linha sem mudança conta só como "sem mudança", e
 * o aviso dela vai junto dela ("3 sem mudança (2 com aviso)"). Para separar, a
 * importação guarda também `sem_mudanca_com_aviso` (das `com_aviso`, as das
 * linhas sem mudança). O caso sem nada novo nem completado (A9 da 55ª) fica
 * como está.
 */

const WEB = join(__dirname, '..')
const RAIZ = join(WEB, '..', '..')
const ler = (f: string) => readFileSync(join(WEB, f), 'utf8')

describe('R72: o placar misto não conta a linha sem mudança entre as que entraram', () => {
  it('"das 8 que entraram", com a sem mudança só como "sem mudança"', async () => {
    const { placarDaImportacao } = await import('@/lib/importacao/o-que-entra')
    expect(placarDaImportacao({ novas: 8, completadas: 0, semMudanca: 1, comAviso: 1, semMudancaComAviso: 0, recusadas: 1, oportunidades: 0 }))
      .toBe('8 novos · 0 completados · 1 sem mudança · 1 recusada · das 8 que entraram, 1 com aviso')
  })

  it('o aviso da linha sem mudança fica com ela, não com as que entraram', async () => {
    const { placarDaImportacao } = await import('@/lib/importacao/o-que-entra')
    expect(placarDaImportacao({ novas: 8, completadas: 0, semMudanca: 1, comAviso: 1, semMudancaComAviso: 1, recusadas: 1, oportunidades: 0 }))
      .toBe('8 novos · 0 completados · 1 sem mudança (1 com aviso) · 1 recusada')
    expect(placarDaImportacao({ novas: 8, completadas: 1, semMudanca: 3, comAviso: 3, semMudancaComAviso: 2, recusadas: 0, oportunidades: 0 }))
      .toBe('8 novos · 1 completado · 3 sem mudança (2 com aviso) · 0 recusadas · das 9 que entraram, 1 com aviso')
  })

  it('uma só entrou: "a que entrou, com aviso", mesmo com linhas sem mudança', async () => {
    const { placarDaImportacao } = await import('@/lib/importacao/o-que-entra')
    expect(placarDaImportacao({ novas: 1, completadas: 0, semMudanca: 2, comAviso: 1, semMudancaComAviso: 0, recusadas: 0, oportunidades: 0 }))
      .toBe('1 novo · 0 completados · 2 sem mudança · 0 recusadas · a que entrou, com aviso')
  })

  it('o caso da 55ª (nada novo nem completado) continua como está', async () => {
    const { placarDaImportacao } = await import('@/lib/importacao/o-que-entra')
    expect(placarDaImportacao({ novas: 0, completadas: 0, semMudanca: 11, comAviso: 4, semMudancaComAviso: 4, recusadas: 0, oportunidades: 0 }))
      .toBe('0 novos · 0 completados · 11 sem mudança · 0 recusadas · 4 com aviso')
  })

  it('o título da lista: com linha sem mudança entre as com aviso, "N linhas com aviso"', async () => {
    const { rotuloDasLinhasComAviso } = await import('@/lib/importacao/o-que-entra')
    expect(rotuloDasLinhasComAviso({ novas: 8, completadas: 0, comAviso: 2, semMudancaComAviso: 1 })).toBe('2 linhas com aviso:')
    expect(rotuloDasLinhasComAviso({ novas: 8, completadas: 0, comAviso: 2, semMudancaComAviso: 0 })).toBe('2 linhas entraram com aviso:')
    expect(rotuloDasLinhasComAviso({ novas: 0, completadas: 0, comAviso: 4, semMudancaComAviso: 4 })).toBe('4 linhas com aviso:')
  })

  it('a tela (o resultado e o histórico) passa o número das sem mudança com aviso', () => {
    const tela = ler('components/branch/importador-de-contatos.tsx')
    expect(tela.match(/placarDaImportacao\(\{[^}]*semMudancaComAviso:/g)?.length).toBe(2)
    expect(tela).toMatch(/rotuloDasLinhasComAviso\(\{[^}]*semMudancaComAviso:/)
    expect(ler('actions/importacao.ts')).toContain('sem_mudanca_com_aviso')
    expect(ler('lib/importacao/historico.ts')).toContain('sem_mudanca_com_aviso')
  })

  it('a migration da coluna, na faixa de 04/01, com o reload do PostgREST', () => {
    const dir = join(RAIZ, 'supabase', 'migrations')
    const m = readdirSync(dir).filter(n => /^202701040\d{5}_/.test(n))
      .map(n => readFileSync(join(dir, n), 'utf8'))
      .find(t => /add column if not exists sem_mudanca_com_aviso integer not null default 0/i.test(t))
    expect(m).toBeDefined()
    expect(m!.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})

// ─── A importação conta o aviso da linha sem mudança à parte ─────────────────
type Resultado = { data: unknown; error: { message: string } | null }
interface Pedido { tabela: string; ops: { op: string; args: unknown[] }[] }
const pedidos: Pedido[] = []
let responder: (p: Pedido) => Resultado = () => ({ data: null, error: null })

function construtor(tabela: string) {
  const p: Pedido = { tabela, ops: [] }
  pedidos.push(p)
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'update', 'insert', 'delete', 'eq', 'neq', 'in', 'is', 'lt', 'order', 'limit', 'range', 'maybeSingle', 'single', 'overlaps', 'ilike', 'or']) {
    b[op] = (...args: unknown[]) => { p.ops.push({ op, args }); return b }
  }
  b.then = (ok: (r: Resultado) => unknown, falhou?: (e: unknown) => unknown) => {
    try { return Promise.resolve(responder(p)).then(ok, falhou) } catch (e) { return Promise.reject(e).then(ok, falhou) }
  }
  return b
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: construtor, rpc: (nome: string) => construtor(`rpc:${nome}`) }),
}))
vi.mock('@/lib/importacao/referencias', () => ({ referenciasDaRede: async () => ({}) }))
vi.mock('@/lib/contatos/propagar', () => ({ propagarDadosDaPessoa: vi.fn() }))

beforeEach(() => { pedidos.length = 0 })

describe('R72: a importação guarda o aviso das linhas sem mudança à parte', () => {
  it('a linha que juntou sem mudar nada, com aviso: conta em com_aviso e em sem_mudanca_com_aviso', async () => {
    let linhasLidas = false
    responder = p => {
      if (p.tabela === 'importacoes' && p.ops.some(o => o.op === 'maybeSingle')) {
        return { data: {
          id: 'imp', tenant_id: 't', branch_id: null, destino: 'contatos', mapeamento: ['name', 'phone'], oportunidade: null,
          processadas: 0, novas: 0, completadas: 0, sem_mudanca: 0, com_erro: 0, oportunidades: 0, erros: [],
          com_aviso: 0, avisos: [], nao_completar: null, juntar: null,
        }, error: null }
      }
      if (p.tabela === 'importacao_linhas' && p.ops.some(o => o.op === 'select')) {
        if (linhasLidas) return { data: [], error: null }
        linhasLidas = true
        return { data: [{ numero: 2, valores: ['Ana S. Lima', '(88) 99999-1111'] }], error: null }
      }
      // A pessoa já existe com outro nome: nada muda, e o nome da linha fica de fora (o aviso).
      if (p.tabela === 'contacts' && p.ops.some(o => o.op === 'maybeSingle')) {
        return { data: { id: 'c1', name: 'Ana Souza', phone: '5588999991111', email: null, social_media: null, tags: [] }, error: null }
      }
      if (p.tabela === 'importacoes' && p.ops.some(o => o.op === 'update')) return { data: [{ id: 'imp' }], error: null }
      return { data: null, error: null }
    }
    const { processarImportacao } = await import('@/lib/importacao/processar')
    await processarImportacao('imp', { tenantId: 't' } as TenantContext)
    const r = pedidos.filter(p => p.tabela === 'importacoes' && p.ops.some(o => o.op === 'update'))
      .map(p => p.ops.find(o => o.op === 'update')!.args[0] as Record<string, unknown>).at(-1)!
    expect(r.sem_mudanca).toBe(1)
    expect(r.com_aviso).toBe(1)
    expect(r.sem_mudanca_com_aviso).toBe(1)
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { TenantContext } from '@estetica-os/types'

/**
 * A10 da 51ª (IM-18, princípio 3). O relatório da planilha dizia "Responsável
 * não encontrado na equipe ("Glaura"): a oportunidade entra com o responsável
 * escolhido na tela." também na linha que NÃO cria card — a pessoa que já tem
 * oportunidade aberta no funil (IM-06: não duplica) ou a segunda linha do
 * mesmo telefone. O aviso do card só vale quando o card nasce; sem card, a
 * linha não conta "com aviso" por ele.
 */

type Resultado = { data: unknown; error: { message: string } | null; count?: number }
interface Pedido { tabela: string; ops: { op: string; args: unknown[] }[] }

const pedidos: Pedido[] = []
let responder: (p: Pedido) => Resultado = () => ({ data: null, error: null })

function construtor(tabela: string) {
  const p: Pedido = { tabela, ops: [] }
  pedidos.push(p)
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'update', 'insert', 'delete', 'eq', 'neq', 'in', 'is', 'lt', 'order', 'limit', 'range', 'maybeSingle', 'single', 'overlaps', 'ilike']) {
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
vi.mock('@/lib/importacao/referencias', () => ({ referenciasDaRede: async () => ({ membros: [{ id: 'm1', nome: 'Glaura Pinheiro', email: 'glaura@x.com' }] }) }))
vi.mock('@/lib/crm/oportunidade', () => ({ criarOportunidadeCore: vi.fn(async () => ({ id: 'novo-card' })) }))
vi.mock('@/lib/contatos/propagar', () => ({ propagarDadosDaPessoa: vi.fn() }))
vi.mock('@/lib/crm/ficha-do-telefone', () => ({
  fichasDoTelefoneDoLead: async () => [],
  fichaDaOportunidadeImportada: () => ({ clientId: null, aviso: null }),
}))

const ctx = { tenantId: 't' } as TenantContext
const AVISO_DO_CARD = 'Responsável não encontrado na equipe ("Glaura"): a oportunidade entra com o responsável escolhido na tela.'

async function importar(jaTemCardAberto: boolean) {
  let linhasLidas = false
  responder = p => {
    if (p.tabela === 'importacoes' && p.ops.some(o => o.op === 'maybeSingle')) {
      return { data: {
        id: 'imp', tenant_id: 't', branch_id: null, destino: 'contatos', mapeamento: ['name', 'phone', 'op_responsavel'],
        oportunidade: { etapaId: 'e1', responsavelId: null },
        processadas: 0, novas: 0, completadas: 0, sem_mudanca: 0, com_erro: 0, oportunidades: 0, erros: [],
        com_aviso: 0, avisos: [], nao_completar: null, juntar: null,
      }, error: null }
    }
    if (p.tabela === 'importacao_linhas' && p.ops.some(o => o.op === 'select')) {
      if (linhasLidas) return { data: [], error: null }
      linhasLidas = true
      return { data: [{ numero: 2, valores: ['Ana Souza', '(88) 99999-1111', 'Glaura'] }], error: null }
    }
    // A pessoa já existe, com o mesmo nome e e-mail: a linha não traz nada novo.
    if (p.tabela === 'contacts' && p.ops.some(o => o.op === 'maybeSingle')) {
      return { data: { id: 'c1', name: 'Ana Souza', phone: '5588999991111', email: null, social_media: null, tags: [] }, error: null }
    }
    if (p.tabela === 'crm_stages' && p.ops.some(o => o.op === 'maybeSingle')) return { data: { funnel_id: 'f1' }, error: null }
    if (p.tabela === 'crm_stages') return { data: [{ id: 'e1', outcome: 'OPEN' }], error: null }
    if (p.tabela === 'leads') return { data: jaTemCardAberto ? [{ contato_id: 'c1' }] : [], error: null }
    if (p.tabela === 'importacoes' && p.ops.some(o => o.op === 'update')) return { data: [{ id: 'imp' }], error: null }
    return { data: null, error: null }
  }
  const { processarImportacao } = await import('@/lib/importacao/processar')
  await processarImportacao('imp', ctx)
  const ultimo = pedidos.filter(p => p.tabela === 'importacoes' && p.ops.some(o => o.op === 'update'))
    .map(p => p.ops.find(o => o.op === 'update')!.args[0] as { oportunidades?: number; com_aviso?: number; avisos?: { motivo: string }[] }).at(-1)!
  return ultimo
}

beforeEach(() => { pedidos.length = 0 })

describe('A10 da 51ª: o aviso do card só na linha que cria o card', () => {
  it('a pessoa que já tem card aberto no funil: sem o aviso do card, e sem contar "com aviso"', async () => {
    const r = await importar(true)
    expect(r.oportunidades).toBe(0)
    expect((r.avisos ?? []).map(a => a.motivo).join(' ')).not.toContain('a oportunidade entra')
    expect(r.com_aviso).toBe(0)
  })
  it('controle: o card nasce, e o aviso vai ao relatório', async () => {
    const r = await importar(false)
    expect(r.oportunidades).toBe(1)
    expect((r.avisos ?? []).map(a => a.motivo)).toEqual([AVISO_DO_CARD])
    expect(r.com_aviso).toBe(1)
  })
})

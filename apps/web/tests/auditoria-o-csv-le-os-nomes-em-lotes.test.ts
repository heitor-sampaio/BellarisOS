import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { TenantContext } from '@estetica-os/types'
import type { RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 60_000 })

/**
 * D1 da 62ª simulação (plataforma AD-02, "baixa em CSV"; AD-29): numa rede com
 * cerca de 1.000 fichas, o "Baixar CSV" da Auditoria respondia 500. O CSV lê
 * a Auditoria em páginas de 1.000, e os nomes de cada página se liam com um
 * `.in('id', …)` de TODOS os ids de uma vez (as clientes, a equipe, os
 * procedimentos…): a lista vai na URL do PostgREST, e com ~1.000 ids ela passa
 * do limite — o `ler` lança e a rota cai. Os lançamentos e as parcelas da
 * operadora já se liam em lotes de 150.
 *
 * A regra: nenhuma consulta da leitura da Auditoria leva mais de 150 valores
 * num `.in(…)`, por maior que seja a página, e nenhum nome se perde no lote.
 */

const LOTE = 150
type In = { tabela: string; coluna: string; n: number }
const ins: In[] = []
let registros: RegistroDaAuditoria[] = []
const rpcs: { nome: string; args: Record<string, unknown> }[] = []
const limitesDasClientes: number[] = []

const hex = (n: number, largura: number) => n.toString(16).padStart(largura, '0')
/** Um uuid por número, e um "derivado" por prefixo (a coluna ligada a outro registro). */
const uuid = (n: number, prefixo = 'a') => `${prefixo}${hex(n, 7)}-0000-4000-8000-${hex(n, 12)}`
const derivado = (id: string, prefixo: string) => `${prefixo}${id.slice(1)}`

function linhaDe(tabela: string, id: string): Record<string, unknown> {
  return {
    id, name: `${tabela} ${id.slice(0, 8)}`, label: `Cargo ${id.slice(0, 8)}`,
    product_id: derivado(id, 'b'), loyalty_account_id: derivado(id, 'c'), client_id: derivado(id, 'd'),
    professional_id: derivado(id, 'e'), appointment_id: derivado(id, 'f'), transaction_id: derivado(id, '9'),
    contato_id: derivado(id, '8'), map_id: derivado(id, '7'), treatment_plan_id: derivado(id, '6'),
    branch_id: derivado(id, '5'), dia: '2026-12-01', fechado_em: '2026-12-01T20:00:00Z', role_id: derivado(id, '4'),
  }
}

function construtor(tabela: string) {
  const estado: { ins: Map<string, unknown[]>; eqs: Map<string, unknown>; menorQue?: number; limite?: number; de?: number; ate?: number } = { ins: new Map(), eqs: new Map() }
  const p: unknown = new Proxy({}, {
    get(_, prop: string) {
      if (prop === 'then') {
        return (ok: (v: unknown) => void) => {
          let data: unknown[]
          if (tabela === 'auditoria') {
            const instantes = estado.ins.get('criado_em') as string[] | undefined
            const noInstante = estado.eqs.get('criado_em') as string | undefined
            const base = registros.filter(r => (!instantes || instantes.includes(r.criado_em))
              && (noInstante === undefined || r.criado_em === noInstante) && (estado.menorQue === undefined || r.id < estado.menorQue))
            data = estado.de !== undefined ? base.slice(estado.de, (estado.ate ?? base.length) + 1) : base.slice(0, estado.limite ?? base.length)
          } else if (tabela === 'branches' && !estado.ins.size) {
            data = [{ id: 'b0000000-0000-4000-8000-000000000001', name: 'Mangaba', fuso: 'America/Sao_Paulo' }]
          } else if (estado.ins.has('id')) {
            data = (estado.ins.get('id') as string[]).map(id => linhaDe(tabela, id))
          } else if (estado.limite !== undefined) {
            // A cliente pelo nome: o banco devolve até o limite pedido.
            data = Array.from({ length: Math.min(estado.limite, 400) }, (_, i) => ({ id: uuid(90_000 + i, 'd') }))
          } else data = []
          ok({ data, error: null })
        }
      }
      return (...args: unknown[]) => {
        if (prop === 'in') {
          const valores = args[1] as unknown[]
          ins.push({ tabela, coluna: String(args[0]), n: valores.length })
          estado.ins.set(String(args[0]), valores)
        }
        if (prop === 'limit') { estado.limite = Number(args[0]); if (tabela === 'clients') limitesDasClientes.push(estado.limite) }
        if (prop === 'eq') estado.eqs.set(String(args[0]), args[1])
        if (prop === 'lt') estado.menorQue = Number(args[1])
        if (prop === 'range') { estado.de = Number(args[0]); estado.ate = Number(args[1]) }
        return p
      }
    },
  })
  return p
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: construtor,
    // A leitura da auditoria pelas clientes do nome: as mesmas linhas, filtradas como a tabela.
    rpc: (nome: string, args: Record<string, unknown>) => { rpcs.push({ nome, args }); return construtor(nome === 'auditoria_das_clientes_do_nome' ? 'auditoria' : 'rpc') },
  }),
}))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDoRecorte: async () => 'America/Sao_Paulo' }))

// As tabelas cujos nomes a leitura busca (cada uma com mais de um lote de ids).
const TABELAS = [
  'clients', 'appointments', 'agenda_bloqueios', 'commission_rules', 'leads', 'procedure_professionals', 'users',
  'stock_movements', 'role_permissions', 'role_report_tabs', 'client_packages', 'financial_transactions',
  'recebiveis_do_cartao', 'issued_documents', 'package_sessions', 'treatment_plans', 'procedure_sale_units',
  'product_sales', 'importacoes', 'contacts', 'comanda_itens', 'commission_payouts', 'loyalty_transactions',
  'fechamentos_do_dia', 'commissions', 'client_documents', 'product_sale_returns', 'prontuario_anotacoes',
  'medical_record_entries', 'injectable_applications', 'injectable_maps', 'consent_terms',
]
const POR_TABELA = 320

function muitosRegistros(): RegistroDaAuditoria[] {
  const lista: RegistroDaAuditoria[] = []
  let n = 1
  for (const tabela of TABELAS) {
    for (let i = 0; i < POR_TABELA; i++, n++) {
      const editou = i % 2 === 1
      const id = uuid(n)
      const ligado = {
        professional_id: derivado(id, 'e'), procedure_id: derivado(id, '3'), room_id: derivado(id, '2'),
        product_id: derivado(id, 'b'), package_id: derivado(id, '1'), role_id: derivado(id, '4'),
        appointment_id: derivado(id, 'f'), owner_id: derivado(id, 'e'), user_id: derivado(id, 'e'),
        status: 'CANCELLED', type: 'PURCHASE', crm_stage_id: derivado(id, '0'),
      }
      lista.push({
        id: 1_000_000 - n, criado_em: new Date(Date.UTC(2026, 11, 1, 12, 0, 0, 0) - n * 1000).toISOString(),
        branch_id: null, client_id: uuid(n, 'd'), tabela, operacao: editou ? 'editou' : 'criou', registro_id: id,
        colunas: ['status', 'appointment_id', 'cancelado_em', 'cancelled_at', 'estornada_em', 'apagado_em', 'enviado_em', 'professional_id'],
        antes: editou ? { role_id: derivado(id, '4') } : {}, depois: ligado,
        ator_user_id: null, ator_cliente_id: uuid(n, 'c'), ator_nome: 'Iraci', ator_tipo: 'membro', incompleto: false,
      })
    }
  }
  return lista
}

const daAdmin = { isNetworkAdmin: true, permissions: { audit: 'MANAGE' }, tenantId: 't1', branchId: null, unidades: null, internalUserId: 'u9' } as unknown as TenantContext

describe('D1 da 62ª: a leitura da Auditoria lê os nomes em lotes', () => {
  it('nenhum .in(…) passa de 150 valores, com uma página de milhares de linhas', async () => {
    ins.length = 0
    registros = muitosRegistros()
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    await lerAuditoria(daAdmin, { period: 'month' }, { porPagina: registros.length })
    const grandes = ins.filter(i => i.n > LOTE).map(i => `${i.tabela}.${i.coluna} (${i.n})`)
    expect(grandes).toEqual([])
  })

  it('o nome de cada uma das clientes chega, mesmo partido em lotes', async () => {
    ins.length = 0
    registros = muitosRegistros()
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    const pagina = await lerAuditoria(daAdmin, { period: 'month' }, { porPagina: registros.length })
    const fichas = new Set(registros.map(r => r.client_id))
    expect(Object.keys(pagina.nomes.clientes).filter(id => fichas.has(id))).toHaveLength(fichas.size)
  })

  it('com o filtro de unidade, completar as gravações também vai em lotes', async () => {
    ins.length = 0
    registros = muitosRegistros()
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    await lerAuditoria(daAdmin, { period: 'month', unidade: 'b0000000-0000-4000-8000-000000000001' }, { porPagina: registros.length })
    const grandes = ins.filter(i => i.n > LOTE).map(i => `${i.tabela}.${i.coluna} (${i.n})`)
    expect(grandes).toEqual([])
  })

  // Revisão da 62ª (CLAUDE.md §14, "filtrar no app DEPOIS de ler um lote"): o filtro pelo nome lia até 150
  // fichas (antes, 200) e levava os ids ao `.in('client_id')` — as gravações das outras fichas do nome sumiam
  // em silêncio. O filtro vai ao banco: todas as fichas do nome, sem teto.
  it('a cliente procurada pelo nome se filtra no banco, sem teto de fichas', async () => {
    ins.length = 0; rpcs.length = 0; limitesDasClientes.length = 0
    registros = []
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    await lerAuditoria(daAdmin, { period: 'month', cliente: ' Volume ' }, { porPagina: 1000 })
    expect(rpcs.find(x => x.nome === 'auditoria_das_clientes_do_nome')?.args).toMatchObject({ p_tenant: 't1', p_nome: 'Volume' })
    expect(ins.filter(i => i.tabela === 'auditoria' && i.coluna === 'client_id')).toEqual([])
    expect(limitesDasClientes).toEqual([])
  })

  it('a função das clientes do nome: na rede, no período, sem a sessão (a migration da faixa da Auditoria)', () => {
    const pasta = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')
    const arquivo = readdirSync(pasta).find(f => /^202701111\d{5}_auditoria_das_clientes_do_nome\.sql$/.test(f))
    expect(arquivo, 'a migration da faixa 20270111100001–20270111199999').toBeTruthy()
    const sql = readFileSync(path.join(pasta, arquivo!), 'utf8')
    expect(sql).toMatch(/create or replace function public\.auditoria_das_clientes_do_nome\(\s*p_tenant uuid, p_nome text, p_de timestamptz, p_ate timestamptz\s*\)\s*returns setof public\.auditoria/)
    expect(sql).toMatch(/a\.tenant_id = p_tenant/)
    expect(sql).toMatch(/c\.tenant_id = p_tenant/)
    expect(sql).not.toMatch(/security definer/)
    expect(sql).toMatch(/revoke execute on function public\.auditoria_das_clientes_do_nome\(uuid, text, timestamptz, timestamptz\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.auditoria_das_clientes_do_nome\(uuid, text, timestamptz, timestamptz\) to service_role/)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})

// Revisão da 62ª: a gravação do fim da página se lê inteira — o resto dela vinha com `.limit(1000)`, e uma
// gravação de mais de 1.000 linhas (a importação grande) se partia entre páginas.
describe('a página por gravação traz a gravação do fim inteira', () => {
  it('uma gravação de 2.600 linhas vem inteira na primeira página', async () => {
    const quando = '2026-12-01T12:00:00.000Z'
    registros = Array.from({ length: 2600 }, (_, i) => ({
      id: 900_000 - i, criado_em: quando, branch_id: null, client_id: uuid(i, 'd'), tabela: 'clients', operacao: 'criou' as const,
      registro_id: uuid(i, 'd'), colunas: [], antes: {}, depois: {}, ator_user_id: null, ator_nome: 'Iraci', ator_tipo: 'membro' as const, incompleto: false,
    }))
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    const pagina = await lerAuditoria(daAdmin, { period: 'month' }, { porGravacao: true })
    expect(pagina.registros).toHaveLength(2600)
    expect(pagina.temMais).toBe(false)
  })
})

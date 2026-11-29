import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { TenantContext, ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'

// O primeiro import() de um núcleo carrega o Supabase.
vi.setConfig({ testTimeout: 30_000 })

/**
 * "Não, é outra pessoa" nasce sem ficha (crm-inbox:OP-06; princípio 3).
 *
 * Na 45ª simulação (D1, Time A) a Larissa Furquim, com o telefone da Celina
 * Furquim (cliente, já com uma pessoa do CRM ligada à ficha), respondeu "Não, é
 * outra pessoa" na Nova oportunidade: o `leads.client_id` ficou vazio, mas o
 * gatilho `fn_oportunidade_ganha_contato` achou a pessoa PELO TELEFONE — a da
 * Celina, ligada à ficha —, e o card e o campo Nome mostraram "Celina Furquim".
 *
 * Agora a resposta "outra" chega ao núcleo (`pessoaNova`), que cria uma pessoa
 * NOVA, sem ficha, com o nome digitado; sem a opção, nada muda (o gatilho
 * decide, como antes: a importação e a pessoa da conversa).
 */

vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
// O núcleo de verdade; os chamadores (a tela, o Copilot) com o espião ligado.
const nucleo = vi.hoisted(() => ({ espiao: null as null | ((...a: unknown[]) => unknown) }))
vi.mock('@/lib/crm/oportunidade', async orig => {
  const real = await orig<typeof import('@/lib/crm/oportunidade')>()
  return {
    ...real,
    criarOportunidadeCore: ((...a: Parameters<typeof real.criarOportunidadeCore>) =>
      nucleo.espiao ? nucleo.espiao(...a) : real.criarOportunidadeCore(...a)) as typeof real.criarOportunidadeCore,
  }
})
vi.mock('@/lib/crm/ficha-do-telefone', async orig => ({
  ...(await orig<typeof import('@/lib/crm/ficha-do-telefone')>()),
  fichasDoTelefoneDoLead: async () => [{ id: '33333333-3333-4333-8333-333333333333', nome: 'Celina Furquim' }],
}))
vi.mock('@/lib/auth', async orig => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  getTenantContext: async () => ({
    userId: 'auth', internalUserId: 'u1', userName: 'Rubenita', tenantId: 't1', branchId: null, unidades: null,
    role: 'RECEPTIONIST', roleId: 'r1', clientId: null, reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
    permissions: { crm: 'MANAGE', clients: 'VIEW', copilot: 'VIEW' },
  }),
  assertRecurso: () => {},
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/crm/funis', () => ({
  seedDefaultFunnel: async () => [{ id: 'f1', is_default: true }],
  listStages: async () => [{ id: 's1' }],
}))
vi.mock('@/lib/lead-events', async orig => ({
  ...(await orig<typeof import('@/lib/lead-events')>()),
  registrarEventoLead: async () => {},
}))

const CELINA = { id: '33333333-3333-4333-8333-333333333333', nome: 'Celina Furquim' }

function bancoFalso() {
  const gravacoes: { tabela: string; op: string; dados?: unknown }[] = []
  const from = (tabela: string) => {
    const b: Record<string, unknown> = {}
    let ultima: string | null = null
    for (const op of ['select', 'eq', 'in', 'is', 'order', 'limit']) b[op] = () => b
    b.single = () => b
    b.maybeSingle = () => b
    for (const op of ['insert', 'update', 'upsert', 'delete']) {
      b[op] = (dados?: unknown) => { ultima = op; gravacoes.push({ tabela, op, dados }); return b }
    }
    b.then = (ok: (r: unknown) => unknown) => {
      let data: unknown = null
      if (ultima === 'insert' && tabela === 'contacts') data = { id: 'k-nova' }
      if (ultima === 'insert' && tabela === 'leads') data = { id: 'l1', created_at: '2026-11-28T22:00:00Z' }
      return Promise.resolve({ data, error: null }).then(ok)
    }
    return b
  }
  return { admin: { from } as never, gravacoes }
}

const ctx = {
  userId: 'auth', internalUserId: 'u1', userName: 'Rubenita', tenantId: 't1', branchId: null, unidades: null,
  role: 'RECEPTIONIST', roleId: 'r1', clientId: null, reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
  permissions: { ...NO_PERMISSIONS, crm: 'MANAGE', clients: 'VIEW', copilot: 'VIEW' } as ResolvedPermissions,
} as unknown as TenantContext

describe('criarOportunidadeCore: a pessoa nova do "Não, é outra pessoa"', () => {
  it('com `pessoaNova`, cria a pessoa sem ficha, com o nome digitado, e a oportunidade nasce dela', async () => {
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    const b = bancoFalso()
    const r = await criarOportunidadeCore(b.admin, ctx, { nome: 'Larissa Furquim', telefone: '(14) 99876-5432' }, { pessoaNova: true, semEventos: true })
    expect(r).toEqual({ leadId: 'l1', createdAt: '2026-11-28T22:00:00Z' })
    const pessoa = b.gravacoes.find(g => g.tabela === 'contacts' && g.op === 'insert')
    expect(pessoa?.dados).toEqual({ tenant_id: 't1', name: 'Larissa Furquim', phone: '5514998765432', identifiers: ['5514998765432'] })
    const lead = b.gravacoes.find(g => g.tabela === 'leads' && g.op === 'insert')?.dados as Record<string, unknown>
    expect(lead.contato_id).toBe('k-nova')
    expect(lead).not.toHaveProperty('client_id')
  })

  it('sem a opção, não cria pessoa nenhuma: o gatilho decide, como antes', async () => {
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    const b = bancoFalso()
    await criarOportunidadeCore(b.admin, ctx, { nome: 'Larissa Furquim', telefone: '(14) 99876-5432' }, { semEventos: true })
    expect(b.gravacoes.filter(g => g.tabela === 'contacts')).toEqual([])
    expect(b.gravacoes.find(g => g.tabela === 'leads')?.dados).not.toHaveProperty('contato_id')
  })
})

describe('quem chama passa o "outra" ao núcleo', () => {
  const espiao = vi.fn()
  beforeEach(() => {
    espiao.mockReset()
    espiao.mockResolvedValue({ leadId: 'l1', createdAt: '2026-11-28T22:00:00Z' })
    nucleo.espiao = espiao
  })
  afterEach(() => { nucleo.espiao = null })

  it('a Nova oportunidade: "Não, é outra pessoa" pede a pessoa nova, sem ficha', async () => {
    const { createLead } = await import('@/actions/leads')
    const fd = new FormData()
    fd.set('name', 'Larissa Furquim'); fd.set('phone', '(14) 99876-5432'); fd.set('_fichaDoTelefone', 'outra')
    expect(await createLead(undefined, fd)).toMatchObject({ success: true })
    expect(espiao).toHaveBeenCalledTimes(1)
    expect(espiao.mock.calls[0]![3]).toEqual({ pessoaNova: true })
  })

  it('a Nova oportunidade: "Sim, é ela" segue ligando à ficha', async () => {
    const { createLead } = await import('@/actions/leads')
    const fd = new FormData()
    fd.set('name', 'Celina F.'); fd.set('phone', '(14) 99876-5432'); fd.set('_fichaDoTelefone', `mesma:${CELINA.id}`)
    expect(await createLead(undefined, fd)).toMatchObject({ success: true })
    expect(espiao.mock.calls[0]![3]).toEqual({ clientId: CELINA.id })
  })

  it('o Copilot: o "Não, é outra pessoa" do cartão também pede a pessoa nova', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const c = { ctx, admin: {}, pagina: '/admin/oportunidades', slugDoPortal: null } as never
    const payload = { nome: 'Larissa Furquim', telefone: '14998765432', fichas: [CELINA.id], email: null, origem: null, procedureIds: [], observacoes: null, funnelId: null }
    await criarOportunidade.efetivar(c, payload as never, 'outra')
    expect(espiao.mock.calls[0]![3]).toEqual({ pessoaNova: true })
    espiao.mockClear()
    await criarOportunidade.efetivar(c, payload as never, `mesma:${CELINA.id}`)
    expect(espiao.mock.calls[0]![3]).toEqual({ clientId: CELINA.id })
  })
})

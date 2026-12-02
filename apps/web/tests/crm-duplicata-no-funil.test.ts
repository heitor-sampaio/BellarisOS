import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TenantContext, ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'

// O primeiro import() de um núcleo carrega o Supabase.
vi.setConfig({ testTimeout: 30_000 })

/**
 * A duplicata no MESMO funil avisa pelo quadro como avisa pelo inbox
 * (crm-inbox:OP-05: "com uma aberta nele, a tela diz 'Já existe uma
 * oportunidade aberta neste funil.' (com 'Ver a que existe' e 'Criar mesmo
 * assim')").
 *
 * Na 58ª simulação (D1, Time B) a Rejane ganhou pela "Nova oportunidade" do
 * quadro uma segunda oportunidade aberta no mesmo funil, sem aviso nenhum: só
 * o inbox (`criarOportunidade`) conferia. A conferência é uma só
 * (`lib/crm/duplicata-no-funil.ts`): o inbox e o núcleo de criar, que o
 * quadro pede com `duplicataNoFunil`.
 */

vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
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
  fichasDoTelefoneDoLead: async () => [],
}))
vi.mock('@/lib/auth', async orig => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  getTenantContext: async () => ({
    userId: 'auth', internalUserId: 'u1', userName: 'Edilene', tenantId: 't1', branchId: null, unidades: null,
    role: 'RECEPTIONIST', roleId: 'r1', clientId: null, reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
    permissions: { crm: 'MANAGE', clients: 'VIEW' },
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

const ctx = {
  userId: 'auth', internalUserId: 'u1', userName: 'Edilene', tenantId: 't1', branchId: null, unidades: null,
  role: 'RECEPTIONIST', roleId: 'r1', clientId: null, reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
  permissions: { ...NO_PERMISSIONS, crm: 'MANAGE' } as ResolvedPermissions,
} as unknown as TenantContext

/**
 * O banco do caso: o funil `f1` tem a etapa aberta `s1` e a de ganho `s9`; a
 * pessoa do telefone é `k1`; `abertas` são as oportunidades dela nas etapas
 * abertas do funil.
 */
function bancoFalso(abertas: { id: string }[]) {
  const gravacoes: { tabela: string; op: string; dados?: unknown }[] = []
  const filtros: { tabela: string; op: string; args: unknown[] }[] = []
  const from = (tabela: string) => {
    const b: Record<string, unknown> = {}
    let ultima: string | null = null
    let colunas = ''
    b.select = (c?: string) => { if (!ultima) colunas = c ?? ''; return b }
    for (const op of ['eq', 'in', 'is', 'order', 'limit', 'overlaps', 'range']) {
      b[op] = (...args: unknown[]) => { filtros.push({ tabela, op, args }); return b }
    }
    b.single = () => b
    b.maybeSingle = () => b
    for (const op of ['insert', 'update', 'upsert', 'delete']) {
      b[op] = (dados?: unknown) => { ultima = op; gravacoes.push({ tabela, op, dados }); return b }
    }
    b.then = (ok: (r: unknown) => unknown) => {
      let data: unknown = null
      if (tabela === 'crm_stages') {
        data = colunas === 'funnel_id' ? { funnel_id: 'f1' } : [{ id: 's1', outcome: 'OPEN' }, { id: 's9', outcome: 'WON' }]
      }
      if (tabela === 'contacts') data = ultima === 'insert' ? { id: 'k-nova' } : { id: 'k1' }
      if (tabela === 'leads') data = ultima === 'insert' ? { id: 'l1', created_at: '2026-12-01T22:00:00Z' } : abertas
      return Promise.resolve({ data, error: null }).then(ok)
    }
    return b
  }
  return { admin: { from } as never, gravacoes, filtros }
}

describe('criarOportunidadeCore com a conferência da duplicata no funil', () => {
  it('a pessoa do telefone com uma aberta no funil: não cria, e diz qual é a que existe', async () => {
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    const b = bancoFalso([{ id: 'l-existente' }])
    const r = await criarOportunidadeCore(b.admin, ctx, { nome: 'Rejane Souto', telefone: '(81) 99876-5432' },
      { semEventos: true }, { duplicataNoFunil: true })
    expect(r).toEqual({ error: 'Já existe uma oportunidade aberta neste funil.', jaExisteAberta: 'l-existente' })
    expect(b.gravacoes.filter(g => g.tabela === 'leads' && g.op === 'insert')).toEqual([])
    // Só as etapas ABERTAS do funil contam; a pessoa é a que o gatilho acharia pelo telefone.
    expect(b.filtros).toContainEqual({ tabela: 'leads', op: 'in', args: ['crm_stage_id', ['s1']] })
    expect(b.filtros).toContainEqual({ tabela: 'leads', op: 'eq', args: ['contato_id', 'k1'] })
    expect(b.filtros.find(f => f.tabela === 'contacts' && f.op === 'overlaps')?.args[1]).toContain('5581998765432')
  })

  it('sem aberta no funil, cria', async () => {
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    const b = bancoFalso([])
    const r = await criarOportunidadeCore(b.admin, ctx, { nome: 'Rejane Souto', telefone: '(81) 99876-5432' },
      { semEventos: true }, { duplicataNoFunil: true })
    expect(r).toEqual({ leadId: 'l1', createdAt: '2026-12-01T22:00:00Z' })
  })

  it('"Criar mesmo assim" (sem a conferência) cria mesmo com a aberta', async () => {
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    const b = bancoFalso([{ id: 'l-existente' }])
    const r = await criarOportunidadeCore(b.admin, ctx, { nome: 'Rejane Souto', telefone: '(81) 99876-5432' },
      { semEventos: true }, { duplicataNoFunil: false })
    expect(r).toEqual({ leadId: 'l1', createdAt: '2026-12-01T22:00:00Z' })
  })

  it('a pessoa nova do "Não, é outra pessoa" não tem duplicata: cria', async () => {
    const { criarOportunidadeCore } = await import('@/lib/crm/oportunidade')
    const b = bancoFalso([{ id: 'l-existente' }])
    const r = await criarOportunidadeCore(b.admin, ctx, { nome: 'Larissa', telefone: '(81) 99876-5432' },
      { semEventos: true, pessoaNova: true }, { duplicataNoFunil: true })
    expect(r).toEqual({ leadId: 'l1', createdAt: '2026-12-01T22:00:00Z' })
  })
})

describe('a "Nova oportunidade" do quadro pede a conferência', () => {
  const espiao = vi.fn()
  beforeEach(() => {
    espiao.mockReset()
    espiao.mockResolvedValue({ leadId: 'l1', createdAt: '2026-12-01T22:00:00Z' })
    nucleo.espiao = espiao
  })
  afterEach(() => { nucleo.espiao = null })

  it('por padrão confere; com "Criar mesmo assim", não', async () => {
    const { createLead } = await import('@/actions/leads')
    const fd = new FormData()
    fd.set('name', 'Rejane Souto'); fd.set('phone', '(81) 99876-5432')
    expect(await createLead(undefined, fd)).toMatchObject({ success: true })
    expect(espiao.mock.calls[0]![4]).toEqual({ duplicataNoFunil: true })
    fd.set('_criarMesmoAssim', '1')
    await createLead(undefined, fd)
    expect(espiao.mock.calls[1]![4]).toEqual({ duplicataNoFunil: false })
  })

  it('a aberta que existe volta à janela, com o id para "Ver a que existe"', async () => {
    espiao.mockResolvedValue({ error: 'Já existe uma oportunidade aberta neste funil.', jaExisteAberta: 'l-existente' })
    const { createLead } = await import('@/actions/leads')
    const fd = new FormData()
    fd.set('name', 'Rejane Souto'); fd.set('phone', '(81) 99876-5432')
    expect(await createLead(undefined, fd)).toEqual({ error: 'Já existe uma oportunidade aberta neste funil.', jaExisteAberta: 'l-existente' })
  })
})

const fonte = (arq: string) => readFileSync(join(__dirname, '..', arq), 'utf8')

describe('a regra num lugar só, e a janela como o painel do inbox', () => {
  it('o inbox e o núcleo conferem pela mesma função', () => {
    expect(fonte('actions/inbox.ts')).toContain('oportunidadeAbertaNoFunil(')
    expect(fonte('lib/crm/oportunidade.ts')).toContain('oportunidadeAbertaNoFunil(')
  })
  it('a janela do quadro diz a que existe, com "Ver a que existe" e "Criar mesmo assim"', () => {
    const modal = fonte('components/branch/crm-lead-modal.tsx')
    expect(modal).toContain('jaExisteAberta')
    expect(modal).toContain('Ver a que existe')
    expect(modal).toContain('Criar mesmo assim')
    expect(modal).toContain('_criarMesmoAssim')
  })
})

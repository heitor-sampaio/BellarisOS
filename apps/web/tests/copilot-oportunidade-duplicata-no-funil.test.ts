import { describe, it, expect, vi } from 'vitest'
import type { TenantContext, ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

vi.setConfig({ testTimeout: 30_000 })
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))

/**
 * OP-05 (crm-inbox): a checagem de duplicata olha o MESMO funil; com uma
 * oportunidade aberta da pessoa nele, "Já existe uma oportunidade aberta neste
 * funil." e "Criar mesmo assim". O quadro passou a avisar (D1 da 58ª), e o
 * Copilot criava a segunda calado pelo mesmo núcleo: uma regra que a tela tem
 * e o Copilot não (princípio 3; decisão do Claude, 01/12, 58ª). O cartão de
 * confirmação diz que já existe uma e o botão é "Criar mesmo assim".
 */

const TODAS = FUNCIONALIDADES.map(f => f.chave)
function contexto(): TenantContext {
  return {
    userId: 'auth', internalUserId: 'u-edi', userName: 'Edilene', roleLabel: 'Comercial',
    tenantId: 't1', branchId: null, unidades: null, role: 'RECEPTIONIST', roleId: 'r1', clientId: null,
    permissions: { ...NO_PERMISSIONS, copilot: 'VIEW', crm: 'MANAGE', clients: 'VIEW' } as ResolvedPermissions,
    reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
    plano: { funcionalidades: TODAS, limites: { unidades: null, membros: null, whatsapp: null } },
  } as TenantContext
}

type Linha = Record<string, unknown>
function bancoFalso(tabelas: Record<string, Linha[]>) {
  return {
    from(tabela: string) {
      let linhas = [...(tabelas[tabela] ?? [])]
      let um = false
      const b: Record<string, unknown> = {}
      const encadeia = (f?: (l: Linha) => boolean) => { if (f) linhas = linhas.filter(f); return b }
      b.select = () => encadeia()
      b.order = () => encadeia()
      b.limit = (n: number) => { linhas = linhas.slice(0, n); return b }
      b.eq = (col: string, v: unknown) => encadeia(l => l[col] === v)
      b.in = (col: string, vs: unknown[]) => encadeia(l => vs.includes(l[col]))
      b.is = (col: string, v: unknown) => encadeia(l => (l[col] ?? null) === v)
      b.overlaps = (col: string, vs: unknown[]) => encadeia(l => ((l[col] as unknown[]) ?? []).some(x => vs.includes(x)))
      b.maybeSingle = () => { um = true; return b }
      b.single = () => { um = true; return b }
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: um ? (linhas[0] ?? null) : linhas, error: null }).then(ok)
      return b
    },
    async rpc(nome: string, args: Record<string, unknown>) {
      if (nome !== 'buscar_clientes') return { data: null, error: null }
      const termo = String(args.p_termo).toLowerCase()
      return { data: (tabelas.clients ?? []).filter(c => String(c.name).toLowerCase().includes(termo)), error: null }
    },
  }
}
const ferramenta = (tabelas: Record<string, Linha[]>) =>
  ({ ctx: contexto(), admin: bancoFalso(tabelas), pagina: '/admin/oportunidades', slugDoPortal: null }) as never

const ROSA = { id: '33333333-3333-4333-8333-333333333333', name: 'Rosa Prado', phone: '(81) 99876-5432', email: 'rosa@exemplo.com', is_active: true, tenant_id: 't1' }
const FUNIS = [
  { id: 'f-padrao', name: 'Padrão', is_default: true, tenant_id: 't1', archived_at: null },
  { id: 'f-retorno', name: 'Retorno', is_default: false, tenant_id: 't1', archived_at: null },
]
const ETAPAS = [
  { id: 'e-novo', funnel_id: 'f-padrao', tenant_id: 't1', position: 0, outcome: 'OPEN' },
  { id: 'e-ganho', funnel_id: 'f-padrao', tenant_id: 't1', position: 5, outcome: 'WON' },
  { id: 'e-ret', funnel_id: 'f-retorno', tenant_id: 't1', position: 0, outcome: 'OPEN' },
]
const PESSOA = { id: 'p-rosa', tenant_id: 't1', client_id: ROSA.id, identifiers: ['5581998765432'] }
type Preparado = { erro?: string; resumo?: { aviso?: string; escolhas?: { chave: string; rotulo: string }[] }; payload?: Record<string, unknown> }

describe('o Copilot avisa a duplicata no mesmo funil (OP-05)', () => {
  it('com uma aberta da pessoa no funil padrão: o cartão diz e o botão é "Criar mesmo assim"', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta({
      clients: [ROSA], crm_funnels: FUNIS, crm_stages: ETAPAS, contacts: [PESSOA],
      leads: [{ id: 'l-aberta', tenant_id: 't1', contato_id: 'p-rosa', crm_stage_id: 'e-novo' }],
    }), { cliente: 'Rosa Prado' }) as Preparado
    expect(r.erro).toBeUndefined()
    expect(r.resumo?.aviso).toMatch(/Já existe uma oportunidade aberta neste funil\./)
    expect(r.resumo?.escolhas).toEqual([{ chave: 'criar', rotulo: 'Criar mesmo assim' }])
  })

  it('a aberta em OUTRO funil não avisa', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta({
      clients: [ROSA], crm_funnels: FUNIS, crm_stages: ETAPAS, contacts: [PESSOA],
      leads: [{ id: 'l-aberta', tenant_id: 't1', contato_id: 'p-rosa', crm_stage_id: 'e-ret' }],
    }), { cliente: 'Rosa Prado' }) as Preparado
    expect(r.erro).toBeUndefined()
    expect(r.resumo?.aviso).toBeUndefined()
  })

  it('a ganha no mesmo funil não avisa', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta({
      clients: [ROSA], crm_funnels: FUNIS, crm_stages: ETAPAS, contacts: [PESSOA],
      leads: [{ id: 'l-ganha', tenant_id: 't1', contato_id: 'p-rosa', crm_stage_id: 'e-ganho' }],
    }), { cliente: 'Rosa Prado' }) as Preparado
    expect(r.resumo?.aviso).toBeUndefined()
  })

  it('pedindo o funil de retorno, olha o de retorno', async () => {
    const { criarOportunidade } = await import('@/lib/copilot/ferramentas/gestao-escrita')
    const r = await criarOportunidade.preparar(ferramenta({
      clients: [ROSA], crm_funnels: FUNIS, crm_stages: ETAPAS, contacts: [PESSOA],
      leads: [{ id: 'l-aberta', tenant_id: 't1', contato_id: 'p-rosa', crm_stage_id: 'e-ret' }],
    }), { cliente: 'Rosa Prado', funil: 'Retorno' }) as Preparado
    expect(r.resumo?.aviso).toMatch(/Já existe uma oportunidade aberta neste funil\./)
  })
})

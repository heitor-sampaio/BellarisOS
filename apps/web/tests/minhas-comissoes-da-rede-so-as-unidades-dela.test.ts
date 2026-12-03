import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * A8 da 65ª simulação (comissoes MC-01 e MC-03; indicadores VP-06; princípio 3).
 *
 * A Dra. Benedita tem "A rede inteira" e atende só em Noronha. Nas Minhas
 * comissões do portal da rede (`/admin/financeiro/comissoes`), a tela dizia
 * "nas 2 unidades" e oferecia Vitória no filtro, onde ela não atende nem tem
 * comissão. A página da rede passava à vista pessoal TODAS as unidades de
 * leitura; a da unidade já usava as unidades das comissões DELA
 * (`unidadesDasMinhasComissoes`: as do "Atende" e as com comissão no nome dela).
 * Quem tem o Financeiro em Ver continua com todas.
 */

const estado = vi.hoisted(() => ({
  ctx: {} as Record<string, unknown>,
  comissoesPorUnidade: {} as Record<string, number>,
}))

const NORONHA = { id: 'noronha', name: 'Noronha', slug: 'grumixama-noronha', ativa: true }
const VITORIA = { id: 'vitoria', name: 'Vitória', slug: 'grumixama-vitoria', ativa: true }

vi.mock('@/lib/abrangencia-do-portal', () => ({ portalDaRede: async () => estado.ctx }))
vi.mock('@/lib/auth', () => ({
  assertRecurso: () => {},
  can: (ctx: { permissions: Record<string, string> }, modulo: string, nivel: string) =>
    nivel === 'VIEW' ? ['VIEW', 'MANAGE'].includes(ctx.permissions[modulo] ?? 'NONE') : ctx.permissions[modulo] === 'MANAGE',
  vistaPessoal: (ctx: { vista?: string | null }) => ctx.vista ?? null,
}))
vi.mock('@/lib/unidades/da-tela', () => ({
  unidadesParaLer: async () => [NORONHA, VITORIA],
  nomeNaTela: (u: { name: string }) => u.name,
}))
vi.mock('@/app/_shared/comissoes-da-equipe', () => ({ ComissoesDaEquipe: () => null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from() {
      const filtros: Record<string, unknown> = {}
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.eq = (col: string, v: unknown) => { filtros[col] = v; return b }
      b.then = (ok: (r: unknown) => unknown, erro: (e: unknown) => unknown) =>
        Promise.resolve({ count: estado.comissoesPorUnidade[String(filtros.branch_id)] ?? 0, error: null }).then(ok, erro)
      return b
    },
  }),
}))

beforeEach(() => { estado.comissoesPorUnidade = {} })

async function unidadesDaTela(sp: Record<string, string> = {}) {
  const { default: Pagina } = await import('@/app/admin/financeiro/comissoes/page')
  const el = await Pagina({ searchParams: Promise.resolve(sp) }) as unknown as { props: { unidades: { id: string }[]; unidadeAtual?: string } }
  return { ids: el.props.unidades.map(u => u.id), unidadeAtual: el.props.unidadeAtual }
}

describe('A8: as Minhas comissões do portal da rede mostram só as unidades das comissões dela', () => {
  it('quem atende só em Noronha, sem comissão em Vitória, vê só Noronha', async () => {
    estado.ctx = { tenantId: 't1', branchId: null, permissions: { financial: 'NONE' }, vista: 'benedita', atendeEm: ['noronha'] }
    expect((await unidadesDaTela()).ids).toEqual(['noronha'])
  })

  it('a unidade com comissão no nome dela entra, mesmo fora do "Atende"', async () => {
    estado.ctx = { tenantId: 't1', branchId: null, permissions: { financial: 'NONE' }, vista: 'benedita', atendeEm: ['noronha'] }
    estado.comissoesPorUnidade = { vitoria: 2 }
    expect((await unidadesDaTela()).ids).toEqual(['noronha', 'vitoria'])
  })

  it('o filtro pelo endereço só aceita uma unidade dela', async () => {
    estado.ctx = { tenantId: 't1', branchId: null, permissions: { financial: 'NONE' }, vista: 'benedita', atendeEm: ['noronha'] }
    expect((await unidadesDaTela({ unidade: 'grumixama-vitoria' })).unidadeAtual).toBeUndefined()
  })

  it('quem tem o Financeiro em Ver segue com todas as unidades da rede', async () => {
    estado.ctx = { tenantId: 't1', branchId: null, permissions: { financial: 'VIEW' }, vista: null, atendeEm: [] }
    expect((await unidadesDaTela()).ids).toEqual(['noronha', 'vitoria'])
  })
})

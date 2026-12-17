import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NO_PERMISSIONS } from '@/lib/permissions'
import type { ResolvedPermissions } from '@/lib/permissions'
import { destinoDoResultado } from '@/lib/busca/destino'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2 (etapa 3, Busca): "Corrigir".
 * Quem tem a Agenda em Gerenciar e não tem Clientes em Ver não achava cliente
 * pela busca, e o modal de agendar dela acha. Agora acha, para agendar: a linha
 * leva ao novo agendamento com ela, e não à ficha (a ficha continua pedindo
 * Clientes em Ver). Sem o Clientes, a cliente se acha só pelo nome (AL-01).
 */

const chamadas: { fn: string; args: Record<string, unknown> }[] = []
let permissoes: ResolvedPermissions = NO_PERMISSIONS
const nivel = (n?: string) => (n === 'MANAGE' ? 2 : n === 'VIEW' ? 1 : 0)

vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ({ tenantId: 't-1', branchId: null, isClient: false, permissions: permissoes, plano: null }),
  assertUnidade: () => {},
  temRecurso: () => true,
  can: (ctx: { permissions: ResolvedPermissions }, m: keyof ResolvedPermissions, n: string) => nivel(ctx.permissions[m]) >= nivel(n),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      chamadas.push({ fn, args })
      if (fn !== 'busca_universal') return { data: [], error: null }
      const tipos = args.p_tipos as string[]
      const cliente = tipos.includes('cliente') || tipos.includes('cliente_pelo_nome')
      return { data: cliente ? [{ tipo: 'cliente', id: 'c-1', titulo: 'Rosa Lima', subtitulo: '(85) 99100-0034', extra: { email: 'rosa@x.com' } }] : [], error: null }
    },
  }),
}))
vi.mock('@/lib/db', () => ({
  ler: async (q: Promise<{ data: unknown }>) => (await q).data,
  mensagemDoErro: (e: unknown) => String(e),
}))
vi.mock('@/lib/cached-queries', () => ({ getCachedBranchBySlug: async () => null }))
vi.mock('@/lib/inbox/pagina', () => ({ idsDaPaginaDoInbox: async () => [] }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDoRecorte: async () => 'America/Sao_Paulo',
  fusoDaUnidade: async () => 'America/Sao_Paulo',
}))

const { buscarTudo } = await import('@/actions/busca')

const da = (fn: string) => chamadas.find(c => c.fn === fn)?.args
const clientesDe = (r: Awaited<ReturnType<typeof buscarTudo>>) => (r.grupos ?? []).find(g => g.tipo === 'cliente')?.itens ?? []

beforeEach(() => { chamadas.length = 0 })

describe('a Agenda em Gerenciar sem o Clientes acha a cliente para agendar', () => {
  it('acha pelo nome, só as ativas, e a linha leva ao agendar', async () => {
    permissoes = { ...NO_PERMISSIONS, agenda: 'MANAGE' }
    const r = await buscarTudo('rosa', null)
    expect(da('busca_universal')?.p_tipos).toEqual(['cliente_pelo_nome', 'agendamento'])
    expect(da('busca_clientes_arquivados'), 'a arquivada não se agenda').toBeUndefined()
    const rosa = clientesDe(r)[0]!
    expect(rosa).toMatchObject({ id: 'c-1', titulo: 'Rosa Lima', subtitulo: null, paraAgendar: true })
    expect(destinoDoResultado('/centro/dashboard', 'centro', rosa)).toBe('/centro/agenda?novo=1&cliente=c-1')
    expect(destinoDoResultado('/admin/dashboard', null, rosa)).toBe('/admin/agenda?novo=1&cliente=c-1')
  })

  it('a Agenda só em Ver não agenda: não acha cliente', async () => {
    permissoes = { ...NO_PERMISSIONS, agenda: 'VIEW' }
    const r = await buscarTudo('rosa', null)
    expect(da('busca_universal')?.p_tipos).toEqual(['agendamento'])
    expect(clientesDe(r)).toEqual([])
  })

  it('com o Clientes em Ver, a linha abre a ficha, como sempre', async () => {
    permissoes = { ...NO_PERMISSIONS, agenda: 'MANAGE', clients: 'VIEW' }
    const r = await buscarTudo('rosa', null)
    expect(da('busca_universal')?.p_tipos).toEqual(['cliente', 'agendamento'])
    const rosa = clientesDe(r)[0]!
    expect(rosa.paraAgendar).toBeUndefined()
    expect(destinoDoResultado('/centro/dashboard', 'centro', rosa)).toBe('/centro/clients/c-1')
  })

  it('com o Prontuário em Ver, a ficha abre na aba dele: a linha segue levando à ficha', async () => {
    permissoes = { ...NO_PERMISSIONS, agenda: 'MANAGE', medical_records: 'VIEW' }
    const r = await buscarTudo('rosa', null)
    expect(da('busca_clientes_arquivados')).toMatchObject({ p_so_nome: true })
    expect(clientesDe(r)[0]!.paraAgendar).toBeUndefined()
  })
})

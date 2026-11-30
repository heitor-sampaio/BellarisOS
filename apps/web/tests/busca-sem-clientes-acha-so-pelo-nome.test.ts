import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NO_PERMISSIONS } from '@/lib/permissions'
import type { ResolvedPermissions } from '@/lib/permissions'

/**
 * Sem o Clientes, a busca acha a cliente SÓ PELO NOME (D2/A4 da 51ª; CG-17 e
 * BA-05 do catálogo; o resumo do cargo diz "Sem Clientes, ela acha a cliente
 * pela busca (só pelo nome)…", `prontuarioSemClientesNoResumo`). Quem tem só o
 * Prontuário achava a cliente digitando o telefone ou o CPF: a linha saía sem
 * o cadastro (`semOCadastro`), mas o número que ela não pode ver confirmava de
 * quem era — e o resumo prometia o contrário (princípio 3).
 *
 * A regra mora no banco (`busca_universal` com o tipo `cliente_pelo_nome`, e
 * `busca_clientes_arquivados` com `p_so_nome`); quem decide é o servidor, pelo
 * Clientes em Ver.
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
    rpc: async (fn: string, args: Record<string, unknown>) => { chamadas.push({ fn, args }); return { data: [], error: null } },
  }),
}))
vi.mock('@/lib/db', () => ({
  ler: async (q: Promise<{ data: unknown }>) => (await q).data,
  mensagemDoErro: (e: unknown) => String(e),
}))
vi.mock('@/lib/cached-queries', () => ({ getCachedBranchBySlug: async () => null }))
vi.mock('@/lib/inbox/pagina', () => ({ idsDaPaginaDoInbox: async () => [] }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDoRecorte: async () => 'America/Sao_Paulo' }))

const { buscarTudo } = await import('@/actions/busca')

const da = (fn: string) => chamadas.find(c => c.fn === fn)?.args

beforeEach(() => { chamadas.length = 0 })

describe('a busca sem o Clientes acha a cliente só pelo nome', () => {
  it('só o Prontuário: o banco procura a cliente pelo nome, nas ativas e nas arquivadas', async () => {
    permissoes = { ...NO_PERMISSIONS, medical_records: 'MANAGE' }
    await buscarTudo('85991000034', null)
    expect(da('busca_universal')?.p_tipos).toEqual(['cliente_pelo_nome'])
    expect(da('busca_clientes_arquivados')).toMatchObject({ p_so_nome: true })
  })

  it('com o Clientes em Ver: nome, e-mail, telefone e CPF, como sempre', async () => {
    permissoes = { ...NO_PERMISSIONS, clients: 'VIEW' }
    await buscarTudo('85991000034', null)
    expect(da('busca_universal')?.p_tipos).toContain('cliente')
    expect(da('busca_universal')?.p_tipos).not.toContain('cliente_pelo_nome')
    expect(da('busca_clientes_arquivados')).not.toHaveProperty('p_so_nome')
  })

  it('a migration: o tipo cliente_pelo_nome casa só o nome, e as arquivadas recebem p_so_nome', () => {
    const MIGRATIONS = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
    const nomes = readdirSync(MIGRATIONS).filter(n => n.endsWith('.sql')).sort().reverse()
    const ultima = (marca: string) => nomes.map(n => ({ n, sql: readFileSync(join(MIGRATIONS, n), 'utf8') }))
      .find(m => m.sql.includes(marca))!
    const universal = ultima('public.busca_universal(')
    expect(universal.sql, universal.n).toMatch(/'cliente_pelo_nome' = any\(p_tipos\)/)
    expect(universal.sql, universal.n).toMatch(/private\.tem_todas\(private\.sem_acento\(c\.name\), q\.v_palavras\)/)
    const arquivadas = ultima('public.busca_clientes_arquivados(')
    expect(arquivadas.sql, arquivadas.n).toMatch(/p_so_nome boolean default false/)
    expect(arquivadas.sql, arquivadas.n).toMatch(/grant execute on function public\.busca_clientes_arquivados\(uuid, text, integer, boolean\) to service_role/)
    expect(arquivadas.sql.trimEnd().endsWith(`notify pgrst, 'reload schema';`), arquivadas.n).toBe(true)
  })
})

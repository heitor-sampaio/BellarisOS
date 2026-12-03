import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'

/**
 * A exclusão de conta (a Google Play exige que a conta se exclua de dentro do
 * app e por uma página pública). As falas do Heitor, 2026-12-03: "precisamos
 * adicionar a exclusão de conta"; R85, a cliente: "Apaga o login e avisa cada
 * rede do pedido de eliminação (a proposta)"; R86, a equipe: "Exclui pelo app,
 * com essas travas (a proposta)".
 *
 * - Pede a senha de novo, com limite de tentativas por conta (conferir a senha
 *   não vira oráculo sem limite, J-68).
 * - A sessão de suporte não exclui conta de ninguém.
 * - A última Admin ativa da rede não exclui.
 * - O login apagado é o da SESSÃO, nunca um id que chega do navegador.
 * - Tudo numa função do banco (`conta_excluir`), fechada a quem não é o servidor.
 */

type Ctx = {
  userId: string; internalUserId: string | null; tenantId: string | null; clientId: string | null
  isClient: boolean; isNetworkAdmin: boolean; suporte: unknown; branchId: string | null; userName: string
}
let contexto: Ctx
let emSuporte = false
let tentativaLiberada = true
let senhaCerta = 'senha-certa'
let respostaDaExclusao: { data: unknown; error: { message: string } | null }
const rpcs: { nome: string; args: Record<string, unknown> }[] = []
const senhasConferidas: { email: string; password: string }[] = []
const avisos: { userId: string; type: string; title: string }[] = []

vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('next/server', () => ({ after: (fn: () => unknown) => { void fn() } }))
vi.mock('@/lib/auth', () => ({ getTenantContext: async () => contexto }))
vi.mock('@/lib/suporte/sessao', () => ({ emSessaoDeSuporte: async () => emSuporte }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { signOut: async () => ({ error: null }) } }),
}))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async (c: { email: string; password: string }) => {
        senhasConferidas.push(c)
        return c.password === senhaCerta
          ? { data: { session: {} }, error: null }
          : { data: { session: null }, error: { message: 'Invalid login credentials', code: 'invalid_credentials' } }
      },
      signOut: async () => ({ error: null }),
    },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (nome: string, args: Record<string, unknown>) => {
      rpcs.push({ nome, args })
      if (nome === 'conta_exclusao_tentar') return { data: tentativaLiberada, error: null }
      if (nome === 'conta_excluir') return respostaDaExclusao
      return { data: null, error: null }
    },
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: `${id}@bellaris.invalid` } }, error: null }) } },
  }),
}))
vi.mock('@/lib/conta/avisos-da-exclusao', () => ({
  avisarRedesDaClienteQueExcluiu: async (fichas: { tenant_id: string; client_id: string }[]) => {
    for (const f of fichas) avisos.push({ userId: f.tenant_id, type: 'conta.excluida', title: f.client_id })
  },
  avisarEquipeDoMembroQueExcluiu: async (m: { id: string }) => { avisos.push({ userId: m.id, type: 'equipe.conta_excluida', title: '' }) },
}))
vi.mock('@/lib/events/cadastro', () => ({ membroDesativado: async () => {} }))

const CLIENTE: Ctx = {
  userId: 'auth-cliente', internalUserId: null, tenantId: null, clientId: 'ficha-1',
  isClient: true, isNetworkAdmin: false, suporte: null, branchId: null, userName: '',
}
const MEMBRO: Ctx = {
  userId: 'auth-membro', internalUserId: 'u-1', tenantId: 't-1', clientId: null,
  isClient: false, isNetworkAdmin: false, suporte: null, branchId: null, userName: 'Renata',
}

beforeEach(() => {
  contexto = CLIENTE
  emSuporte = false
  tentativaLiberada = true
  senhaCerta = 'senha-certa'
  respostaDaExclusao = { data: { membro: null, fichas: [{ tenant_id: 't-1', client_id: 'ficha-1', nome: 'Ana' }, { tenant_id: 't-2', client_id: 'ficha-2', nome: 'Ana' }] }, error: null }
  rpcs.length = 0
  senhasConferidas.length = 0
  avisos.length = 0
})

const excluir = async (senha: string) => (await import('@/actions/conta')).excluirMinhaConta(senha)
const excluiu = () => rpcs.some(r => r.nome === 'conta_excluir')

describe('excluirMinhaConta', () => {
  it('a sessão de suporte não exclui conta de ninguém, nem confere a senha', async () => {
    contexto = MEMBRO
    emSuporte = true
    const r = await excluir('senha-certa')
    expect('error' in r && r.error).toMatch(/suporte/i)
    expect(senhasConferidas).toEqual([])
    expect(excluiu()).toBe(false)
  })

  it('a marca do suporte no contexto também recusa', async () => {
    contexto = { ...MEMBRO, suporte: { id: 's-1' } }
    const r = await excluir('senha-certa')
    expect('error' in r && r.error).toMatch(/suporte/i)
    expect(excluiu()).toBe(false)
  })

  it('sem senha, recusa sem gastar tentativa', async () => {
    const r = await excluir('   ')
    expect('error' in r && r.error).toBeTruthy()
    expect(rpcs).toEqual([])
  })

  it('passado o limite de tentativas, recusa antes de conferir a senha', async () => {
    tentativaLiberada = false
    const r = await excluir('senha-certa')
    expect('error' in r && r.error).toMatch(/tentativas/i)
    expect(rpcs.map(x => x.nome)).toEqual(['conta_exclusao_tentar'])
    expect(rpcs[0]!.args).toEqual({ p_auth_id: 'auth-cliente' })
    expect(senhasConferidas).toEqual([])
    expect(excluiu()).toBe(false)
  })

  it('a senha errada recusa e não exclui', async () => {
    const r = await excluir('senha-errada')
    expect('error' in r && r.error).toMatch(/senha/i)
    expect(senhasConferidas).toEqual([{ email: 'auth-cliente@bellaris.invalid', password: 'senha-errada' }])
    expect(excluiu()).toBe(false)
  })

  it('a cliente: apaga o login DA SESSÃO, avisa cada rede e vai à página pública', async () => {
    const r = await excluir('senha-certa')
    expect(r).toEqual({ redirectTo: '/excluir-conta?feito=1' })
    expect(rpcs.find(x => x.nome === 'conta_excluir')!.args).toEqual({ p_auth_id: 'auth-cliente' })
    expect(avisos.filter(a => a.type === 'conta.excluida').map(a => a.userId)).toEqual(['t-1', 't-2'])
  })

  it('a equipe: a última Admin ativa da rede é recusada com a saída pela Ajuda', async () => {
    contexto = { ...MEMBRO, isNetworkAdmin: true }
    respostaDaExclusao = { data: null, error: { message: 'ultima_admin' } }
    const r = await excluir('senha-certa')
    expect('error' in r && r.error).toMatch(/única Admin/)
    expect('error' in r && r.error).toMatch(/Ajuda/)
    expect(avisos).toEqual([])
  })

  it('a equipe: excluída, quem tem a Equipe em Gerenciar é avisado', async () => {
    contexto = MEMBRO
    respostaDaExclusao = { data: { membro: { id: 'u-1', tenant_id: 't-1', nome: 'Renata' }, fichas: [] }, error: null }
    const r = await excluir('senha-certa')
    expect(r).toEqual({ redirectTo: '/excluir-conta?feito=1' })
    expect(avisos).toEqual([{ userId: 'u-1', type: 'equipe.conta_excluida', title: '' }])
  })

  it('a sessão de suporte aberta na conta (o banco recusa) chega como recusa, não como erro cru', async () => {
    contexto = MEMBRO
    respostaDaExclusao = { data: null, error: { message: 'suporte_ativo' } }
    const r = await excluir('senha-certa')
    expect('error' in r && r.error).toMatch(/suporte/i)
  })
})

const raiz = path.join(__dirname, '..')
const repo = path.join(raiz, '..', '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')

describe('a página pública /excluir-conta', () => {
  it('existe e é pública (o proxy não a manda ao login)', () => {
    expect(existsSync(path.join(raiz, 'app/excluir-conta/page.tsx'))).toBe(true)
    expect(fonte('lib/supabase/middleware.ts')).toMatch(/PUBLICAS\s*=\s*\[[^\]]*'\/excluir-conta'/)
  })

  it('o endereço não vira slug de unidade', async () => {
    const { ENDERECOS_RESERVADOS } = await import('@/lib/unidades/endereco')
    expect(ENDERECOS_RESERVADOS).toContain('excluir-conta')
  })

  it('a política de privacidade leva a ela e não diz mais que não há botão de eliminação', () => {
    const p = fonte('app/privacidade/page.tsx')
    expect(p).toContain('/excluir-conta')
    expect(p).not.toContain('não tem um botão de eliminação')
  })

  it('o botão está no perfil da cliente e na troca de senha da equipe', () => {
    expect(fonte('app/[slug]/cliente/perfil/page.tsx')).toContain('ExcluirMinhaConta')
    expect(fonte('app/(auth)/update-password/page.tsx')).toContain('ExcluirMinhaConta')
  })
})

describe('a migration da exclusão', () => {
  const dir = path.join(repo, 'supabase/migrations')
  const arquivo = readdirSync(dir).find(f => /^202701165\d{5}_.*exclus/.test(f))

  it('está no intervalo combinado e recarrega o esquema', () => {
    expect(arquivo, 'a migration 20270116500001..599999').toBeTruthy()
    expect(readFileSync(path.join(dir, arquivo!), 'utf8')).toMatch(/notify pgrst, 'reload schema'/)
  })

  it('as funções são só do servidor', () => {
    const sql = readFileSync(path.join(dir, arquivo!), 'utf8')
    for (const f of ['conta_excluir', 'conta_exclusao_tentar']) {
      expect(sql).toMatch(new RegExp(`revoke execute on function public\\.${f}\\([^)]*\\) from public, anon, authenticated`))
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to service_role`))
    }
  })

  it('não apaga nada clínico nem financeiro, nem a ficha nem o membro', () => {
    const sql = readFileSync(path.join(dir, arquivo!), 'utf8').toLowerCase()
    const apagados = [...sql.matchAll(/delete\s+from\s+([\w.]+)/g)].map(m => m[1])
    for (const t of apagados) expect(['auth.users', 'public.push_tokens', 'public.web_push_subscriptions', 'private.exclusao_de_conta_tentativas']).toContain(t)
    expect(sql).not.toMatch(/on delete cascade/)
  })
})

/**
 * O e-mail sai do membro (a R86 aprovada: excluir "apaga o login (o e-mail e a
 * senha)"). O nome fica no que a pessoa fez; o e-mail é dado do login. A coluna
 * é NOT NULL, então vira um marcador sem dado pessoal e único (pelo id), o que
 * também libera `users_tenant_id_email_key`: a rede pode cadastrar a pessoa de
 * novo como membro novo.
 */
describe('o e-mail do membro excluído', () => {
  const dir = path.join(repo, 'supabase/migrations')
  const arquivo = readdirSync(dir).find(f => /^202701165\d{5}_.*exclus/.test(f))

  it('a função troca o e-mail pelo marcador do id', () => {
    const sql = readFileSync(path.join(dir, arquivo!), 'utf8')
    expect(sql).toMatch(/email\s*=\s*'conta-excluida-'\s*\|\|\s*v_membro\.id(::text)?\s*\|\|\s*'@excluida\.invalid'/)
  })

  it('o marcador não leva dado pessoal e a Equipe não o mostra', async () => {
    const { emailDeContaExcluida, emailParaMostrar } = await import('@/lib/conta/email-do-membro')
    const marcador = emailDeContaExcluida('7d1c0f5e-0000-4000-8000-000000000001')
    expect(marcador).toBe('conta-excluida-7d1c0f5e-0000-4000-8000-000000000001@excluida.invalid')
    expect(emailParaMostrar({ email: marcador, conta_excluida_em: '2026-12-03T12:00:00Z' })).toBeNull()
    expect(emailParaMostrar({ email: marcador, conta_excluida_em: null })).toBeNull()
    expect(emailParaMostrar({ email: 'renata@x.com', conta_excluida_em: null })).toBe('renata@x.com')
  })

  it('as duas Equipes mostram o e-mail por emailParaMostrar', () => {
    for (const f of ['app/admin/team/page.tsx', 'app/[slug]/team/page.tsx']) {
      expect(fonte(f), f).toContain('emailParaMostrar(')
      expect(fonte(f), f).not.toMatch(/\{m\.email\}/)
    }
  })
})

/**
 * Revisão de 03/12 (o coordenador): o aviso "excluiu a conta" respeita o
 * alcance da Equipe (`alcancaOMembro` com todas as unidades, a mesma regra do
 * Desativar e do repasse); a última Admin tem UMA trava no banco para os três
 * caminhos (excluir, rebaixar, desativar); e nenhuma FK para auth.users
 * estoura a exclusão.
 */
describe('o aviso da Equipe vai a quem alcança a pessoa', () => {
  const A = 'unidade-a', B = 'unidade-b'
  const quem = (id: string, branch_id: string | null, outras_unidades: string[] = []) => ({ id, branch_id, outras_unidades })

  it('de quem é da unidade A: quem é da rede inteira e quem tem a A; nunca quem só tem a B', async () => {
    const { quemRecebeOAvisoDaExclusao } = await import('@/lib/conta/quem-recebe-o-aviso')
    const ids = quemRecebeOAvisoDaExclusao(
      quem('excluida', A),
      [quem('rede', null), quem('so-a', A), quem('so-b', B), quem('a-e-b', B, [A]), quem('excluida', A)],
      new Set(['admin-1']),
    )
    expect([...ids].sort()).toEqual(['a-e-b', 'admin-1', 'rede', 'so-a'])
  })

  it('de quem é da rede inteira: só quem é da rede inteira, e as Admins', async () => {
    const { quemRecebeOAvisoDaExclusao } = await import('@/lib/conta/quem-recebe-o-aviso')
    const ids = quemRecebeOAvisoDaExclusao(quem('excluida', null), [quem('rede', null), quem('so-a', A), quem('a-e-b', A, [B])], new Set(['admin-1', 'excluida']))
    expect([...ids].sort()).toEqual(['admin-1', 'rede'])
  })

  it('de quem tem A e B: quem alcança as duas', async () => {
    const { quemRecebeOAvisoDaExclusao } = await import('@/lib/conta/quem-recebe-o-aviso')
    const ids = quemRecebeOAvisoDaExclusao(quem('excluida', A, [B]), [quem('so-a', A), quem('a-e-b', B, [A])], new Set())
    expect([...ids]).toEqual(['a-e-b'])
  })

  it('a função do banco devolve as unidades de quem excluiu', () => {
    const dir = path.join(repo, 'supabase/migrations')
    const sql = readFileSync(path.join(dir, readdirSync(dir).find(f => /^202701165\d{5}_.*exclus/.test(f))!), 'utf8')
    expect(sql).toMatch(/'branch_id', v_membro\.branch_id/)
    expect(sql).toMatch(/'outras_unidades', v_membro\.outras_unidades/)
  })
})

describe('a última Admin ativa: uma trava no banco para excluir, rebaixar e desativar', () => {
  const dir = path.join(repo, 'supabase/migrations')
  const migrations = () => readdirSync(dir).filter(f => /^202701165\d{5}_/.test(f)).map(f => readFileSync(path.join(dir, f), 'utf8')).join('\n')

  it('um gatilho em users, antes de mudar is_active, role_id ou tenant_id, com o mesmo advisory lock', () => {
    const sql = migrations()
    expect(sql).toMatch(/create trigger \w+\s+before update of is_active, role_id, tenant_id on public\.users/)
    const corpo = /create or replace function private\.users_ultima_admin\(\)[\s\S]*?end \$\$;/.exec(sql)?.[0] ?? ''
    expect(corpo, 'a função do gatilho').toMatch(/pg_advisory_xact_lock\(hashtext\('admins_da_rede:' \|\| old\.tenant_id::text\)\)/)
    expect(corpo).toMatch(/raise exception 'ultima_admin/)
  })

  it('desativar e trocar o cargo dizem a recusa do banco em português, não o erro cru', () => {
    const team = fonte('actions/team.ts')
    expect(team.match(/ultima_admin/g)?.length ?? 0, 'o desativar e o editar leem a recusa').toBeGreaterThanOrEqual(2)
  })
})

describe('nenhuma FK para auth.users estoura a exclusão', () => {
  const dir = path.join(repo, 'supabase/migrations')
  const sql = () => readFileSync(path.join(dir, readdirSync(dir).find(f => /^202701165\d{5}_.*exclus/.test(f))!), 'utf8')

  it('o comentário cita o histórico de preço, e a migration passa as FKs da sessão pública para set null', () => {
    expect(sql()).toContain('procedure_price_history.changed_by')
    expect(sql()).toMatch(/confrelid = 'auth\.users'::regclass/)
    expect(sql()).toMatch(/on delete set null/)
  })
})

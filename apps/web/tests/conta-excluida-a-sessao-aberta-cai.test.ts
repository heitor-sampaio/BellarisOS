import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * D1 da 68ª simulação (crm-inbox, "A cliente exclui a CONTA pelo app": "apaga o
 * login (e-mail e senha) na hora: o acesso ao app acaba em todas as redes";
 * plataforma, "Excluir a própria conta, a equipe (R86, 2026-12-03)"): a sessão
 * aberta ANTES de excluir seguia valendo. O app da cliente abria Início,
 * Perfil e Agendamentos minutos depois, porque o contexto valida o token
 * localmente (`getClaims`) e, sem ficha ligada ao login, ficava com a claim
 * `client_id` do token.
 *
 * O contexto não pergunta ao Auth a cada requisição (é caro). Ele lê o que já
 * lia, em cache, e a exclusão expira: as fichas do login (`clients.auth_id`
 * fica nulo) e o membro (`users.conta_excluida_em`). Sem ficha nenhuma, a
 * cliente cai fora; o membro com a conta excluída também. Os dois vão à
 * página que diz o que aconteceu (`/excluir-conta?feito=1`), a mesma de quem
 * excluiu no aparelho.
 */

type Membro = {
  id: string; name: string; roleId: string | null; roleLabel: string; ehAdminDaRede: boolean; semCargo: boolean
  providesServices: boolean; atendeEm: string[]; branchId: string | null; outrasUnidades: string[]
  isActive: boolean; pctDeVendaProprio: boolean; contaExcluida?: boolean
}

let claims: Record<string, unknown>
let fichas: { clientId: string; tenantId: string; slug: string | null; slugsDaRede?: string[]; unidade: string; rede: string }[]
let membro: Membro | null
let caminho = 'GET /moinhos/cliente'

vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`) },
}))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (k: string) => (k === 'x-bellaris-caminho' ? caminho : null) }),
  cookies: async () => ({ get: () => undefined }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getClaims: async () => ({ data: { claims }, error: null }) } }),
}))
vi.mock('@/lib/cached-queries', () => ({
  getCachedMember: async () => membro,
  getCachedFichasDoLogin: async () => fichas,
  getCachedRede: async () => null,
  getCachedRedeDoCliente: async () => 't-1',
  getCachedRolePermissions: async () => [],
  getCachedRoleReportTabs: async () => [],
  getCachedTodasAsUnidades: async () => [],
}))
vi.mock('@/lib/clientes/disponibilidade', () => ({
  redeAbreParaCliente: async () => true,
  fichasQueAbrem: async (f: unknown[]) => f,
}))
vi.mock('@/lib/suporte/sessao', () => ({
  sessaoDeSuporte: async () => null, sessaoVigente: () => false, registrarAcessoDoSuporte: async () => {},
}))
vi.mock('@/lib/suporte/requisicao', () => ({ marcarSessaoDeSuporte: () => {} }))
vi.mock('@/lib/comissoes/comissao-no-nome', () => ({ temComissaoNoNome: async () => false }))

const MEMBRO: Membro = {
  id: 'u-1', name: 'Jucélia', roleId: 'r-1', roleLabel: 'Atendimento', ehAdminDaRede: false, semCargo: false,
  providesServices: true, atendeEm: [], branchId: 'b-1', outrasUnidades: [], isActive: true, pctDeVendaProprio: false,
}

beforeEach(() => {
  vi.resetModules()
  caminho = 'GET /moinhos/cliente'
  claims = { sub: 'auth-cliente', app_metadata: { role: 'CLIENT', client_id: 'ficha-1', tenant_id: null, branch_id: null } }
  fichas = [{ clientId: 'ficha-1', tenantId: 't-1', slug: 'moinhos', slugsDaRede: ['moinhos'], unidade: 'Moinhos', rede: 'Rede' }]
  membro = null
})

const contexto = async () => (await import('@/lib/auth')).getTenantContext()

describe('D1 da 68ª: a sessão aberta antes de excluir a conta cai', () => {
  it('a cliente com a ficha ligada ao login abre o portal (o controle)', async () => {
    const ctx = await contexto()
    expect(ctx.isClient).toBe(true)
    expect(ctx.clientId).toBe('ficha-1')
  })

  it('a cliente sem ficha nenhuma no login (a conta excluída) cai fora, mesmo com a claim client_id no token', async () => {
    fichas = []
    await expect(contexto()).rejects.toThrow('REDIRECT /excluir-conta?feito=1')
  })

  it('vale também fora do portal (a action, a /api): sem ficha, nenhuma requisição passa', async () => {
    fichas = []
    caminho = 'POST /api/lgpd/exportacoes/x/pdf'
    await expect(contexto()).rejects.toThrow('REDIRECT /excluir-conta?feito=1')
  })

  it('o login sem a marca de cliente (o cadastro novo, antes das claims) e sem ficha não vai à conta excluída', async () => {
    // A revisão da 68ª: `isClient` é o padrão de quem não tem `role`. O cadastro
    // novo faz o signUp antes de semearRede gravar as claims e vai ao /setup.
    claims = { sub: 'auth-novo', app_metadata: {} }
    fichas = []
    let erro: unknown = null
    try { await contexto() } catch (e) { erro = e }
    expect(String(erro ?? '')).not.toContain('/excluir-conta')
  })

  it('o membro que excluiu a conta cai na página da conta excluída, não na de "desativado"', async () => {
    claims = { sub: 'auth-membro', app_metadata: { role: 'PROFESSIONAL', tenant_id: 't-1', branch_id: 'b-1' } }
    membro = { ...MEMBRO, isActive: false, contaExcluida: true }
    await expect(contexto()).rejects.toThrow('REDIRECT /excluir-conta?feito=1')
  })

  it('o membro só desativado segue no aviso de desativado (o controle)', async () => {
    claims = { sub: 'auth-membro', app_metadata: { role: 'PROFESSIONAL', tenant_id: 't-1', branch_id: 'b-1' } }
    membro = { ...MEMBRO, isActive: false }
    await expect(contexto()).rejects.toThrow('REDIRECT /login?acesso=desativado')
  })

  it('o membro lê a marca da conta excluída no cache dele (users.conta_excluida_em, com a chave nova)', async () => {
    const { readFileSync } = await import('node:fs')
    const fonte = readFileSync(new URL('../lib/cached-queries.ts', import.meta.url), 'utf8')
    expect(fonte).toMatch(/\.select\('[^']*conta_excluida_em[^']*'\)/)
    expect(fonte).not.toContain('`member-v7-${authId}`')
  })
})

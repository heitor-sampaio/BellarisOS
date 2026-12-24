import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * Quem se cadastrou antes de 23/12 e não abriu o e-mail lia "E-mail ou senha
 * incorretos" com a senha certa. Agora entra (o Heitor, 2026-12-23: "pode
 * deixar entrar direto"); a senha errada continua recusada, sem liberar nada.
 */
let respostas: ({ code: string } | null)[] = []
const liberados: string[] = []
let libera = true

vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') } }))
vi.mock('@/lib/suporte/sessao', () => ({ emSessaoDeSuporte: async () => false }))
vi.mock('@/lib/destino-da-sessao', () => ({ destinoPelosClaims: async () => '/setup', contaSemVinculo: async () => false }))
vi.mock('@/lib/fidelidade/bonus', () => ({ bonusDePrimeiroAcesso: async () => {} }))
vi.mock('@/lib/auditoria/entrada', () => ({ registrarEntradaNaAuditoria: async () => {} }))
vi.mock('@/lib/clientes/entrada-na-auditoria', () => ({ registrarEntradaDaClienteNaAuditoria: async () => {} }))
vi.mock('@/lib/redes/criar', () => ({ semearRede: async () => ({ ok: true }), fimDoTesteParaHoje: async () => null }))
vi.mock('@/lib/cadastro/email-a-confirmar', () => ({
  liberarQuemFicouNoMeio: async (e: string) => { liberados.push(e); return libera },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: {
    signInWithPassword: async () => ({ error: respostas.shift() ?? null }),
    getUser: async () => ({ data: { user: { id: 'u1', app_metadata: {} } } }),
  } }),
}))
const { loginAction } = await import('@/actions/auth')
const entrar = () => {
  const f = new FormData(); f.set('email', 'dona@clinica.com.br'); f.set('password', 'Senha123')
  return loginAction(undefined, f)
}
beforeEach(() => { liberados.length = 0; libera = true })

describe('o login de quem não confirmou o e-mail', () => {
  it('com a senha certa, libera e entra', async () => {
    respostas = [{ code: 'email_not_confirmed' }, null]
    expect(await entrar()).toEqual({ redirectTo: '/setup' })
    expect(liberados).toEqual(['dona@clinica.com.br'])
  })
  it('com a senha errada, recusa sem liberar', async () => {
    respostas = [{ code: 'invalid_credentials' }]
    expect(await entrar()).toEqual({ error: 'E-mail ou senha incorretos' })
    expect(liberados).toEqual([])
  })
  it('não deu para liberar: recusa', async () => {
    libera = false; respostas = [{ code: 'email_not_confirmed' }]
    expect(await entrar()).toHaveProperty('error')
  })
})

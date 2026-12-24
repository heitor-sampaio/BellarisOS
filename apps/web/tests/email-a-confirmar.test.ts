import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * O e-mail se confirma ao assinar um plano, não na entrada (o Heitor,
 * 2026-12-23: "pode deixar entrar direto … a gente pede para confirmar o
 * email quando for assinar um plano"). O link leva um token assinado pelo
 * servidor: abrir prova o e-mail, em qualquer aparelho.
 */
type Usuario = { id: string; email: string; email_confirmed_at: string | null; app_metadata: Record<string, unknown> }
let usuario: Usuario
const mudancas: Record<string, unknown>[] = []
let membro: { auth_id: string } | null

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ ilike: () => ({ limit: async () => ({ data: membro ? [membro] : [], error: null }) }) }) }),
    auth: { admin: {
      getUserById: async (id: string) => id === usuario.id ? { data: { user: usuario }, error: null } : { data: { user: null }, error: { message: 'User not found' } },
      updateUserById: async (_: string, d: Record<string, unknown>) => { mudancas.push(d); return { error: null } },
    } },
  }),
}))

const { tokenDoEmail, confirmarPeloToken, emailQueFalta, liberarQuemFicouNoMeio } = await import('@/lib/cadastro/email-a-confirmar')
const AGORA = new Date('2026-12-23T12:00:00Z')

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'segredo-do-teste'
  mudancas.length = 0
  membro = { auth_id: 'u1' }
  usuario = { id: 'u1', email: 'dona@clinica.com.br', email_confirmed_at: '2026-12-23', app_metadata: { email_a_confirmar: true } }
})

describe('o link do e-mail', () => {
  it('confirma: tira a marca do login', async () => {
    expect(await confirmarPeloToken(tokenDoEmail('u1', usuario.email, AGORA), AGORA)).toBe('u1')
    expect(mudancas).toEqual([{ app_metadata: { email_a_confirmar: null } }])
  })
  it('aberto de novo, continua valendo e não grava nada', async () => {
    usuario.app_metadata = {}
    expect(await confirmarPeloToken(tokenDoEmail('u1', usuario.email, AGORA), AGORA)).toBe('u1')
    expect(mudancas).toEqual([])
  })
  it('mexido, vencido, vazio ou de um e-mail que já mudou: não confirma', async () => {
    const bom = tokenDoEmail('u1', usuario.email, AGORA)
    const outro = tokenDoEmail('u1', 'outra@clinica.com.br', AGORA)
    expect(await confirmarPeloToken(`${bom.split('.')[0]}.${outro.split('.')[1]}`, AGORA)).toBeNull()
    expect(await confirmarPeloToken(bom, new Date('2026-12-31T12:00:00Z'))).toBeNull()
    expect(await confirmarPeloToken(outro, AGORA)).toBeNull()
    expect(await confirmarPeloToken('', AGORA)).toBeNull()
    expect(mudancas).toEqual([])
  })
})

describe('quem falta confirmar', () => {
  it('com a marca, diz o e-mail; sem ela, nada', async () => {
    expect(await emailQueFalta('u1')).toBe('dona@clinica.com.br')
    usuario.app_metadata = {}
    expect(await emailQueFalta('u1')).toBeNull()
  })
  it('sem conseguir ler o login, lança: a trava não abre por erro', async () => {
    await expect(emailQueFalta('u2')).rejects.toThrow()
  })
})

describe('quem se cadastrou antes de 23/12 e não confirmou', () => {
  it('é liberado, com a marca', async () => {
    usuario.email_confirmed_at = null; usuario.app_metadata = {}
    expect(await liberarQuemFicouNoMeio('Dona@Clinica.com.br')).toBe(true)
    expect(mudancas).toEqual([{ email_confirm: true, app_metadata: { email_a_confirmar: true } }])
  })
  it('quem não é membro de rede nenhuma não é liberado', async () => {
    membro = null; usuario.email_confirmed_at = null
    expect(await liberarQuemFicouNoMeio(usuario.email)).toBe(false)
    expect(mudancas).toEqual([])
  })
})

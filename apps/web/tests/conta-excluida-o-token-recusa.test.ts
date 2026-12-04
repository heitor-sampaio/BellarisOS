import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'

/**
 * D1 da 68ª simulação: `/api/auth/token` devolveu 200 com o token para a
 * cliente e para o membro que tinham excluído a conta (o do membro cerca de
 * 1 h depois). A rota validava o token só pela assinatura (`getClaims`): o
 * token emitido antes da exclusão vale até vencer, e o navegador seguia com o
 * Realtime aberto.
 *
 * A rota é pedida pouco (o Realtime renova o token um minuto antes de vencer),
 * então ela pergunta ao Auth se o LOGIN ainda existe (`admin.getUserById`): a
 * exclusão apaga o login. Sem login, 401 (o navegador fala como anônimo, e a
 * RLS não abre nada). Falha do Auth que não é "não existe" não vira "sem
 * sessão": responde 503, e o navegador tenta de novo.
 *
 * A pergunta NÃO passa pelo cliente dos cookies (o E2E da 68ª contra o build):
 * o `getUser` do auth-js, quando o Auth responde que a sessão não existe mais
 * (a senha trocada pelo admin derruba as sessões), apaga os cookies da sessão
 * na resposta. A sessão de quem tem o login vivo caía inteira, e
 * `e2e/sessao-httponly.spec.ts` e `e2e/conta-exclusao.spec.ts` falharam.
 */

let login: { data: { user: { id: string } | null }; error: Error | { status?: number; code?: string; message: string } | null }
const perguntadoAoAuth: string[] = []
const getUserDosCookies = vi.fn(async () => { throw new Error('a rota não pergunta pelo cliente dos cookies') })

vi.mock('@estetica-os/nucleo/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () => ({ data: { claims: { sub: 'auth-1' } }, error: null }),
      getSession: async () => ({ data: { session: { access_token: 'token-velho', expires_at: 2_000_000_000 } } }),
      getUser: getUserDosCookies,
    },
  }),
}))

vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: { admin: { getUserById: async (id: string) => { perguntadoAoAuth.push(id); return login } } },
  }),
}))

const pedido = () => ({ headers: new Headers({ 'sec-fetch-site': 'same-origin' }) }) as unknown as Parameters<typeof import('@estetica-os/nucleo/lib/supabase/rota-do-token').rotaDoToken>[0]
const token = async () => (await import('@estetica-os/nucleo/lib/supabase/rota-do-token')).rotaDoToken(pedido())

beforeEach(() => {
  login = { data: { user: { id: 'auth-1' } }, error: null }
  perguntadoAoAuth.length = 0
  getUserDosCookies.mockClear()
})

describe('D1 da 68ª: o token não sai para o login excluído', () => {
  it('com o login vivo, entrega o token (o controle), e pergunta pelo login do token', async () => {
    const r = await token()
    expect(r.status).toBe(200)
    expect((await r.json()).access_token).toBe('token-velho')
    expect(perguntadoAoAuth).toEqual(['auth-1'])
  })

  it('o login que não existe mais (a conta excluída) recebe 401, mesmo com o token ainda dentro do prazo', async () => {
    login = { data: { user: null }, error: new AuthApiError('User not found', 404, 'user_not_found') }
    const r = await token()
    expect(r.status).toBe(401)
    expect(JSON.stringify(await r.json())).not.toContain('token-velho')
  })

  it('o login que não existe, só com o status 404, também recebe 401', async () => {
    login = { data: { user: null }, error: { status: 404, message: 'User not found' } }
    expect((await token()).status).toBe(401)
  })

  // O E2E da 68ª contra o build: a senha trocada pelo admin apaga as sessões
  // do login no Auth, e o `getUser` do cliente dos cookies apagava os cookies.
  it('não pergunta pelo cliente dos cookies (o getUser dele apaga a sessão quando o Auth não a acha)', async () => {
    const r = await token()
    expect(r.status).toBe(200)
    expect(getUserDosCookies).not.toHaveBeenCalled()
  })

  it('o Auth fora do ar como o auth-js o devolve (AuthRetryableFetchError) é 503', async () => {
    login = { data: { user: null }, error: new AuthRetryableFetchError('fetch failed', 0) }
    expect((await token()).status).toBe(503)
  })

  it('outro erro do Auth (500) é 503, não "sem sessão"', async () => {
    login = { data: { user: null }, error: new AuthApiError('Internal error', 500, 'unexpected_failure') }
    expect((await token()).status).toBe(503)
  })

  it('o Auth fora do ar não vira "sem sessão": 503, sem o token', async () => {
    login = { data: { user: null }, error: { status: 0, message: 'fetch failed' } }
    const r = await token()
    expect(r.status).toBe(503)
    expect(JSON.stringify(await r.json())).not.toContain('token-velho')
  })
})

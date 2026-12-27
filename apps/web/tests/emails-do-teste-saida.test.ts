import { beforeEach, describe, expect, it, vi } from 'vitest'

const gravados: unknown[] = []
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: (t: string) => ({ upsert: async (l: unknown) => { gravados.push([t, l]); return { error: null } } }) }),
}))
vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'chave')
const { tokenDeSaida, lerTokenDeSaida } = await import('@/lib/emails-do-teste/saida')
const { GET, POST } = await import('@/app/api/emails/sair/route')
const { destinoPedido } = await import('@/lib/destino-pedido')
const t = tokenDeSaida('auth-1')
const url = (token: string) => `https://app.exemplo.test/api/emails/sair?t=${token}`
const pedir = (token: string, corpo: string) => POST(new Request(url(token), {
  method: 'POST', body: corpo, headers: { host: 'app.exemplo.test', 'content-type': 'application/x-www-form-urlencoded' } }) as never)

beforeEach(() => { gravados.length = 0 })

describe('sair da lista', () => {
  it('o código diz quem é; mexido, não vale', () => {
    expect(lerTokenDeSaida(t)).toBe('auth-1')
    const [corpo, assinatura] = t.split('.')
    for (const ruim of ['', 'x', `${corpo}.`, `${corpo}.${assinatura}x`, `${Buffer.from('auth-2').toString('base64url')}.${assinatura}`]) {
      expect(lerTokenDeSaida(ruim), ruim).toBeNull()
    }
  })
  it('abrir o link não tira ninguém: leva à página', () => {
    const r = GET(new Request(url(t), { headers: { host: 'app.exemplo.test' } }) as never)
    expect(r.headers.get('location')).toBe(`https://app.exemplo.test/emails/sair?t=${t}`)
    expect(gravados).toEqual([])
  })
  it('o cancelar do programa de e-mail responde 200, também na segunda vez', async () => {
    for (let i = 0; i < 2; i++) expect((await pedir(t, 'List-Unsubscribe=One-Click')).status).toBe(200)
    expect(gravados[0]).toEqual(['platform_emails_saidas', { auth_id: 'auth-1' }])
  })
  it('o botão da página volta a ela', async () => {
    const r = await pedir(t, '')
    expect(r.status).toBe(303)
    expect(r.headers.get('location')).toBe(`https://app.exemplo.test/emails/sair?t=${t}`)
    expect(gravados).toHaveLength(1)
  })
  it('código mexido: 400, sem gravar', async () => {
    expect((await pedir('abc.def', 'List-Unsubscribe=One-Click')).status).toBe(400)
    expect(gravados).toEqual([])
  })
})

describe('o login leva à página do botão', () => {
  it('só para quem cai no portal da rede, e só a uma tela dele', () => {
    expect(destinoPedido('/admin/agenda', '/admin/dashboard')).toBe('/admin/agenda')
    expect(destinoPedido('/admin/settings?tab=assinatura', '/admin/dashboard')).toBe('/admin/settings?tab=assinatura')
    expect(destinoPedido('/setup', '/admin/dashboard')).toBe('/setup')
    for (const ruim of [null, '', '/login?para=/login', '/administrar', '//evil.com/admin', '/\\evil.com', 'https://evil.com/admin', '/admin/../login', '/api/x']) {
      expect(destinoPedido(ruim, '/admin/dashboard'), String(ruim)).toBe('/admin/dashboard')
    }
    // `?para=a&para=b` chega como lista.
    expect(destinoPedido(['/admin/agenda', '/setup'], '/admin/dashboard')).toBe('/admin/dashboard')
    expect(destinoPedido('/admin/agenda', '/centro/dashboard')).toBe('/centro/dashboard')
    expect(destinoPedido('/admin/agenda', '/centro/cliente')).toBe('/centro/cliente')
    expect(destinoPedido('/admin/agenda', '/update-password?primeiro=1')).toBe('/update-password?primeiro=1')
  })
})

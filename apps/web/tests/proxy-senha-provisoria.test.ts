import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * A senha dada por outra pessoa se troca antes de qualquer tela (CLAUDE.md §5:
 * "o proxy leva a `/update-password?primeiro=1` até a troca").
 *
 * D5 da 58ª simulação: a cliente de duas redes com a senha provisória abria o
 * seletor (`/auth/clinicas`), porque o proxy deixava passar todo `/auth/…`;
 * ao escolher a rede, a action redirecionava ao portal, o proxy desviava esse
 * pedido interno para a troca, e a tela chegava sem o `?primeiro=1` ("Nova
 * senha", e não "Troque a senha inicial"). As telas de `/auth/` também
 * esperam a troca; passam só a entrada, a volta do e-mail e o suporte.
 */

let claims: Record<string, unknown> | null = null

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getClaims: async () => ({ data: claims ? { claims } : null, error: null }),
      signOut: async () => ({ error: null }),
    },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

const { updateSession } = await import('@/lib/supabase/middleware')

const pedir = (caminho: string) => new NextRequest(new URL(caminho, 'http://localhost:3000'))
const destino = (r: Response) => {
  const l = r.headers.get('location')
  return l ? `${new URL(l).pathname}${new URL(l).search}` : null
}

describe('proxy: a senha provisória', () => {
  beforeEach(() => { claims = { sub: 'c1', app_metadata: { role: 'CLIENT', client_id: 'f1', senha_provisoria: true } } })

  it('o seletor de rede espera a troca', async () => {
    expect(destino(await updateSession(pedir('/auth/clinicas')))).toBe('/update-password?primeiro=1')
  })

  it('a tela da unidade desativada também', async () => {
    expect(destino(await updateSession(pedir('/auth/unidade-desativada')))).toBe('/update-password?primeiro=1')
  })

  it('o portal, como antes', async () => {
    expect(destino(await updateSession(pedir('/amazonia/cliente/home')))).toBe('/update-password?primeiro=1')
  })

  it('a entrada, a troca, a volta do e-mail, o suporte e as /api/* passam', async () => {
    for (const caminho of ['/login', '/update-password?primeiro=1', '/auth/confirm?next=/update-password',
      '/auth/suporte-entrada', '/auth/suporte-fim', '/api/auth/token']) {
      expect(destino(await updateSession(pedir(caminho))), caminho).toBeNull()
    }
  })

  it('sem a marca, o seletor abre', async () => {
    claims = { sub: 'c1', app_metadata: { role: 'CLIENT', client_id: 'f1' } }
    expect(destino(await updateSession(pedir('/auth/clinicas')))).toBeNull()
  })
})

import { describe, it, expect, vi } from 'vitest'

/**
 * A1 da 47ª (princípio 7: a mensagem de recusa curta e certa): ao dar acesso à
 * Iolanda com o e-mail que já é o login da Hermínia (outra ficha DESTA rede,
 * outro CPF), a recusa dizia "Esta pessoa já tem acesso ao app por outra ficha
 * desta rede." — e levava a pensar em ficha duplicada. A recusa continua (um
 * login, no máximo uma ficha por rede — CLAUDE.md §5); a frase diz o que
 * acontece: o e-mail é o login de outra ficha, use outro. Quando a outra ficha
 * tem o MESMO documento, é a mesma pessoa: aí sim, ela já tem acesso por lá.
 * O nome é da ficha da mesma rede, que quem dá o acesso já vê (decisão do
 * Claude, 29/11).
 */

vi.mock('next/cache', () => ({ revalidateTag: () => {} }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'app.bellarisos.com' }) }))
vi.mock('@/lib/cached-queries', () => ({ tagDasFichasDoLogin: (id: string) => `fichas:${id}` }))

type Ficha = { name: string; document: string | null; documento_tipo: string | null; documento_numero: string | null }

function admin(outra: Ficha | null) {
  const criados: unknown[] = []
  return {
    criados,
    rpc: () => Promise.resolve({ data: [{ auth_id: 'auth-hermínia', motivo: 'ja_nesta_rede' }], error: null }),
    from: () => {
      const b: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'is', 'limit', 'order']) b[op] = () => b
      b.maybeSingle = () => Promise.resolve({ data: outra, error: null })
      return b
    },
    auth: { admin: { createUser: async (p: unknown) => { criados.push(p); return { data: { user: { id: 'x' } }, error: null } } } },
  }
}

const CPF_DA_IOLANDA = { tipo: 'CPF' as const, numero: '529.982.247-25' }

describe('o e-mail que já é o login de outra ficha desta rede', () => {
  it('outro documento: diz de quem é o login e pede outro e-mail', async () => {
    const { criarLoginDoCliente } = await import('@/lib/clients/acesso')
    const a = admin({ name: 'Hermínia Sarti', document: '16899535009', documento_tipo: null, documento_numero: null })
    const r = await criarLoginDoCliente(a as never, 't1', 'sarti@x.com', CPF_DA_IOLANDA)
    expect(r).toEqual({ error: 'Este e-mail já é o login de Hermínia Sarti. Use outro e-mail.' })
    expect(a.criados).toHaveLength(0)
  })

  it('o mesmo CPF: é a mesma pessoa, que já tem acesso pela outra ficha', async () => {
    const { criarLoginDoCliente } = await import('@/lib/clients/acesso')
    const a = admin({ name: 'Iolanda Sarti', document: '52998224725', documento_tipo: null, documento_numero: null })
    const r = await criarLoginDoCliente(a as never, 't1', 'sarti@x.com', CPF_DA_IOLANDA)
    expect(r).toEqual({ error: 'Esta pessoa já tem acesso ao app pela ficha de Iolanda Sarti (o mesmo CPF).' })
  })

  it('o mesmo passaporte: também é a mesma pessoa', async () => {
    const { criarLoginDoCliente } = await import('@/lib/clients/acesso')
    const a = admin({ name: 'Sophie Martin', document: null, documento_tipo: 'PASSAPORTE', documento_numero: '19fr54321' })
    const r = await criarLoginDoCliente(a as never, 't1', 'sophie@x.com', { tipo: 'PASSAPORTE', numero: '19FR 54321' })
    expect(r).toEqual({ error: 'Esta pessoa já tem acesso ao app pela ficha de Sophie Martin (o mesmo documento).' })
  })

  it('sem achar a outra ficha, não inventa nome', async () => {
    const { criarLoginDoCliente } = await import('@/lib/clients/acesso')
    const r = await criarLoginDoCliente(admin(null) as never, 't1', 'sarti@x.com', CPF_DA_IOLANDA)
    expect(r).toEqual({ error: 'Este e-mail já é o login de outra ficha desta rede. Use outro e-mail.' })
  })
})

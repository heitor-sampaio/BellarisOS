import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * SI-09, da conferência das regras sem teste (17/12): e-mail que não saiu
 * nunca aparece como "enviado": a tela avisa e o cadastro fica. O "Reenviar
 * convite" é só para pessoa ativa.
 *
 * A action roda de verdade (`criarAtendente`, `reenviarConvite`); o que fala
 * com fora (o cliente admin do Supabase, a sessão da plataforma, a auditoria,
 * o cache do Next) é falso.
 */

type Reset = (...a: unknown[]) => Promise<{ error: { message: string } | null }>

interface Estado {
  inseridos: { tabela: string; linha: Record<string, unknown> }[]
  apagados: string[]
  reset: ReturnType<typeof vi.fn<Reset>>
  pessoa: Record<string, unknown> | null
  auditoria: { acao: string; dados: unknown }[]
}
const estado: Estado = { inseridos: [], apagados: [], reset: vi.fn<Reset>(), pessoa: null, auditoria: [] }

/** O construtor de consulta falso: toda leitura devolve lista vazia (ou a pessoa), todo insert dá certo. */
function consulta(tabela: string) {
  const resposta = () => ({ data: tabela === 'platform_staff' && estado.pessoa ? estado.pessoa : [], error: null })
  const q: Record<string, unknown> = {
    select: () => q, eq: () => q, limit: () => q,
    maybeSingle: () => Promise.resolve({ data: estado.pessoa, error: null }),
    insert: (linha: Record<string, unknown>) => { estado.inseridos.push({ tabela, linha }); return Promise.resolve({ data: null, error: null }) },
    then: (ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, falha),
  }
  return q
}

vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => consulta(t),
    auth: {
      resetPasswordForEmail: (...a: unknown[]) => estado.reset(...a),
      admin: {
        createUser: async () => ({ data: { user: { id: '00000000-0000-4000-8000-0000000000a1' } }, error: null }),
        deleteUser: async (id: string) => { estado.apagados.push(id); return { error: null } },
      },
    },
  }),
}))
vi.mock('@estetica-os/nucleo/lib/plataforma/contexto', () => ({
  getPlatformContext: async () => ({ staffId: '00000000-0000-4000-8000-0000000000ff', papel: 'ADMIN' }),
}))
vi.mock('@estetica-os/nucleo/lib/plataforma/auditoria', () => ({
  registrarNaPlataforma: async (_ctx: unknown, acao: string, extra: { dados?: unknown }) => { estado.auditoria.push({ acao, dados: extra?.dados }) },
}))
vi.mock('@estetica-os/nucleo/lib/suporte/sessao', () => ({ sessoesEmCurso: async () => [], tagDaSessao: (s: string) => s }))
vi.mock('@estetica-os/nucleo/lib/plataforma/expirar-no-app-da-rede', () => ({ expirarEm: async () => {}, expirarNoAppDaRede: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))

beforeEach(() => {
  vi.stubEnv('SISTEMA_URL', 'https://admin.bellarisos.com')
  vi.stubEnv('SUPORTE_URL', 'https://suporte.bellarisos.com')
  estado.inseridos = []; estado.apagados = []; estado.auditoria = []; estado.pessoa = null
  estado.reset = vi.fn<Reset>().mockResolvedValue({ error: { message: 'Error sending recovery email' } })
})

describe('SI-09: o convite que não saiu', () => {
  it('SI-09: cadastrar com o e-mail falhando avisa (nunca "enviado") e a pessoa fica na equipe', async () => {
    const { criarAtendente } = await import('@/actions/plataforma')
    const r = await criarAtendente({ nome: 'Bia Lima', email: 'bia@exemplo.com', papel: 'SUPORTE' })
    expect(estado.reset).toHaveBeenCalledTimes(1)
    expect(r.ok).toBe(true)
    const aviso = r.ok ? r.aviso ?? '' : ''
    expect(aviso).toContain('o e-mail para definir a senha não saiu (Error sending recovery email)')
    expect(aviso).toContain('Reenviar convite')
    expect(aviso.toLowerCase()).not.toContain('enviado')
    // O cadastro fica: a linha entrou e o login não foi apagado.
    expect(estado.inseridos).toEqual([{ tabela: 'platform_staff', linha: expect.objectContaining({ email: 'bia@exemplo.com', papel: 'SUPORTE', name: 'Bia Lima' }) }])
    expect(estado.apagados).toEqual([])
    expect(estado.auditoria).toContainEqual({ acao: 'equipe.criada', dados: expect.objectContaining({ convite_enviado: false }) })
  })

  it('SI-09: com o e-mail saindo, não há aviso', async () => {
    estado.reset = vi.fn<Reset>().mockResolvedValue({ error: null })
    const { criarAtendente } = await import('@/actions/plataforma')
    const r = await criarAtendente({ nome: 'Caio Reis', email: 'caio@exemplo.com', papel: 'ADMIN' })
    expect(r).toEqual({ ok: true })
  })

  it('SI-09: o "Reenviar convite" de pessoa inativa é recusado e não manda e-mail', async () => {
    estado.reset = vi.fn<Reset>().mockResolvedValue({ error: null })
    estado.pessoa = { id: '00000000-0000-4000-8000-0000000000b2', auth_id: 'x', email: 'inativa@exemplo.com', papel: 'SUPORTE', is_active: false }
    const { reenviarConvite } = await import('@/actions/plataforma')
    const r = await reenviarConvite('00000000-0000-4000-8000-0000000000b2')
    expect(r).toEqual({ ok: false, error: 'Esta pessoa está desativada: reative antes de reenviar.' })
    expect(estado.reset).not.toHaveBeenCalled()
    expect(estado.auditoria).toEqual([])
  })

  it('SI-09: o "Reenviar convite" que não saiu diz que não saiu', async () => {
    estado.pessoa = { id: '00000000-0000-4000-8000-0000000000b3', auth_id: 'y', email: 'ativa@exemplo.com', papel: 'SUPORTE', is_active: true }
    const { reenviarConvite } = await import('@/actions/plataforma')
    const r = await reenviarConvite('00000000-0000-4000-8000-0000000000b3')
    expect(r).toEqual({ ok: false, error: 'O e-mail não saiu: Error sending recovery email' })
  })
})

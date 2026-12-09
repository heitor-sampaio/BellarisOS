import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * `pedirAoSistema`: 200 com { error } é decisão para a tela (recusa do banco,
 * erro do Asaas); qualquer outro status é "o BellarisOS não respondeu". Com o
 * segredo dessincronizado o sistema devolve 401 { error: 'Sem acesso.' }, e a
 * Admin da rede não pode ler isso como falta de permissão dela.
 */
vi.mock('server-only', () => ({}))
vi.mock('@estetica-os/nucleo/lib/plataforma/destino', () => ({ urlDoHost: () => 'http://sistema.teste' }))

const SEM_RESPOSTA = 'O BellarisOS não respondeu. Tente de novo em instantes.'
const ATOR = { id: 'u1', nome: 'Admin' }
const PEDIDO = { acao: 'desfazer' } as const

function responde(status: number, corpo: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })))
}

beforeEach(() => { process.env.INTERNO_SECRET = 'segredo'; vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('pedirAoSistema', () => {
  it('200 com { error }: o texto do sistema vai à tela', async () => {
    responde(200, { error: 'Pague a fatura em aberto antes de mudar a assinatura.' })
    const { pedirAoSistema } = await import('@/lib/assinatura/pedir-ao-sistema')
    expect(await pedirAoSistema('t1', PEDIDO, ATOR)).toEqual({ error: 'Pague a fatura em aberto antes de mudar a assinatura.' })
  })

  it('200 com ok: devolve ok, a fatura e o aviso', async () => {
    responde(200, { ok: true, faturaUrl: 'https://x/i', aviso: 'a' })
    const { pedirAoSistema } = await import('@/lib/assinatura/pedir-ao-sistema')
    expect(await pedirAoSistema('t1', PEDIDO, ATOR)).toEqual({ ok: true, faturaUrl: 'https://x/i', aviso: 'a' })
  })

  it.each([[401, 'Sem acesso.'], [400, 'Pedido inválido.'], [502, 'O BellarisOS não conseguiu atender o pedido. Tente de novo em instantes.']])(
    'status %i com { error }: "o BellarisOS não respondeu", nunca o texto do sistema', async (status, error) => {
      responde(status, { error })
      const { pedirAoSistema } = await import('@/lib/assinatura/pedir-ao-sistema')
      expect(await pedirAoSistema('t1', PEDIDO, ATOR)).toEqual({ error: SEM_RESPOSTA })
    })
})

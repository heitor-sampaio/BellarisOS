import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { depoisDaFalha, enviarPendentes, urlPermitida, ESPERAS_EM_MINUTOS, MAX_TENTATIVAS } from '@/lib/webhooks/enviar'

/** Um cliente de serviço de mentira: a fila devolve `lote` uma vez, e cada gravação devolve `linhasDaGravacao`. */
const falso = vi.hoisted(() => ({
  lote: [] as { id: string; url: string; carga: unknown; tentativas: number; enviando_em: string }[],
  linhasDaGravacao: [{ id: 'x' }] as { id: string }[],
  rpcs: [] as { nome: string; args: Record<string, unknown> }[],
  gravacoes: [] as Record<string, unknown>[],
}))
vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: (nome: string, args: Record<string, unknown>) => {
      falso.rpcs.push({ nome, args })
      const data = falso.lote
      falso.lote = []
      return Promise.resolve({ data, error: null })
    },
    from: () => ({
      update: (valores: Record<string, unknown>) => {
        falso.gravacoes.push(valores)
        const q = { eq: () => q, select: () => Promise.resolve({ data: falso.linhasDaGravacao, error: null }) }
        return q
      },
    }),
  }),
}))

/**
 * O envio dos webhooks do sistema (desenho de 2026-12-09): a espera entre as
 * tentativas e quais endereços o sistema aceita chamar.
 */
const t = new Date('2030-01-10T12:00:00.000Z')
const emMin = (min: number) => new Date(t.getTime() + min * 60_000).toISOString()

describe('depoisDaFalha', () => {
  it('as esperas e o teto são os do desenho', () => {
    expect([...ESPERAS_EM_MINUTOS]).toEqual([5, 30, 120, 360, 1440])
    expect(MAX_TENTATIVAS).toBe(6)
  })
  it('a primeira falha espera 5 minutos', () => {
    expect(depoisDaFalha(0, t)).toEqual({ tentativas: 1, situacao: 'pendente', proximaEm: emMin(5) })
  })
  it('a segunda espera 30 minutos', () => {
    expect(depoisDaFalha(1, t)).toEqual({ tentativas: 2, situacao: 'pendente', proximaEm: emMin(30) })
  })
  it('a quinta espera 1440 minutos', () => {
    expect(depoisDaFalha(4, t)).toEqual({ tentativas: 5, situacao: 'pendente', proximaEm: emMin(1440) })
  })
  it('a sexta falha desiste', () => {
    expect(depoisDaFalha(5, t)).toMatchObject({ tentativas: 6, situacao: 'falhou' })
  })
})

describe('urlPermitida', () => {
  const antes = process.env.WEBHOOKS_HTTP_LOCAL_TESTE
  afterEach(() => {
    if (antes === undefined) delete process.env.WEBHOOKS_HTTP_LOCAL_TESTE
    else process.env.WEBHOOKS_HTTP_LOCAL_TESTE = antes
  })

  it('https com host passa', () => {
    expect(urlPermitida('https://marketing-api.esaas.io/api/v1/leads/webhook/932.x')).toBe(true)
  })
  it('http, espaço e vazio não passam', () => {
    expect(urlPermitida('http://exemplo.com')).toBe(false)
    expect(urlPermitida(' https://a.b')).toBe(false)
    expect(urlPermitida('')).toBe(false)
  })
  it('localhost, .internal e .local não passam', () => {
    expect(urlPermitida('https://localhost/x')).toBe(false)
    expect(urlPermitida('https://LOCALHOST:8443/x')).toBe(false)
    expect(urlPermitida('https://metadata.google.internal/x')).toBe(false)
    expect(urlPermitida('https://impressora.local/x')).toBe(false)
  })
  it('IP de loopback não passa', () => {
    expect(urlPermitida('https://127.0.0.1/x')).toBe(false)
    expect(urlPermitida('https://127.1.2.3/x')).toBe(false)
    expect(urlPermitida('https://[::1]/x')).toBe(false)
  })
  it('IP privado não passa', () => {
    expect(urlPermitida('https://10.0.0.5/x')).toBe(false)
    expect(urlPermitida('https://172.16.0.1/x')).toBe(false)
    expect(urlPermitida('https://172.31.255.255/x')).toBe(false)
    expect(urlPermitida('https://192.168.1.10/x')).toBe(false)
    expect(urlPermitida('https://[fc00::1]/x')).toBe(false)
    expect(urlPermitida('https://[fd12:3456::1]/x')).toBe(false)
  })
  it('IP link-local e 0.0.0.0 não passam', () => {
    expect(urlPermitida('https://169.254.169.254/latest')).toBe(false)
    expect(urlPermitida('https://[fe80::1]/x')).toBe(false)
    expect(urlPermitida('https://0.0.0.0/x')).toBe(false)
  })
  it('IP público e host vizinho dos bloqueados passam', () => {
    expect(urlPermitida('https://8.8.8.8/x')).toBe(true)
    expect(urlPermitida('https://172.32.0.1/x')).toBe(true)
    expect(urlPermitida('https://[2001:db8::1]/x')).toBe(true)
    expect(urlPermitida('https://localhost.com.br/x')).toBe(true)
  })
  it('http em 127.0.0.1 só com a variável do build do E2E', () => {
    delete process.env.WEBHOOKS_HTTP_LOCAL_TESTE
    expect(urlPermitida('http://127.0.0.1:4000/x')).toBe(false)
    process.env.WEBHOOKS_HTTP_LOCAL_TESTE = '1'
    expect(urlPermitida('http://127.0.0.1:4000/x')).toBe(true)
    expect(urlPermitida('http://exemplo.com')).toBe(false)
  })
})

describe('enviarPendentes', () => {
  const antes = process.env.WEBHOOKS_HTTP_LOCAL_TESTE
  beforeEach(() => {
    falso.lote = []; falso.linhasDaGravacao = [{ id: 'x' }]; falso.rpcs = []; falso.gravacoes = []
    delete process.env.WEBHOOKS_HTTP_LOCAL_TESTE
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (antes === undefined) delete process.env.WEBHOOKS_HTTP_LOCAL_TESTE
    else process.env.WEBHOOKS_HTTP_LOCAL_TESTE = antes
  })
  const linha = (url: string, tentativas = 0) => ({ id: 'e1', url, carga: { a: 1 }, tentativas, enviando_em: '2030-01-10T12:00:00.000Z' })

  it('pede o http local só com a variável do build do E2E', async () => {
    await enviarPendentes()
    expect(falso.rpcs[0]).toEqual({ nome: 'webhooks_reivindicar', args: { p_limite: 20, p_http_local: false } })
    process.env.WEBHOOKS_HTTP_LOCAL_TESTE = '1'
    await enviarPendentes()
    expect(falso.rpcs[1]!.args).toEqual({ p_limite: 20, p_http_local: true })
  })

  it('gravação que volta sem linha: avisa e não conta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    falso.lote = [linha('https://exemplo.com.br/hook')]
    falso.linhasDaGravacao = []
    expect(await enviarPendentes()).toEqual({ enviados: 0, falhas: 0 })
    expect(aviso).toHaveBeenCalledWith('[webhooks] reivindicação perdida', 'e1')
  })

  it('endereço não permitido vai direto a falhou, sem POST', async () => {
    const buscar = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', buscar)
    falso.lote = [linha('https://localhost/hook', 2)]
    expect(await enviarPendentes()).toEqual({ enviados: 0, falhas: 1 })
    expect(buscar).not.toHaveBeenCalled()
    expect(falso.gravacoes[0]).toMatchObject({ situacao: 'falhou', tentativas: 3, ultimo_erro: 'Endereço não permitido.', enviando_em: null })
  })
})

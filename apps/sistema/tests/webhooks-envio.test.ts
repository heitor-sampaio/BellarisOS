import { describe, it, expect, afterEach } from 'vitest'
import { depoisDaFalha, urlPermitida, ESPERAS_EM_MINUTOS, MAX_TENTATIVAS } from '@/lib/webhooks/enviar'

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
  it('http em 127.0.0.1 só com a variável do build do E2E', () => {
    delete process.env.WEBHOOKS_HTTP_LOCAL_TESTE
    expect(urlPermitida('http://127.0.0.1:4000/x')).toBe(false)
    process.env.WEBHOOKS_HTTP_LOCAL_TESTE = '1'
    expect(urlPermitida('http://127.0.0.1:4000/x')).toBe(true)
    expect(urlPermitida('http://exemplo.com')).toBe(false)
  })
})

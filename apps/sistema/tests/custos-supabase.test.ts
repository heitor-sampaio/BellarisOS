import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { estimativaDoCiclo, medidoresDoCiclo, parteDaFatura, valorDaTarifa, type Assinatura, type Tarifa } from '@/lib/custos/supabase'
import { lerCustosDoSupabase } from '@/lib/custos/ler-supabase'

/**
 * O Supabase na aba Custos. A organização tem dois projetos ativos, e a fatura
 * traz só o total: a parte do BellarisOS é o total menos o servidor dos outros.
 * O contrato é o do esquema público (api.supabase.com/api/v2-json, 26/12/2026).
 */
const AGORA = new Date('2026-12-26T12:00:00Z')
const tarifa = (x: Partial<Tarifa> = {}): Tarifa => ({
  meter: 'compute_hours', variant: 'micro', display_name: 'Compute', unit: { name: 'hour', base_units: 1 },
  price: { model: 'unit', unit_price: '0.01344' }, included: null, discounts: [], overage_behaviour: 'billed', effective_to: null, ...x,
})
const trafego = tarifa({ meter: 'egress', variant: null, unit: { name: 'GB', base_units: 1e9 }, price: { model: 'unit', unit_price: '0.09' },
  included: { quantity: 250e9, scope: 'organization' } })
const assinatura = (x: Partial<Assinatura> = {}): Assinatura => ({
  billing_cycle: { start: '2026-12-08T00:00:00Z', end: '2027-01-08T00:00:00Z' },
  rates: [tarifa(), tarifa({ variant: 'small', price: { model: 'unit', unit_price: '0.0206' } }), trafego],
  fees: [{ id: 'plan', type: 'plan', amount: '25', quantity: 1, interval: 'month', discounts: [], effective_to: null }],
  discounts: [{ type: 'amount', amount: '10', interval: 'billing_cycle', applies_to: { meters: [{ id: 'compute_hours' }] }, effective_to: null }],
  minimums: [], ...x,
})
const uso = (quantity: number, variants: Record<string, number> = {}) =>
  ({ quantity, variants: Object.entries(variants).map(([variant, q]) => ({ variant, quantity: q })) })

describe('uma tarifa', () => {
  it('cobra só o que passa da franquia', () => {
    expect(valorDaTarifa(trafego, 260e9)).toBeCloseTo(0.9, 6)
    expect(valorDaTarifa(trafego, 100e9)).toBe(0)
  })
  it('por pacote e por faixa', () => {
    expect(valorDaTarifa(tarifa({ price: { model: 'package', package_size: 1000, package_price: '2' } }), 2001)).toBe(6)
    expect(valorDaTarifa(tarifa({ price: { model: 'tiered', tiers: [{ up_to: 10, unit_price: '1' }, { up_to: null, unit_price: '0.5' }] } }), 14)).toBe(12)
  })
  it('a que não se cobra vale zero; a de preço desconhecido não tem valor', () => {
    expect(valorDaTarifa(tarifa({ overage_behaviour: 'fair_use' }), 100)).toBe(0)
    expect(valorDaTarifa(tarifa({ price: { model: 'novo' } as never }), 100)).toBeNull()
    expect(valorDaTarifa(tarifa({ price: { model: 'unit', unit_price: 'x' } }), 100)).toBeNull()
  })
})

describe('o ciclo aberto', () => {
  const usos = { compute_hours: uso(400, { small: 400 }), egress: uso(260e9) }
  it('mensalidade + servidor − crédito (até o servidor) + o que passou da franquia', () => {
    // 25 + (400 × 0,0206 = 8,24 − crédito, que não passa de 8,24) + 0,90
    expect(estimativaDoCiclo(assinatura(), usos, AGORA)).toEqual({ usd: expect.closeTo(25.9, 6) })
    expect(estimativaDoCiclo(assinatura(), { ...usos, compute_hours: uso(700, { small: 700 }) }, AGORA)).toEqual({ usd: expect.closeTo(25 + 4.42 + 0.9, 6) })
  })
  it('o crédito escrito na própria tarifa também abate', () => {
    const a = assinatura({ discounts: [], rates: [tarifa({ variant: 'small', price: { model: 'unit', unit_price: '0.0206' }, discounts: [{ type: 'amount', amount: '10', interval: 'billing_cycle' }] })] })
    expect(estimativaDoCiclo(a, { compute_hours: uso(700, { small: 700 }) }, AGORA)).toEqual({ usd: expect.closeTo(29.42, 6) })
  })
  it('falta uma medida, há um desconto de forma desconhecida ou um mínimo: o motivo, sem valor', () => {
    expect(estimativaDoCiclo(assinatura(), { egress: uso(0) }, AGORA)).toHaveProperty('motivo')
    expect(estimativaDoCiclo(assinatura({ discounts: [{ type: 'usage', quantity: 5, interval: 'billing_cycle', applies_to: { all: true }, effective_to: null }] }), usos, AGORA)).toHaveProperty('motivo')
    expect(estimativaDoCiclo(assinatura({ minimums: [{ amount: '1000' }] }), usos, AGORA)).toHaveProperty('motivo')
  })
  it('número que falta na resposta vira motivo, nunca NaN', () => {
    const semQuantidade = assinatura({ fees: [{ ...assinatura().fees[0]!, quantity: undefined as never }] })
    expect(estimativaDoCiclo(semQuantidade, usos, AGORA)).toHaveProperty('motivo')
    expect(estimativaDoCiclo(assinatura(), { ...usos, compute_hours: uso(400, { small: undefined as never }) }, AGORA)).toHaveProperty('motivo')
    expect(estimativaDoCiclo(assinatura({ rates: [tarifa({ price: null }), trafego] }), { ...usos, compute_hours: uso(1, { micro: 1 }) }, AGORA)).toHaveProperty('motivo')
  })
  it('a tarifa que já venceu fica fora', () => {
    const a = assinatura({ rates: [tarifa({ effective_to: '2026-01-01T00:00:00Z' }), trafego] })
    expect(medidoresDoCiclo(a, AGORA)).toEqual([{ medidor: 'egress', daConta: true }])
  })
  it('a franquia da organização mede a conta; o resto, só o projeto do BellarisOS', () => {
    expect(medidoresDoCiclo(assinatura(), AGORA)).toEqual([{ medidor: 'compute_hours', daConta: false }, { medidor: 'egress', daConta: true }])
  })
})

describe('a fatura fechada', () => {
  it('o total menos o servidor dos outros projetos', () => {
    // Os outros: 744 h de micro × 0,01344 = 9,99936
    expect(parteDaFatura(41.21, assinatura().rates, uso(1488, { micro: 1488 }), uso(744, { micro: 744 }))).toEqual({ usd: expect.closeTo(31.21064, 5) })
  })
  it('servidor sem o tamanho, ou com o tamanho pela metade: o motivo, nunca a fatura inteira', () => {
    expect(parteDaFatura(40, assinatura().rates, uso(1488), uso(744))).toHaveProperty('motivo')
    expect(parteDaFatura(40, assinatura().rates, uso(1488, { micro: 744 }), uso(744, { micro: 744 }))).toHaveProperty('motivo')
  })
  it('os outros projetos passam do total: o motivo, nunca zero', () => {
    expect(parteDaFatura(5, assinatura().rates, uso(1488, { micro: 1488 }), uso(744, { micro: 744 }))).toHaveProperty('motivo')
  })
  it('tamanho sem preço: o motivo, nunca a fatura inteira', () => {
    expect(parteDaFatura(41.21, assinatura().rates, uso(744, { xl: 744 }), uso(0))).toHaveProperty('motivo')
  })
})

/** Uma API do Supabase de mentira. */
let servidor: http.Server | null = null
let abertos = 0
let pico = 0
afterEach(() => { servidor?.close(); servidor = null; delete process.env.SUPABASE_BILLING_TOKEN; delete process.env.SUPABASE_ORG_SLUG; delete process.env.SUPABASE_API_BASE_TESTE })
async function subir(responder: (u: URL) => { status?: number; corpo: unknown }) {
  const pedidos: { url: URL; auth: string | undefined }[] = []
  abertos = 0; pico = 0
  servidor = http.createServer(async (req, res) => {
    pico = Math.max(pico, ++abertos)
    await new Promise(ok => setTimeout(ok, 5))
    abertos--
    const url = new URL(req.url!, 'http://x'); pedidos.push({ url, auth: req.headers.authorization })
    const r = responder(url)
    res.writeHead(r.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(r.corpo))
  })
  await new Promise<void>(ok => servidor!.listen(0, '127.0.0.1', ok))
  process.env.SUPABASE_API_BASE_TESTE = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  process.env.SUPABASE_BILLING_TOKEN = 'sbp_falsa'; process.env.SUPABASE_ORG_SLUG = 'org-teste'
  return pedidos
}
const medida = (u: URL) => {
  const nosso = u.searchParams.has('project_refs')
  if (u.pathname.endsWith('/egress')) return uso(260e9)
  return nosso ? uso(744, { micro: 744 }) : uso(1488, { micro: 1488 })
}
const fatura = (invoice_date: string, total: string, status = 'paid') => ({ type: 'invoice', id: invoice_date + total, attributes: { invoice_date, total, status } })
function api(faturas: unknown[]) {
  return (u: URL) => {
    if (u.pathname.endsWith('/billing/subscription')) return { corpo: { data: { attributes: assinatura() } } }
    if (u.pathname.endsWith('/billing/invoices')) return { corpo: { data: faturas, links: { prev: null, next: null } } }
    return { corpo: { data: { attributes: { summary: medida(u) } } } }
  }
}

describe('a leitura', () => {
  it('sem a chave não pergunta nada', async () => {
    expect(await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)).toBeNull()
  })
  it('a fatura no mês dela, a anulada fora, e o ciclo aberto no mês em que fecha', async () => {
    const pedidos = await subir(api([fatura('2026-12-08T00:00:00Z', '41.21'), fatura('2026-11-08T00:00:00Z', '99.00', 'void')]))
    const r = await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)
    expect(r).toMatchObject({ porMes: { '2026-12-01': { usd: expect.closeTo(31.21064, 4), origem: 'fatura' }, '2027-01-01': { origem: 'ate-agora', fecha: '2027-01-08T00:00:00Z' } } })
    expect(Object.keys((r as { porMes: object }).porMes)).not.toContain('2026-11-01')
    expect(pedidos.every(p => p.auth === 'Bearer sbp_falsa')).toBe(true)
    const janela = pedidos.find(p => p.url.pathname.endsWith('/compute_hours') && p.url.searchParams.get('end_at')?.startsWith('2026-12-08'))
    expect(janela?.url.searchParams.get('start_at')).toMatch(/^2026-11-08/)
  })
  it('duas faturas no mesmo mês: soma os totais e tira os outros projetos uma vez só', async () => {
    await subir(api([fatura('2026-12-08T00:00:00Z', '41.21'), fatura('2026-12-10T00:00:00Z', '5.00')]))
    const r = await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA) as { porMes: Record<string, { usd: number }> }
    expect(r.porMes['2026-12-01']!.usd).toBeCloseTo(36.21064, 4)
  })
  it('a fatura avulsa soma no mês dela e não esconde o ciclo aberto', async () => {
    const agora = new Date('2027-01-04T12:00:00Z')
    const so = async (f: unknown[]) => {
      await subir(api(f))
      const r = await lerCustosDoSupabase('2026-02-01', 'nossoref', agora) as { porMes: Record<string, { usd: number; origem: string }> }
      servidor?.close()
      return r.porMes['2027-01-01']!
    }
    const sem = await so([])
    const com = await so([fatura('2027-01-03T00:00:00Z', '5.00')])
    expect(com.origem).toBe('ate-agora')
    expect(com.usd).toBeCloseTo(sem.usd + 5, 6)
  })
  it('no máximo quatro pedidos ao mesmo tempo', async () => {
    await subir(api(Array.from({ length: 12 }, (_, i) => fatura(new Date(Date.UTC(2026, i, 8)).toISOString(), '41.21'))))
    await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)
    expect(pico).toBeLessThanOrEqual(4)
  })
  it('o consumo antigo que a API não guarda deixa só aquele mês sem valor', async () => {
    const boa = api([fatura('2026-12-08T00:00:00Z', '41.21'), fatura('2026-03-08T00:00:00Z', '35.00')])
    await subir(u => u.searchParams.get('end_at')?.startsWith('2026-03') ? { status: 400, corpo: {} } : boa(u))
    const r = await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA) as { porMes: Record<string, unknown> }
    expect(r.porMes['2026-03-01']).toHaveProperty('motivo')
    expect(r.porMes['2026-12-01']).toHaveProperty('usd')
  })
  it('chave recusada, API fora do ar e resposta sem os campos viram erro, sem a chave no texto', async () => {
    for (const r of [{ status: 401, corpo: {} }, { status: 500, corpo: {} }, { corpo: { data: {} } }]) {
      await subir(() => r)
      const lido = await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)
      expect(lido).toHaveProperty('erro')
      expect(JSON.stringify(lido)).not.toContain('sbp_falsa')
      servidor?.close()
    }
  })
  it('o espaço colado junto com a chave ou com a organização não vai ao Supabase', async () => {
    const pedidos = await subir(api([fatura('2026-12-08T00:00:00Z', '41.21')]))
    process.env.SUPABASE_BILLING_TOKEN = ' sbp_falsa\n'; process.env.SUPABASE_ORG_SLUG = ' org-teste \n'
    expect(await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)).toHaveProperty('porMes')
    expect(pedidos.every(p => p.url.pathname.startsWith('/v2/organizations/org-teste/') && p.auth === 'Bearer sbp_falsa')).toBe(true)
  })
  it('a chave inválida e a chave sem acesso dizem coisas diferentes, e o log guarda qual consulta e o motivo, sem a chave', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await subir(() => ({ status: 401, corpo: { message: 'Unauthorized' } }))
      expect(await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)).toEqual({ erro: 'O Supabase não reconheceu a chave de cobrança.' })
      servidor?.close()
      log.mockClear()
      await subir(u => u.pathname.endsWith('/billing/invoices')
        ? { status: 403, corpo: { message: 'sem acesso sbp_falsa', missing_permissions: ['billing_read'] } } : api([])(u))
      expect(await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)).toEqual({ erro: 'A chave do Supabase não tem acesso à cobrança desta organização.' })
      const texto = log.mock.calls.flat().join(' ')
      expect(texto).toContain('403')
      expect(texto).toContain('/billing/invoices')
      expect(texto).toContain('billing_read')
      expect(texto).not.toContain('sbp_falsa')
    } finally { log.mockRestore() }
  })
  it('o motivo da recusa vem dentro de `error` (o formato da v2) e também vai ao log, sem a chave', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await subir(() => ({ status: 403, corpo: { error: { id: 'req_1', code: 'forbidden', message: 'fora do alcance de sbp_falsa' } } }))
      await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)
      const texto = log.mock.calls.flat().join(' ')
      expect(texto).toContain('fora do alcance')
      expect(texto).not.toContain('sbp_falsa')
    } finally { log.mockRestore() }
  })
  it('a consulta que o Supabase ainda não abriu diz isso, sem culpar a chave', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await subir(() => ({ status: 403, corpo: { error: { code: 'forbidden', description: 'This endpoint is not available yet.', message: 'Forbidden' } } }))
      expect(await lerCustosDoSupabase('2026-01-01', 'nossoref', AGORA)).toEqual({ erro: 'O Supabase ainda não liberou a leitura da cobrança.' })
    } finally { log.mockRestore() }
  })
})

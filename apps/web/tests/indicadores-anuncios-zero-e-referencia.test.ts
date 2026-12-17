import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Campaign } from '@/lib/ads/types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }))

/**
 * AN-01 e AN-02, da conferência das regras sem teste (17/12). Os anúncios
 * estão fora do ar na tela; os testes valem para quando voltarem.
 *
 * AN-01: zero é um dado ("zero clique" é 0); só o campo que a Meta não mandou
 * fica indisponível (undefined).
 * AN-02: as referências dos sinais da tabela de campanhas são ponderadas: o
 * retorno e o custo por aquisição pelo investimento, a taxa de cliques pelas
 * impressões. Uma campanha de R$ 5 não dita a régua das outras.
 */

describe('AN-01: nos números dos anúncios, zero é um dado', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  async function campanhasDaMeta(insights: Record<string, unknown>) {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'c1', name: 'Campanha', status: 'ACTIVE', insights: { data: [insights] } }],
    }), { status: 200 })))
    const { MetaAdsProvider } = await import('@/lib/ads/meta')
    const p = new MetaAdsProvider({ provider: 'meta_ads', adAccountId: '1', accessToken: 't', pixelId: 'x' })
    return p.getCampaigns({ preset: '30d' })
  }

  it('AN-01: inline_link_clicks "0" vira 0, não indisponível', async () => {
    const [c] = await campanhasDaMeta({
      spend: '50.00', impressions: '1000', clicks: '0',
      inline_link_clicks: '0', inline_link_click_ctr: '0', cost_per_inline_link_click: '0',
    })
    expect(c!.linkClicks).toBe(0)
    expect(c!.linkCtr).toBe(0)
    expect(c!.linkCpc).toBe(0)
  })

  it('AN-01: o campo que a Meta não mandou fica indisponível (undefined)', async () => {
    const [c] = await campanhasDaMeta({ spend: '50.00', impressions: '1000', clicks: '3' })
    expect(c!.linkClicks).toBeUndefined()
    expect(c!.linkCtr).toBeUndefined()
    expect(c!.linkCpc).toBeUndefined()
    expect(c!.conversions).toBeUndefined()
  })
})

const campanha = (c: Partial<Campaign> & { id: string; name: string }): Campaign => ({
  status: 'ACTIVE', platform: 'meta', spend: 0, impressions: 0, clicks: 0, ctr: 0, cpc: 0, cpm: 0, ...c,
})

async function desenhar(campaigns: Campaign[]): Promise<string> {
  const { MarketingCampaignsTable } = await import('@/components/admin/marketing-campaigns-table')
  return renderToStaticMarkup(createElement(MarketingCampaignsTable, { campaigns })).replace(/<!-- -->/g, '')
}

/** O sinal na linha da campanha (o texto do selo). */
function sinalDa(html: string, nome: string): string {
  const linha = html.split('<tr').find(l => l.includes(`>${nome}<`))
  expect(linha, `a linha de ${nome}`).toBeDefined()
  if (linha!.includes('Escalar')) return 'Escalar'
  if (linha!.includes('Observar')) return 'Observar'
  if (linha!.includes('Revisar')) return 'Revisar'
  return '—'
}

describe('AN-02: a referência dos sinais é ponderada', () => {
  it('AN-02: a campanha de R$ 5 com retorno de +900% não dita a régua do retorno', async () => {
    // Ponderado pelo investimento: o retorno de referência é +75,4% (17.550 sobre 10.005).
    // Pela média simples por campanha seria +350%, e a de R$ 5.000 com +100% ficaria em "Observar".
    const html = await desenhar([
      campanha({ id: 'a', name: 'Teste de R$ 5', spend: 5, conversionValue: 50, conversions: 1, costPerConversion: 5 }),
      campanha({ id: 'b', name: 'Grande que rende', spend: 5000, conversionValue: 10000, conversions: 200, costPerConversion: 25 }),
      campanha({ id: 'c', name: 'Grande que rende menos', spend: 5000, conversionValue: 7500, conversions: 50, costPerConversion: 100 }),
    ])
    expect(sinalDa(html, 'Grande que rende')).toBe('Escalar')
    expect(sinalDa(html, 'Grande que rende menos')).toBe('Observar')
    expect(html).toContain('↑ 2 para escalar')
    expect(html).toContain('◎ 1 para observar')
  })

  it('AN-02: a taxa de cliques de referência é pelas impressões, não a média das campanhas', async () => {
    // Ponderado: 4.550 cliques em 200.100 impressões = 2,27%. Pela média simples (50%, 3,5%, 1%)
    // seria 18,2%, e a de 3,5% não chegaria a "Escalar".
    const html = await desenhar([
      campanha({ id: 'x', name: 'Pequena de R$ 5', spend: 5, impressions: 100, linkClicks: 50, linkCtr: 50 }),
      campanha({ id: 'y', name: 'Grande com cliques', spend: 5000, impressions: 100000, linkClicks: 3500, linkCtr: 3.5 }),
      campanha({ id: 'z', name: 'Grande sem cliques', spend: 5000, impressions: 100000, linkClicks: 1000, linkCtr: 1 }),
    ])
    expect(sinalDa(html, 'Grande com cliques')).toBe('Escalar')
    expect(sinalDa(html, 'Grande sem cliques')).toBe('Revisar')
  })
})

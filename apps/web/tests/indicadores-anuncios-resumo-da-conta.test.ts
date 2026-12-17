import { describe, it, expect, vi, afterEach } from 'vitest'

/**
 * AN-03, da conferência das regras sem teste (17/12): o gasto e o alcance do
 * cartão de anúncios são os da CONTA inteira, no período da tela. O alcance é
 * o de pessoas únicas que a Meta devolve para a conta, sem somar o das
 * campanhas. Os anúncios estão fora do ar na tela; o teste vale para quando
 * voltarem.
 */

afterEach(() => { vi.unstubAllGlobals() })

async function resumo(dateRange: { preset: string; since?: string; until?: string }) {
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(String(url))
    return new Response(JSON.stringify({ data: [{ spend: '1234.50', reach: '800' }] }), { status: 200 })
  }))
  const { MetaAdsProvider } = await import('@/lib/ads/meta')
  const p = new MetaAdsProvider({ provider: 'meta_ads', adAccountId: '99', accessToken: 't', pixelId: 'x' })
  const r = await p.getResumoDaConta(dateRange as never)
  return { r, url: new URL(urls[0]!) }
}

describe('AN-03: o resumo da conta de anúncios', () => {
  it('AN-03: lê a conta inteira (nível da conta) e devolve o alcance dela, não uma soma', async () => {
    const { r, url } = await resumo({ preset: '30d' })
    expect(url.pathname).toMatch(/\/act_99\/insights$/)
    expect(url.searchParams.get('level')).toBe('account')
    expect(r).toEqual({ spend: 1234.5, reach: 800 })
  })

  it('AN-03: o período personalizado da tela vai como as datas dele', async () => {
    const { url } = await resumo({ preset: 'custom', since: '2026-11-03', until: '2026-11-17' })
    expect(JSON.parse(url.searchParams.get('time_range')!)).toEqual({ since: '2026-11-03', until: '2026-11-17' })
    expect(url.searchParams.has('date_preset')).toBe(false)
  })

  it('AN-03: o período pronto vai como o da Meta', async () => {
    const { url } = await resumo({ preset: '7d' })
    expect(url.searchParams.get('date_preset')).toBe('last_7d')
  })
})

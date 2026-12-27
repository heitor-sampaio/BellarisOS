import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * No app, os links de pagar somem (o Heitor, 2026-12-03, a R88: "No app, os
 * links de pagar somem (a proposta)"). A proposta: somem o "Pagar" e o "Ver
 * fatura" de cada fatura na aba Assinatura, o "Pagar agora" da
 * `/conta-suspensa` e o link do aviso "Pagamento em atraso" que abre a fatura.
 * As faturas continuam à vista (valor, vencimento, situação) e o aviso de
 * atraso continua, sem abrir a fatura. Nenhuma frase manda pagar no computador
 * (a Play recusa texto que mande pagar fora da loja).
 */
const UA_DO_APP = 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 BellarisOSApp'
const UA_DO_COMPUTADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let userAgent: string | null = null

vi.mock('next/headers', () => ({
  headers: async () => new Headers(userAgent === null ? {} : { 'user-agent': userAgent }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (tabela: string) => {
      const b: Record<string, unknown> = {}
      for (const op of ['select', 'eq']) b[op] = () => b
      b.maybeSingle = async () => ({
        data: tabela === 'tenants'
          ? { plan_status: 'past_due', trial_ends_at: null, em_atraso_desde: '2026-12-01' }
          : { dias_de_carencia: 7 },
        error: null,
      })
      return b
    },
  }),
}))
vi.mock('@/lib/redes/assinatura', () => ({
  lerAssinatura: async () => ({}),
  faturaEmAberto: () => ({ url: 'https://asaas.test/fatura/1' }),
}))

beforeEach(() => { userAgent = null })

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')
const ADMIN = { tenantId: 't1', isClient: false, isNetworkAdmin: true, suporte: null }

describe('o aviso "Pagamento em atraso" no topo', () => {
  it('pelo computador, abre a fatura', async () => {
    userAgent = UA_DO_COMPUTADOR
    const { avisoDaAssinatura } = await import('@/lib/redes/aviso')
    expect(await avisoDaAssinatura(ADMIN as never)).toMatchObject({ tipo: 'atraso', url: 'https://asaas.test/fatura/1' })
  })

  it('pelo app, continua, sem o link da fatura', async () => {
    userAgent = UA_DO_APP
    const { avisoDaAssinatura } = await import('@/lib/redes/aviso')
    expect(await avisoDaAssinatura(ADMIN as never)).toMatchObject({ tipo: 'atraso', url: null })
  })

  it('o app que já está na Play (sem a marca): a tela confere o Capacitor e não abre a fatura', () => {
    const f = fonte('components/shared/aviso-da-assinatura.tsx')
    expect(f).toMatch(/useNoApp\(false\)/)
    expect(f).toMatch(/const url = noApp \? null : aviso\.url/)
    expect(f).not.toMatch(/aviso\.url \?\?/)
  })
})

describe('a frase do plano sem plano, no app', () => {
  // O teste grátis tem o Copilot (o Heitor, 27/12: "o teste gratis é pra liberar o copilot tb").
  it('fora do app, segue dizendo como o Copilot entra', async () => {
    const { oQueSemPlanoLibera } = await import('@/lib/redes/texto-do-plano')
    expect(oQueSemPlanoLibera('active')).toBe('Todas as funcionalidades, sem limite, menos o Copilot: ele entra com um plano que o inclua.')
  })
  it('no app, sem a frase de mudar de plano', async () => {
    const { oQueSemPlanoLibera } = await import('@/lib/redes/texto-do-plano')
    expect(oQueSemPlanoLibera('trial', true)).toBe('Teste grátis: tudo liberado, inclusive o Copilot.')
    expect(oQueSemPlanoLibera('active', true)).toBe('Todas as funcionalidades, sem limite, menos o Copilot.')
  })
  it('a aba Assinatura usa a frase do app na casca', () => {
    expect(fonte('components/admin/plano-da-rede.tsx'))
      .toMatch(/<ForaDoApp noApp=\{noApp\} senao=\{oQueSemPlanoLibera\(planStatus, true\)\}>\{oQueSemPlanoLibera\(planStatus\)\}<\/ForaDoApp>/)
  })
})

describe('os links de pagar somem no app', () => {
  it('a aba Assinatura: o "Pagar" e o "Ver fatura" de cada fatura ficam fora do app', () => {
    const f = fonte('components/admin/settings-assinatura.tsx')
    expect(f).toMatch(/<ForaDoApp noApp=\{noApp\}>\s*\{f\.url && \(aberta && podePagar/)
  })

  it('a conta suspensa: o "Pagar agora" fica fora do app; a fatura em aberto segue à vista', () => {
    const f = fonte('app/conta-suspensa/page.tsx')
    expect(f).toMatch(/const noApp = await pedidoVemDoApp\(\)/)
    expect(f).toMatch(/<ForaDoApp noApp=\{noApp\}>\s*\{fatura\.url && <a /)
    expect(f).toMatch(/Fatura em aberto: <strong>/)
  })

  it('Configurações → Geral: no app, a dica do Plano não fala em pagamento', () => {
    const f = fonte('components/admin/settings-geral.tsx')
    expect(f).toMatch(/useNoApp\(noApp\)/)
    expect(f).toMatch(/naCasca \? 'Veja as faturas na aba Assinatura\.' : 'Veja faturas e pagamento na aba Assinatura\.'/)
    expect(fonte('app/_shared/configuracoes.tsx')).toMatch(/<SettingsGeral[^>]*noApp=\{await pedidoVemDoApp\(\)\}/)
  })
})

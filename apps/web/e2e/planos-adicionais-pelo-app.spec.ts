import { test, expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * Pelo app, nada de contratar adicional nem mudar de plano (o Heitor,
 * 2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar plano,
 * apenas pela versão desktop"). A loja (Play, App Store) exige o faturamento
 * dela para serviço digital comprado dentro do app, e a cobrança é pelo Asaas.
 *
 * - O app novo manda a marca `BellarisOSApp` no FIM do user-agent: a aba
 *   Assinatura mostra o que a rede tem, sem contratar nem cancelar, e a action
 *   recusa.
 * - O app que já está na Play não manda a marca: a tela confere o
 *   `Capacitor.isNativePlatform()` (o `window.Capacitor` que a casca injeta).
 *   A simulação põe o que o WebView da casca põe antes da página: o
 *   `window.Capacitor` E o `window.androidBridge`. Sem a ponte, o
 *   `@capacitor/core` (que o `NativeShell` e a topbar carregam depois da
 *   hidratação) troca o `isNativePlatform` do objeto pelo dele, que decide pela
 *   ponte, e a próxima renderização da tela lia "web".
 * - Pelo computador, tudo como antes (o controle).
 *
 * E os links de pagar somem no app (o Heitor, 2026-12-03, a R88: "No app, os
 * links de pagar somem (a proposta)"): o "Pagar" e o "Ver fatura" de cada
 * fatura, o "Pagar agora" da `/conta-suspensa` e o link do aviso "Pagamento em
 * atraso" que abre a fatura. A fatura e o aviso continuam à vista.
 *
 * Numa rede [e2e] própria, com o plano oferecendo os dois adicionais e uma
 * conexão de WhatsApp já contratada.
 */
const UA_DO_APP = 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 BellarisOSApp'
const ROTA = '/admin/settings?tab=assinatura'
/** O app que já está na Play: sem a marca, com o que a casca injeta antes da página (o objeto e a ponte). */
const CAPACITOR_SEM_A_MARCA = 'window.androidBridge = { postMessage: () => {} }; '
  + 'window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" }'
const marca = Date.now().toString(36)
const db = () => banco()
const SEM_COPILOT = FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'copilot')

let outra: OutraRede
let dono: MembroDeTeste | null = null
let plano: string | null = null

/** Expira o cache da rede (`rede:<id>`), como o sistema faz depois de mudar a assinatura. */
async function expirarRede(tenantId: string) {
  const r = await fetch(`${process.env.E2E_BASE_URL}/api/interno/expirar`, {
    method: 'POST', headers: { authorization: `Bearer ${process.env.INTERNO_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ tags: [`rede:${tenantId}`] }),
  })
  expect(r.status).toBe(200)
}

const adicionais = async () => (await db().from('tenant_subscriptions').select('adicionais').eq('tenant_id', outra.tenantId)
  .single<{ adicionais: Record<string, { quantidade: number }> }>()).data!.adicionais

test.beforeAll(async () => {
  test.setTimeout(180_000)
  outra = await criarOutraRede(`app${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', outra.tenantId)).error).toBeNull()
  const recursos = {
    funcionalidades: SEM_COPILOT,
    limites: { unidades: null, membros: null, whatsapp: 1 },
    adicionais: { whatsapp: { valor_centavos: 4900 }, copilot: { valor_centavos: 9900 } },
  }
  const { data, error } = await db().from('platform_plans').insert({ nome: `[e2e] Plano pelo app ${marca}`, valor_centavos: 10000, recursos })
    .select('id').single<{ id: string }>()
  if (error) throw new Error(`criar o plano: ${error.message}`)
  plano = data!.id
  expect((await db().from('tenant_subscriptions').upsert({
    tenant_id: outra.tenantId, plan_id: plano, valor_centavos: 10000, recursos, adicionais: {}, cobranca: 'sem_cobranca',
  }, { onConflict: 'tenant_id' })).error).toBeNull()
  // Uma conexão já contratada: no app ela continua à vista, só para ler.
  expect((await db().rpc('assinatura_adicional_definir', {
    p_tenant: outra.tenantId, p_chave: 'whatsapp', p_quantidade: 1, p_valor_centavos: null,
  })).error).toBeNull()
  await expirarRede(outra.tenantId)
  dono = await criarMembro(`appdono${marca}`, { tenant: outra.tenantId, donoDaRede: true, permissoes: [] })
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (dono) await dono.limpar()
  if (outra) {
    await db().from('tenants').update({ plan_status: 'active', em_atraso_desde: null }).eq('id', outra.tenantId)
    for (const t of ['subscription_invoices', 'platform_audit_log', 'tenant_subscriptions'] as const) {
      const { error } = await db().from(t).delete().eq('tenant_id', outra.tenantId)
      if (error) falhas.push(`${t}: ${error.message}`)
    }
    await outra.limpar()
  }
  const { error } = await db().from('platform_plans').delete().like('nome', `[e2e]%${marca}%`)
  if (error) falhas.push(`planos: ${error.message}`)
  expect(falhas).toEqual([])
})

async function comSessao(browser: Browser, opcoes: BrowserContextOptions, fn: (p: Page) => Promise<void>, antes?: string) {
  const ctx = await browser.newContext({ storageState: dono!.estado, ...opcoes })
  if (antes) await ctx.addInitScript(antes)
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.describe.serial('a aba Assinatura pelo app', () => {
  test('com a marca no user-agent: o contratado à vista, sem contratar nem cancelar', async ({ browser }) => {
    await comSessao(browser, { userAgent: UA_DO_APP }, async p => {
      await p.goto(ROTA)
      const card = p.getByRole('region', { name: 'Adicionais' })
      await expect(card.getByText('1 contratada.')).toBeVisible({ timeout: 20_000 })
      await expect(p.getByText('Números de WhatsApp: 0 de 2')).toBeVisible()
      await expect(card.getByRole('button')).toHaveCount(0)
      // O Copilot avulso não está contratado: no app, a oferta não aparece.
      await expect(card.getByText('Copilot', { exact: false })).toHaveCount(0)
      await expect(p.getByText(/A cobrança é feita pelo Asaas/)).toHaveCount(0)
      await expect(p.getByText(/Para mudar de plano/)).toHaveCount(0)
      await expect(p.locator('[data-rotulo="Como ampliar o plano"]')).toHaveCount(0)
    })
  })

  test('com a marca no user-agent: a action recusa e nada muda', async ({ browser }) => {
    await comSessao(browser, { userAgent: UA_DO_APP, extraHTTPHeaders: { 'user-agent': UA_DO_APP } }, async p => {
      const r = await chamarAcao(p, 'actions/assinatura.ts', 'contratarAdicional', ROTA, ['whatsapp', 2])
      expect(r.texto).toContain('Só pela versão para computador.')
      expect(r.texto).not.toContain('"ok":true')
    })
    expect((await adicionais()).whatsapp?.quantidade).toBe(1)
  })

  test('o app que já está na Play (sem a marca, com o Capacitor): a tela também esconde', async ({ browser }) => {
    await comSessao(browser, {}, async p => {
      await p.goto(ROTA)
      const card = p.getByRole('region', { name: 'Adicionais' })
      await expect(card.getByText('1 contratada.')).toBeVisible({ timeout: 20_000 })
      await expect(card.getByRole('button')).toHaveCount(0)
      await expect(p.getByText(/A cobrança é feita pelo Asaas/)).toHaveCount(0)
    }, CAPACITOR_SEM_A_MARCA)
  })

  test('pelo computador (o controle): contratar e o "mudar de plano" seguem à vista', async ({ browser }) => {
    await comSessao(browser, {}, async p => {
      await p.goto(ROTA)
      const card = p.getByRole('region', { name: 'Adicionais' })
      await expect(card.getByRole('button', { name: 'Contratar mais uma conexão' })).toBeVisible({ timeout: 20_000 })
      await expect(card.getByRole('button', { name: 'Contratar o Copilot' })).toBeVisible()
      await expect(p.getByText(/A cobrança é feita pelo Asaas/)).toBeVisible()
    })
  })
})

test.describe.serial('os links de pagar pelo app', () => {
  const URL_DA_FATURA = `https://asaas.test/i/${marca}`
  const hoje = new Date().toISOString().slice(0, 10)

  /** Uma fatura em aberto, vencida, com o link do Asaas; a rede na situação dada. */
  async function comFaturaVencida(situacao: 'past_due' | 'suspended') {
    await db().from('subscription_invoices').delete().eq('tenant_id', outra.tenantId)
    expect((await db().from('subscription_invoices').insert({
      tenant_id: outra.tenantId, asaas_payment_id: `e2e-app-${marca}`, valor_centavos: 14_900,
      vencimento: hoje, situacao: 'OVERDUE', invoice_url: URL_DA_FATURA,
    })).error).toBeNull()
    expect((await db().from('tenants').update({ plan_status: situacao, em_atraso_desde: hoje }).eq('id', outra.tenantId)).error).toBeNull()
    await expirarRede(outra.tenantId)
  }

  test.afterAll(async () => {
    await db().from('tenants').update({ plan_status: 'active', em_atraso_desde: null }).eq('id', outra.tenantId)
    await db().from('subscription_invoices').delete().eq('tenant_id', outra.tenantId)
    await expirarRede(outra.tenantId)
  })

  test('a fatura e o aviso de atraso: no app, à vista e sem abrir a fatura', async ({ browser }) => {
    await comFaturaVencida('past_due')
    for (const [opcoes, antes] of [[{ userAgent: UA_DO_APP }, undefined], [{}, CAPACITOR_SEM_A_MARCA]] as const) {
      await comSessao(browser, opcoes, async p => {
        await p.goto(ROTA)
        const linha = p.getByRole('row').filter({ hasText: 'Vencida' })
        await expect(linha).toBeVisible({ timeout: 20_000 })
        await expect(linha.getByText('R$ 149,00')).toBeVisible()
        await expect(p.locator(`a[href="${URL_DA_FATURA}"]`)).toHaveCount(0)
        // O aviso do topo continua, e leva à aba, não à fatura.
        const aviso = p.locator('a.aviso-assinatura')
        await expect(aviso).toContainText('Pagamento em atraso')
        await expect(aviso).toHaveAttribute('href', ROTA)
      }, antes)
    }
  })

  test('pelo computador (o controle): o "Pagar" e o aviso abrem a fatura', async ({ browser }) => {
    await comFaturaVencida('past_due')
    await comSessao(browser, {}, async p => {
      await p.goto(ROTA)
      await expect(p.getByRole('link', { name: 'Pagar', exact: true })).toHaveAttribute('href', URL_DA_FATURA, { timeout: 20_000 })
      await expect(p.locator('a.aviso-assinatura')).toHaveAttribute('href', URL_DA_FATURA)
    })
  })

  test('a conta suspensa no app: a fatura à vista, sem o "Pagar agora"', async ({ browser }) => {
    await comFaturaVencida('suspended')
    for (const [opcoes, antes] of [[{ userAgent: UA_DO_APP }, undefined], [{}, CAPACITOR_SEM_A_MARCA]] as const) {
      await comSessao(browser, opcoes, async p => {
        await p.goto('/conta-suspensa')
        await expect(p.getByRole('heading', { name: 'Acesso suspenso por falta de pagamento' })).toBeVisible({ timeout: 20_000 })
        await expect(p.getByText(/Fatura em aberto: R\$\s149,00/)).toBeVisible()
        await expect(p.getByRole('link', { name: /Pagar agora/ })).toHaveCount(0)
      }, antes)
    }
    // O controle: pelo computador, o "Pagar agora" abre a fatura.
    await comSessao(browser, {}, async p => {
      await p.goto('/conta-suspensa')
      await expect(p.getByRole('link', { name: /Pagar agora/ })).toHaveAttribute('href', URL_DA_FATURA, { timeout: 20_000 })
    })
  })
})

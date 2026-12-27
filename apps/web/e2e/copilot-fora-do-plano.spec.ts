import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { expirarRede } from './apoio/copilot'

/**
 * A51 da 6ª simulação (2026-11-04): com o Copilot fora do plano, ele simplesmente não aparecia, e a dona não
 * sabia por quê. Agora quem administra a clínica vê o botão "Copilot" com a
 * explicação — "não faz parte do plano da rede" — e o caminho da Assinatura. A rota segue recusando
 * (403), e quem não administra não vê nada. Não precisa da OpenAI: roda no
 * `next dev`. Numa rede [e2e] própria (sem
 * plano e fora do teste: o Copilot não vem). O teste grátis tem o Copilot desde
 * 27/12 (o Heitor: "o teste gratis é pra liberar o copilot tb").
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let recepcao: MembroDeTeste | null = null
let slug = ''

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`cf${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString(), plan_status: 'active' })
    .eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  dona = await criarMembro(`cfd${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [], rotulo: 'Dona' })
  recepcao = await criarMembro(`cfr${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Recepção', permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }],
  })
})
test.afterAll(async () => {
  await recepcao?.limpar(); await dona?.limpar(); await rede?.limpar()
})

test('A51: fora do teste, a dona vê que o Copilot não faz parte do plano — e a rota segue recusando', async ({ browser }) => {
  await como(browser, dona!, async p => {
    await p.goto('/admin/dashboard')
    const botao = p.getByRole('button', { name: 'Copilot: fora do plano' })
    await expect(botao).toBeVisible()
    await botao.click()
    const aviso = p.getByRole('dialog', { name: 'Copilot' })
    await expect(aviso).toContainText('O Copilot não faz parte do plano da rede')
    await expect(aviso.getByRole('link', { name: /Assinatura/ })).toHaveAttribute('href', '/admin/settings?tab=assinatura')
    const r = await p.request.post('/api/copilot', { headers: { origin: new URL(p.url()).origin }, multipart: { texto: 'oi', pagina: '/admin' } })
    expect(r.status()).toBe(403)
  })
})

test('no teste grátis o Copilot está liberado: nem o aviso, nem a recusa pelo plano', async ({ browser }) => {
  expect((await db().from('tenants').update({ plan_status: 'trial' }).eq('id', rede!.tenantId)).error).toBeNull()
  await expirarRede(rede!.tenantId)
  try {
    await como(browser, dona!, async p => {
      await p.goto('/admin/dashboard')
      await expect(p.getByRole('heading').first()).toBeVisible()
      await expect(p.getByRole('button', { name: 'Copilot: fora do plano' })).toHaveCount(0)
      // Sem mandar mensagem: o corpo vazio para antes da OpenAI, e depois da conferência do plano.
      const r = await p.request.post('/api/copilot', { headers: { origin: new URL(p.url()).origin }, multipart: { texto: '', pagina: '/admin' } })
      expect(r.status()).not.toBe(403)
      await p.goto('/admin/settings?tab=assinatura')
      await expect(p.getByText('Teste grátis: tudo liberado, inclusive o Copilot.')).toBeVisible()
    })
  } finally {
    await db().from('tenants').update({ plan_status: 'active' }).eq('id', rede!.tenantId)
    await expirarRede(rede!.tenantId)
  }
})

// O convite é só da Admin da rede (o Heitor, 18/11: "Configuração da rede toda só
// pela conta admin"; DEVLOG 2026-11-24 (7)): "A rede inteira" com Configurações em
// Gerenciar não basta.
test('A51: da rede com Configurações em Gerenciar, sem ser a Admin da rede, não vê o aviso', async ({ browser }) => {
  const daRede = await criarMembro(`cfg${marca}`, {
    tenant: rede!.tenantId, branchId: null, rotulo: 'Coordenação', permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }],
  })
  try {
    await como(browser, daRede, async p => {
      await p.goto('/admin/dashboard')
      await expect(p.getByRole('heading').first()).toBeVisible()
      await expect(p.getByRole('button', { name: /Copilot/ })).toHaveCount(0)
    })
  } finally {
    await daRede.limpar()
  }
})

test('A51: quem não administra a rede não vê o aviso', async ({ browser }) => {
  await como(browser, recepcao!, async p => {
    await p.goto(`/${slug}/agenda`)
    await expect(p.getByRole('heading').first()).toBeVisible()
    await expect(p.getByRole('button', { name: /Copilot/ })).toHaveCount(0)
  })
})

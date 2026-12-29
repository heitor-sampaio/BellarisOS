import { test, expect, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import { banco } from './apoio/banco'
import { criarMembro, clienteComSessao, type MembroDeTeste, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, type AtendenteDeTeste } from './apoio/plataforma'
import { autorizarPor, entrarComo, limparSuporteDaRede } from './apoio/suporte'

/**
 * O que cada pessoa ABRE (o Heitor, 29/12/2026: "saber quais funcionalidades do
 * sistema são mais usadas"): uma linha por dia, pessoa e funcionalidade, sem o
 * endereço; a cliente entra sem dizer quem é; o suporte não conta.
 */
const marca = Date.now().toString(36)
const db = () => banco()
const ORIGEM = process.env.E2E_BASE_URL ?? 'http://localhost:3000'
let rede: OutraRede
let slug = ''
let membro: MembroDeTeste | null = null
let dona: MembroDeTeste | null = null
let cliente: ClienteDeTeste | null = null
let atendente: AtendenteDeTeste | null = null

test.beforeAll(async () => {
  test.setTimeout(300_000)
  rede = await criarOutraRede(`uso${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  membro = await criarMembro(`uso${marca}`, { tenant: rede.tenantId, branchId: rede.branchId, permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'VIEW' }] })
  dona = await criarMembro(`usod${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  cliente = await clienteComSessao(`uso${marca}`, { id: rede.branchId, slug }, { tenant: rede.tenantId })
})
test.afterAll(async () => {
  if (atendente) await limparSuporteDaRede(rede.tenantId)
  await atendente?.limpar()
  await cliente?.limpar(); await membro?.limpar(); await dona?.limpar()
  await rede?.limpar()
})

const linhas = async (user: string | null) => {
  const q = db().from('uso_do_sistema').select('*').eq('tenant_id', rede.tenantId).order('chave')
  const { data, error } = await (user ? q.eq('user_id', user) : q.is('user_id', null))
  expect(error).toBeNull()
  return (data ?? []) as { chave: string; dia: string }[]
}
async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test('abrir a tela grava uma linha por funcionalidade, e só uma no dia', async ({ browser }) => {
  for (let vez = 0; vez < 2; vez++) {
    await como(browser, membro!.estado, async p => {
      await p.goto(`/${slug}/agenda`)
      await expect.poll(async () => (await linhas(membro!.userId)).map(l => l.chave)).toContain('agenda')
      await p.goto(`/${slug}/clients`)
      await expect.poll(async () => (await linhas(membro!.userId)).map(l => l.chave)).toEqual(['agenda', 'clientes'])
    })
  }
  const l = await linhas(membro!.userId)
  expect(l).toHaveLength(2)
  // Nada além de quem, o quê e o dia.
  expect(Object.keys(l[0]!).sort()).toEqual(['chave', 'dia', 'tenant_id', 'user_id'])
})

test('na mesma aba do navegador, cada pessoa conta a sua', async ({ browser }) => {
  await como(browser, membro!.estado, async p => {
    await p.goto(`/${slug}/agenda`)
    await expect.poll(async () => (await linhas(membro!.userId)).map(l => l.chave)).toContain('agenda')
    await p.waitForLoadState('networkidle')
    await p.context().clearCookies()
    await p.context().addCookies(JSON.parse(fs.readFileSync(dona!.estado, 'utf8')).cookies)
    await p.goto(`/${slug}/agenda`)
    await expect.poll(async () => (await linhas(dona!.userId)).map(l => l.chave)).toEqual(['agenda'])
  })
})

test('a rota recusa quem não tem sessão, outra origem e o que não é funcionalidade', async ({ browser, playwright }) => {
  const fora = await playwright.request.newContext({ baseURL: ORIGEM, storageState: { cookies: [], origins: [] } })
  expect((await fora.post('/api/uso', { headers: { origin: ORIGEM }, data: { chave: 'agenda' } })).status()).toBe(401)
  await fora.dispose()
  await como(browser, membro!.estado, async p => {
    expect((await p.request.post('/api/uso', { headers: { origin: 'https://admin.bellarisos.com' }, data: { chave: 'agenda' } })).status()).toBe(403)
    for (const chave of ['/admin/clients/123', '', null, 5]) {
      expect((await p.request.post('/api/uso', { headers: { origin: ORIGEM }, data: { chave } })).status(), String(chave)).toBe(400)
    }
    expect((await p.request.post('/api/uso', { headers: { origin: ORIGEM }, data: { chave: 'estoque' } })).status()).toBe(204)
  })
  expect((await linhas(membro!.userId)).map(l => l.chave)).toContain('estoque')
})

test('o portal da cliente conta pela rede, sem dizer quem é', async ({ browser }) => {
  await como(browser, cliente!.estado, async p => {
    await p.goto(`/${slug}/cliente/home`)
    await expect.poll(async () => (await linhas(null)).map(l => l.chave)).toEqual(['portal'])
    // E a cliente não registra tela da equipe.
    expect((await p.request.post('/api/uso', { headers: { origin: ORIGEM }, data: { chave: 'agenda' } })).status()).toBe(403)
  })
  expect((await linhas(null)).map(l => l.chave)).toEqual(['portal'])
})

test('a sessão de suporte não conta', async ({ browser }) => {
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
  test.setTimeout(180_000)
  atendente = await criarAtendente(`uso${marca}`, { papel: 'SUPORTE' })
  await autorizarPor(browser, dona!.estado, dona!.userId)
  expect((await db().from('uso_do_sistema').delete().eq('user_id', dona!.userId)).error).toBeNull()
  const sup = await entrarComo(browser, atendente.estado, rede.tenantId, `usod${marca}`)
  try {
    await sup.page.goto('/admin/agenda')
    await sup.page.waitForLoadState('networkidle')
    expect((await sup.page.request.post('/api/uso', { headers: { origin: ORIGEM }, data: { chave: 'agenda' } })).status()).toBe(204)
  } finally { await sup.ctx.close() }
  expect(await linhas(dona!.userId)).toEqual([])
})

test('depois de 12 meses a linha some', async ({ request }) => {
  const dia = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
  expect((await db().from('uso_do_sistema').insert([
    { tenant_id: rede.tenantId, chave: 'pdv', dia: dia(370) }, { tenant_id: rede.tenantId, chave: 'pdv', dia: dia(360) },
  ])).error).toBeNull()
  const r = await request.get('/api/cron/uso-retencao', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
  expect(r.status()).toBe(200)
  expect((await linhas(null)).filter(l => l.chave === 'pdv').map(l => l.dia)).toEqual([dia(360)])
})

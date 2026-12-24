import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O Heitor, 23/12: "seria bom, tambem seria bom avisar quando uma nova versao
 * esta disponivel com um botao para atualizar, que recarrega a pagina
 * automaticamente". As novidades: uma vez por pessoa, para quem já viu o tour,
 * só com as telas do menu dela. A versão nova: avisa, e só o clique recarrega.
 */
const marca = Date.now().toString(36)
let rede: OutraRede
const membros: MembroDeTeste[] = []

/** Um membro de ANTES das novidades (criado em janeiro). */
async function antigo(rotulo: string, opcoes: Partial<Parameters<typeof criarMembro>[1]> = {}) {
  const m = await criarMembro(`${rotulo}${marca}`, { tenant: rede.tenantId, rotulo, donoDaRede: true, permissoes: [], ...opcoes })
  membros.push(m)
  const { error } = await banco().from('users').update({ created_at: '2026-01-10T12:00:00Z' }).eq('id', m.userId)
  expect(error).toBeNull()
  return m
}

test.beforeAll(async () => { test.setTimeout(300_000); rede = await criarOutraRede(`nov${marca}`) })
test.afterAll(async () => { for (const m of membros) await m.limpar(); await rede?.limpar() })

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>, viewport?: { width: number; height: number }) {
  const ctx = await browser.newContext({ storageState: m.estado, ...(viewport ? { viewport } : {}) })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const janela = (p: Page) => p.locator('dialog:has([data-novidades])')
const aviso = (p: Page) => p.locator('[data-aviso-de-versao]')

test('quem já viu o tour recebe as novidades uma vez, numa janela que mostra e abre cada tela', async ({ browser }) => {
  test.setTimeout(180_000)
  const m = await antigo('Novidades')
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard')
    await expect(janela(p).getByRole('heading')).toHaveText('Campanhas por WhatsApp e públicos', { timeout: 30_000 })
    const foto = janela(p).locator('img:visible')
    await expect(foto).toHaveAttribute('src', '/novidades/notificacoes.png')
    await expect(janela(p).getByRole('button', { name: 'Abrir Notificações' })).toBeVisible()

    // Ninguém nasce com o contorno de foco: ele é de quem usa o teclado.
    expect(await janela(p).locator('[data-novidades]').evaluate(e => e === document.activeElement)).toBe(true)

    // Escolher uma novidade troca a foto e o botão, sem sair da página.
    await janela(p).getByRole('button', { name: /^Públicos/ }).click()
    await expect(foto).toHaveCount(1)
    await expect(foto).toHaveAttribute('src', '/novidades/publicos.png')
    await expect(p).toHaveURL(/\/admin\/dashboard$/)
    await janela(p).getByRole('button', { name: 'Abrir Públicos' }).click()
    await expect(p).toHaveURL(/\/admin\/notificacoes\/publicos$/)
    await expect(janela(p)).toHaveCount(0)
    await expect(p.locator('[data-tour-cartao]')).toHaveCount(0)

    await p.goto('/admin/dashboard')
    await p.waitForLoadState('networkidle')
    await expect(janela(p)).toHaveCount(0)
  })
  // O estado do tour não muda: ela já o tinha concluído.
  const { data } = await banco().from('users').select('tour_estado, tour_parada, novidades_vistas_ate').eq('id', m.userId).single()
  expect(data).toMatchObject({ tour_estado: 'concluido', tour_parada: null })
  expect((data as { novidades_vistas_ate: string }).novidades_vistas_ate).toBeTruthy()
})

test('no celular, a janela das novidades cabe, com o botão à vista, e o ✕ fecha', async ({ browser }) => {
  const m = await antigo('NovCel')
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard')
    await expect(janela(p)).toBeVisible({ timeout: 30_000 })
    await expect(janela(p).getByRole('button', { name: 'Abrir Notificações' })).toBeInViewport({ ratio: 1 })
    expect(await janela(p).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
    await janela(p).getByRole('button', { name: 'Fechar' }).click()
    await expect(janela(p)).toHaveCount(0)
  }, { width: 390, height: 844 })
})

test('quem não tem essas telas no menu não recebe as novidades', async ({ browser }) => {
  const m = await antigo('SoEstoque', { donoDaRede: false, branchId: rede.branchId, permissoes: [{ modulo: 'stock', nivel: 'VIEW' }] })
  await como(browser, m, async p => {
    await p.goto('/')
    await expect(p.getByRole('button', { name: 'Ajuda', exact: true })).toBeVisible({ timeout: 30_000 })
    await p.waitForLoadState('networkidle')
    await expect(janela(p)).toHaveCount(0)
  })
})

test('a versão nova avisa ao voltar para a aba, não recarrega sozinha, e "Atualizar" recarrega', async ({ browser }) => {
  test.setTimeout(120_000)
  const m = await antigo('Versao', { tour: 'nao_visto' })
  await banco().from('users').update({ tour_estado: 'concluido', novidades_vistas_ate: '2099-01-01' }).eq('id', m.userId)
  await como(browser, m, async p => {
    let versao: string | null = null
    await p.route('**/api/versao', async r => versao ? r.fulfill({ json: { versao } }) : r.continue())
    const voltarParaAAba = () => p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) })

    await p.goto('/admin/dashboard')
    await p.waitForLoadState('networkidle')
    // A mesma versão, respondida pelo servidor de verdade: nada aparece.
    const real = await (async () => {
      const [r] = await Promise.all([p.waitForResponse('**/api/versao'), voltarParaAAba()])
      return ((await r.json()) as { versao: string | null }).versao
    })()
    expect(real).toBeTruthy()
    await expect(aviso(p)).toHaveCount(0)

    versao = 'publicacao-1'
    await p.evaluate(() => { (window as unknown as { marcada: boolean }).marcada = true })
    await voltarParaAAba()
    await expect(aviso(p)).toContainText('Nova versão disponível')
    expect(await p.evaluate(() => (window as unknown as { marcada?: boolean }).marcada)).toBe(true)

    // Fechado, não volta na mesma publicação; na próxima, sim.
    await aviso(p).getByRole('button', { name: 'Fechar' }).click()
    await Promise.all([p.waitForResponse('**/api/versao'), voltarParaAAba()])
    await expect(aviso(p)).toHaveCount(0)
    versao = 'publicacao-2'
    await voltarParaAAba()
    await expect(aviso(p)).toBeVisible()

    versao = null
    await Promise.all([p.waitForEvent('load'), aviso(p).getByRole('button', { name: 'Atualizar' }).click()])
    expect(await p.evaluate(() => (window as unknown as { marcada?: boolean }).marcada)).toBeUndefined()
    await expect(p).toHaveURL(/\/admin\/dashboard$/)
    await expect(aviso(p)).toHaveCount(0)
  })
})

test('no celular, o aviso de versão cabe na tela, abaixo da topbar', async ({ browser }) => {
  const m = membros.at(-1)!
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard')
    await p.waitForLoadState('networkidle')
    await p.route('**/api/versao', r => r.fulfill({ json: { versao: 'outra' } }))
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await expect(aviso(p)).toBeVisible()
    const c = (await aviso(p).boundingBox())!
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.width).toBeLessThanOrEqual(390)
    expect(c.y).toBeGreaterThanOrEqual((await p.locator('header').first().boundingBox())!.height)
  }, { width: 390, height: 844 })
})

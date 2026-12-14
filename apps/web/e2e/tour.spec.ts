import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, type AtendenteDeTeste } from './apoio/plataforma'
import { autorizarPor, entrarComo, limparSuporteDaRede } from './apoio/suporte'
import { chamarAcao } from './apoio/acao-direta'

/**
 * O tour do sistema (o Heitor, 14/12: "O assistente de configuração para na
 * primeira unidade, o resto é um tour pelo sistema, mostrando e explicando as
 * funcionalides, mas sem configurar nada"; e "o guia leva para pagina e
 * apresenta com highlights e cartoes"). Desenho em
 * docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md.
 *
 * As paradas saem do menu que a pessoa vê; o estado é por pessoa
 * (`users.tour_estado`); na sessão de suporte o tour não abre nem grava.
 */

const marca = Date.now().toString(36)
const db = () => banco()

let rede: OutraRede
const membros: MembroDeTeste[] = []
let atendente: AtendenteDeTeste | null = null
const slug = `e2e-un-tour${marca}`

async function admin(rotulo: string, tour: 'nao_visto' | 'concluido' = 'nao_visto') {
  const m = await criarMembro(`${rotulo}${marca}`, { tenant: rede.tenantId, rotulo, donoDaRede: true, permissoes: [], tour })
  membros.push(m)
  return m
}

test.beforeAll(async () => {
  test.setTimeout(300_000)
  rede = await criarOutraRede(`tour${marca}`)
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (rede && atendente) falhas.push(...await limparSuporteDaRede(rede.tenantId))
  for (const m of membros) await m.limpar()
  await atendente?.limpar()
  await rede?.limpar()
  expect(falhas).toEqual([])
})

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>, viewport?: { width: number; height: number }) {
  const ctx = await browser.newContext({ storageState: m.estado, ...(viewport ? { viewport } : {}) })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function estadoDo(m: MembroDeTeste) {
  const { data, error } = await db().from('users').select('tour_estado, tour_parada').eq('id', m.userId).single()
  expect(error).toBeNull()
  return data as { tour_estado: string; tour_parada: string | null }
}

const cartao = (p: Page) => p.locator('[data-tour-cartao]')
const contador = (p: Page) => cartao(p).locator('[data-tour-contador]')

/** "i de N" → [i, N]. */
async function posicao(p: Page): Promise<[number, number]> {
  await expect(contador(p)).toHaveText(/^\d+ de \d+$/, { timeout: 30_000 })
  const [i, n] = (await contador(p).textContent())!.split(' de ').map(Number)
  return [i!, n!]
}

/** Passa de parada em parada até a última, guardando os títulos. Não clica em "Pronto". */
async function percorrer(p: Page, ate?: (titulo: string) => boolean): Promise<string[]> {
  const titulos: string[] = []
  for (;;) {
    const [i, n] = await posicao(p)
    const titulo = (await cartao(p).getByRole('heading').textContent())!.trim()
    titulos.push(titulo)
    if (ate?.(titulo) || i === n) return titulos
    await cartao(p).getByRole('button', { name: 'Próximo', exact: true }).click()
    await expect(contador(p)).toHaveText(`${i + 1} de ${n}`, { timeout: 60_000 })
  }
}

test('a Admin de uma rede nova: as boas-vindas, o tour inteiro, e concluído na rede não abre na unidade', async ({ browser }) => {
  test.setTimeout(900_000)
  const m = await admin('Dona')
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard')
    // As boas-vindas abrem sozinhas, num cartão de canto: a tela segue usável.
    await expect(cartao(p)).toHaveAttribute('data-modo', 'boas-vindas', { timeout: 30_000 })
    await expect(cartao(p)).toHaveAttribute('aria-modal', 'false')
    await cartao(p).getByRole('button', { name: 'Começar' }).click()
    expect((await posicao(p))[0]).toBe(2)

    const titulos = await percorrer(p, t => t === 'Agenda')
    // Na parada da Agenda, o destaque e a tela dela.
    await expect(p).toHaveURL(/\/admin\/agenda$/)
    await expect(p.locator('.tour-recorte').first()).toBeVisible({ timeout: 30_000 })
    titulos.push(...(await percorrer(p)).slice(1))
    expect(titulos[0]).toBe('Dashboard')
    expect(titulos.at(-1)).toBe('Busca, avisos e Ajuda')

    await cartao(p).getByRole('button', { name: 'Pronto' }).click()
    await expect(cartao(p)).toHaveCount(0)
    await expect.poll(async () => (await estadoDo(m)).tour_estado).toBe('concluido')

    // Concluído na rede: no portal da unidade, ele não abre de novo.
    await p.goto(`/${slug}/dashboard`)
    await p.waitForLoadState('networkidle')
    await expect(cartao(p)).toHaveCount(0)
  })
})

test('as boas-vindas não cobrem o menu, e duas abas não as mostram duas vezes', async ({ browser }) => {
  const m = await admin('Abas')
  const ctx = await browser.newContext({ storageState: m.estado })
  try {
    const [a, b] = [await ctx.newPage(), await ctx.newPage()]
    await Promise.all([a.goto('/admin/dashboard'), b.goto('/admin/dashboard')])
    await a.waitForLoadState('networkidle'); await b.waitForLoadState('networkidle')
    // Só uma das abas reivindica o "não visto" no servidor.
    await expect.poll(async () => (await cartao(a).count()) + (await cartao(b).count()), { timeout: 30_000 }).toBe(1)
    const p = (await cartao(a).count()) ? a : b
    await expect(cartao(p)).toHaveAttribute('data-modo', 'boas-vindas')
    // O cartão de canto fica na área do conteúdo: o rodapé do menu segue à mão.
    const menu = (await p.locator('.main-sidebar').boundingBox())!
    const c = (await cartao(p).boundingBox())!
    expect(c.x).toBeGreaterThanOrEqual(menu.x + menu.width)
  } finally { await ctx.close() }
})

test('quem só tem a Agenda vê só as paradas dela', async ({ browser }) => {
  test.setTimeout(300_000)
  const m = await criarMembro(`ag${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Só agenda',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }], tour: 'nao_visto',
  })
  membros.push(m)
  await como(browser, m, async p => {
    await p.goto(`/${slug}/dashboard`)
    await expect(cartao(p)).toHaveAttribute('data-modo', 'boas-vindas', { timeout: 30_000 })
    await cartao(p).getByRole('button', { name: 'Começar' }).click()
    const titulos = await percorrer(p)
    expect(titulos).toContain('Agenda')
    for (const fora of ['Clientes', 'Financeiro', 'Equipe', 'Configurações', 'Automações']) expect(titulos).not.toContain(fora)
  })
})

test('sem a marca na tela (o Estoque só em Ver, sem "Novo produto"), o cartão aparece sozinho, no centro', async ({ browser }) => {
  test.setTimeout(300_000)
  const m = await criarMembro(`est${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Estoque em ver',
    permissoes: [{ modulo: 'stock', nivel: 'VIEW' }], tour: 'nao_visto',
  })
  membros.push(m)
  await como(browser, m, async p => {
    await p.goto(`/${slug}/dashboard?tour=1`)
    await percorrer(p, t => t === 'Estoque')
    await expect(p).toHaveURL(new RegExp(`/${slug}/estoque$`))
    await expect(p.locator('[data-tour="stock-novo"]')).toHaveCount(0)
    // O destaque espera a marca até 3 s; depois, só o cartão, no centro.
    await p.waitForTimeout(3_500)
    await expect(p.locator('.tour-recorte')).toHaveCount(0)
    await expect(cartao(p)).toHaveAttribute('data-lado', 'centro')
    await expect(cartao(p).getByRole('button', { name: /Próximo|Pronto/ })).toBeEnabled()
  })
})

test('"Agora não" não volta sozinho, e a Ajuda reabre', async ({ browser }) => {
  const m = await admin('Adiou')
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard')
    await expect(cartao(p)).toHaveAttribute('data-modo', 'boas-vindas', { timeout: 30_000 })
    await cartao(p).getByRole('button', { name: 'Agora não' }).click()
    await expect(cartao(p)).toHaveCount(0)
    await expect.poll(async () => (await estadoDo(m)).tour_estado).toBe('pulado')

    await p.reload()
    await p.waitForLoadState('networkidle')
    await expect(cartao(p)).toHaveCount(0)

    await p.getByRole('button', { name: 'Ajuda', exact: true }).click()
    await p.getByRole('button', { name: 'Conhecer o sistema' }).click()
    await expect(cartao(p)).toBeVisible()
  })
})

test('um clique no menu no meio do tour fecha, e a Ajuda volta à parada', async ({ browser }) => {
  test.setTimeout(300_000)
  const m = await admin('Saiu')
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard?tour=1')
    await percorrer(p, t => t === 'Agenda')
    await expect(p).toHaveURL(/\/admin\/agenda$/)
    const [i] = await posicao(p)

    await p.locator('aside').getByRole('link', { name: 'Clientes', exact: true }).click()
    await expect(p).toHaveURL(/\/admin\/clients/)
    await expect(cartao(p)).toHaveCount(0)
    await expect.poll(async () => estadoDo(m)).toEqual({ tour_estado: 'em_andamento', tour_parada: 'agenda' })

    await p.getByRole('button', { name: 'Ajuda', exact: true }).click()
    await p.getByRole('button', { name: 'Conhecer o sistema' }).click()
    await expect(contador(p)).toHaveText(new RegExp(`^${i} de \\d+$`))
    await expect(p).toHaveURL(/\/admin\/agenda$/)
  })
})

test('no portal da unidade, o que é só da rede vira cartão, sem levar a outra tela', async ({ browser }) => {
  test.setTimeout(600_000)
  const m = await admin('Unidade', 'concluido')
  await como(browser, m, async p => {
    await p.goto(`/${slug}/dashboard?tour=1`)
    await percorrer(p, t => t === 'Automações')
    await expect(cartao(p).getByRole('heading')).toHaveText('Automações')
    await expect(cartao(p)).toContainText('Fica no portal da rede.')
    await expect(p).toHaveURL(new RegExp(`/${slug}/`))
    await expect(p.locator('.tour-recorte')).toHaveCount(0)
  })
})

test('no celular, o cartão cabe na tela', async ({ browser }) => {
  const m = await admin('Celular')
  await como(browser, m, async p => {
    await p.goto('/admin/dashboard')
    await expect(cartao(p)).toBeVisible({ timeout: 30_000 })
    const cabe = async () => {
      const c = (await cartao(p).boundingBox())!
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.y).toBeGreaterThanOrEqual(0)
      expect(c.x + c.width).toBeLessThanOrEqual(390)
      expect(c.y + c.height).toBeLessThanOrEqual(844)
    }
    await cabe()
    await cartao(p).getByRole('button', { name: 'Começar' }).click()
    await posicao(p)
    await cabe()
  }, { width: 390, height: 844 })
})

test.describe('na sessão de suporte', () => {
  test.skip(!plataformaNoAr(), 'só contra o build (o app do suporte)')

  test('o tour não abre, e gravar direto é recusado', async ({ browser }) => {
    test.setTimeout(300_000)
    const m = await admin('Suporte')
    atendente = await criarAtendente(`tsup${marca}`, { papel: 'SUPORTE' })
    await autorizarPor(browser, m.estado, m.userId)
    const sup = await entrarComo(browser, atendente.estado, rede.tenantId, `Suporte${marca}`)
    try {
      await sup.page.waitForLoadState('networkidle')
      await expect(sup.page.getByText(/via suporte|modo suporte/i).first()).toBeVisible()
      await expect(cartao(sup.page)).toHaveCount(0)
      const r = await chamarAcao(sup.page, 'actions/tour.ts', 'gravarTour', '/admin/dashboard', ['concluido', null])
      expect(r.texto).toContain('sessão de suporte')
    } finally {
      await sup.ctx.close()
    }
    expect((await estadoDo(m)).tour_estado).toBe('nao_visto')
  })
})

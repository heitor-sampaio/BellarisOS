import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * O monitoramento da infra (o Heitor, 31/12/2026: "status dos serviços,
 * conferidos a cada 5 minutos"): a rodada que o cron entrega, a queda na
 * segunda falha seguida, o aviso e a página Infra.
 *
 * As tabelas são da plataforma inteira: só no banco desta máquina, onde nenhum
 * cron roda. A limpeza apaga só as rodadas, as quedas e as tarefas daqui.
 */
test.skip(!plataformaNoAr(), 'a aba mora no app do sistema: só contra o build')
test.skip(!/127\.0\.0\.1|localhost/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''), 'mexe no monitoramento inteiro: só no banco local')
test.describe.configure({ mode: 'serial' })

const db = () => banco()
const SIS = () => urlDaPlataforma('sistema')
const TODOS = ['app', 'sistema', 'suporte', 'site', 'banco', 'login', 'arquivos', 'tempo-real', 'uazapi', 'meta', 'asaas', 'openai', 'resend']
const medidas = (x: Record<string, { ok?: boolean; ms?: number; erro?: string }> = {}) => TODOS.map(servico => ({ servico, ok: true, ms: 200, ...x[servico] }))
const objeto = (l: ReturnType<typeof medidas>) => Object.fromEntries(l.map(({ servico, ...m }) => [servico, m]))
const ha = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const CAIU = { site: { ok: false, ms: 0, erro: 'respondeu 502' } }

let gerente: AtendenteDeTeste
let tarefasDeAntes: string[] = []
const comeco = ha(60 * 24 * 40)

async function limpar() {
  for (const [tabela, coluna] of [['platform_infra_rodadas', 'em'], ['platform_infra_quedas', 'desde']] as const) {
    const { error } = await db().from(tabela).delete().gte(coluna, comeco)
    expect(error).toBeNull()
  }
}
const postar = (p: Page, corpo: unknown, segredo = process.env.CRON_SECRET) =>
  p.request.post(`${SIS()}/api/cron/infra`, { data: corpo as object, headers: segredo ? { authorization: `Bearer ${segredo}` } : {} })
const rodadaDe = async (min: number, x = {}) => {
  const { error } = await db().from('platform_infra_rodadas').insert({ em: ha(min), avisa: true, medidas: objeto(medidas(x)) })
  expect(error).toBeNull()
}
const quedas = async () => (await db().from('platform_infra_quedas').select('id, servico, ate, avisada_em, volta_avisada_em').order('desde')).data ?? []
async function comoGerente(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: gerente.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(240_000)
  gerente = await criarAtendente(`inge${Date.now().toString(36)}`, { papel: 'GERENTE' })
  tarefasDeAntes = ((await db().from('platform_infra_tarefas').select('job')).data ?? []).map(t => t.job as string)
  await limpar()
})
test.afterAll(async () => {
  await limpar()
  const { data } = await db().from('platform_infra_tarefas').select('job')
  const novas = (data ?? []).map(t => t.job as string).filter(j => !tarefasDeAntes.includes(j))
  if (novas.length) await db().from('platform_infra_tarefas').delete().in('job', novas)
  await gerente?.limpar()
})

test('a rota recusa sem o segredo e recusa o corpo malformado', async ({ page }) => {
  const corpo = { medidas: medidas(), avisa: true }
  expect((await postar(page, corpo, '')).status()).toBe(401)
  expect((await postar(page, corpo, 'errado')).status()).toBe(401)
  expect((await postar(page, { medidas: [{ servico: 'inventado', ok: true, ms: 1 }], avisa: true })).status()).toBe(400)
  expect((await postar(page, {})).status()).toBe(400)
  expect((await db().from('platform_infra_rodadas').select('em')).data).toEqual([])
})

test('a primeira falha é instável; a segunda seguida abre a queda e pede o aviso uma vez', async ({ page, browser }) => {
  const uma = await postar(page, { medidas: medidas(CAIU), avisa: true })
  expect(uma.status()).toBe(200)
  expect((await uma.json()).aviso).toBeNull()
  // De novo, segundos depois (a repetição do script): ainda é a mesma falha.
  expect((await (await postar(page, { medidas: medidas(CAIU), avisa: true })).json()).aviso).toBeNull()
  expect(await quedas()).toEqual([])
  await comoGerente(browser, async p => {
    await p.goto(`${SIS()}/infra`)
    await expect(p.locator('[data-servico="site"]')).toContainText('instável')
  })

  await limpar()
  await rodadaDe(5, CAIU)
  const { aviso } = await (await postar(page, { medidas: medidas(CAIU), avisa: true })).json()
  expect(aviso.assunto).toBe('Caiu: Site')
  expect(aviso.texto).toContain('respondeu 502')
  expect(aviso.texto).toContain('/infra')
  expect((await postar(page, { avisados: aviso.marcar })).status()).toBe(200)
  expect((await (await postar(page, { medidas: medidas(CAIU), avisa: true })).json()).aviso).toBeNull()
  expect(await quedas()).toHaveLength(1)
})

test('a aba e o Início mostram a queda, e o Gerente vê', async ({ browser }) => {
  await comoGerente(browser, async p => {
    await p.goto(`${SIS()}/infra`)
    await expect(p.getByRole('heading', { name: 'Infra', level: 1 })).toBeVisible()
    await expect(p.locator('[data-infra="geral"]')).toContainText('Site fora do ar')
    await expect(p.locator('[data-servico="site"]')).toContainText('fora do ar')
    await expect(p.locator('[data-servico="banco"]')).toContainText('funcionando')
    await expect(p.locator('[data-servico="banco"]')).toContainText('100%')
    await expect(p.locator('[data-servico="tarefas"]')).toContainText('em dia')
    await expect(p.locator('[data-queda]')).toHaveCount(1)
    await expect(p.locator('[data-queda]')).toContainText('Site')
    await p.goto(SIS())
    await expect(p.locator('[data-saude="infra"]')).toContainText('Site fora do ar')
  })
})

test('a volta fecha a queda e pede o aviso da volta', async ({ page }) => {
  const { aviso } = await (await postar(page, { medidas: medidas(), avisa: true })).json()
  expect(aviso.assunto).toBe('Voltou: Site')
  expect((await postar(page, { avisados: aviso.marcar })).status()).toBe(200)
  const [q] = await quedas()
  expect(q!.ate).not.toBeNull()
  expect(q!.volta_avisada_em).not.toBeNull()
  expect((await (await postar(page, { medidas: medidas(), avisa: true })).json()).aviso).toBeNull()
})

test('mais de 15 minutos sem conferência viram uma queda com o período', async ({ page, browser }) => {
  await limpar()
  await rodadaDe(40)
  await comoGerente(browser, async p => {
    await p.goto(`${SIS()}/infra`)
    await expect(p.locator('[data-infra="geral"]')).toContainText('Sem conferência há 40 min')
    // O último resultado não vale mais: nenhum serviço aparece como funcionando.
    await expect(p.locator('[data-servico="banco"]')).toContainText('sem conferir')
  })
  const { aviso } = await (await postar(page, { medidas: medidas(), avisa: true })).json()
  expect(aviso.texto).toContain('A conferência ficou parada')
  expect((await quedas()).map(q => q.servico)).toEqual(['conferencia'])
})

test('sem ter como avisar, a rodada entra, a tela diz, e nada fica como avisado', async ({ page, browser }) => {
  await limpar()
  await rodadaDe(5, CAIU)
  expect((await (await postar(page, { medidas: medidas(CAIU), avisa: false })).json()).aviso).toBeNull()
  const [q] = await quedas()
  expect(q!.avisada_em).toBeNull()
  await comoGerente(browser, async p => {
    await p.goto(`${SIS()}/infra`)
    await expect(p.getByText('Aviso por e-mail desligado')).toBeVisible()
  })
})

test('a tarefa que falha e passa do limite aparece atrasada', async ({ page, browser }) => {
  await limpar()
  expect((await postar(page, { tarefas: [{ job: 'fidelidade', ok: true, ms: 120 }, { job: 'inventada', ok: true, ms: 1 }] })).status()).toBe(200)
  expect((await db().from('platform_infra_tarefas').select('job').eq('job', 'inventada')).data).toEqual([])
  await db().from('platform_infra_tarefas').update({ ultimo_ok_em: ha(200) }).eq('job', 'fidelidade')
  expect((await postar(page, { tarefas: [{ job: 'fidelidade', ok: false, ms: 90 }] })).status()).toBe(200)
  const { data } = await db().from('platform_infra_tarefas').select('ok, ultimo_ok_em').eq('job', 'fidelidade').single()
  expect(data!.ok).toBe(false)
  expect(Date.parse(data!.ultimo_ok_em)).toBeLessThan(Date.now() - 190 * 60_000)

  expect((await postar(page, { medidas: medidas(), avisa: true })).status()).toBe(200)
  await comoGerente(browser, async p => {
    await p.goto(`${SIS()}/infra`)
    const linha = p.locator('[data-servico="tarefas"]')
    await expect(linha).toContainText('atrasada')
    await linha.locator('summary').click()
    await expect(p.locator('[data-tarefa="fidelidade"]')).toContainText('há 3 h')
  })
})

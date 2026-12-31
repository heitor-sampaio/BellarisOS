import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * O Início é o painel do estado do sistema (o Heitor, 31/12/2026: "um dashboard de
 * resumo geral"), e a página da rede junta o que se sabe dela em abas (28/12/2026).
 */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')
const marca = Date.now().toString(36)
const db = () => banco()
const diaEmSP = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const NOTA = `Combinei de ligar hoje ${marca}`

let admin: AtendenteDeTeste
let gerente: AtendenteDeTeste
let outra: OutraRede
let dona: MembroDeTeste
let nome = ''
let nomeDaDona = ''

test.beforeAll(async () => {
  test.setTimeout(600_000)
  admin = await criarAtendente(`inad${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`inge${marca}`, { papel: 'GERENTE' })
  outra = await criarOutraRede(`in${marca}`)
  dona = await criarMembro(`indona${marca}`, { tenant: outra.tenantId, donoDaRede: true, permissoes: [] })
  const fim = diaEmSP(new Date(Date.now() + 3 * 86_400_000))
  const { data, error } = await db().from('tenants')
    .update({ plan_status: 'trial', trial_ends_at: `${fim}T23:59:59-03:00` }).eq('id', outra.tenantId)
    .select('name').single<{ name: string }>()
  expect(error).toBeNull()
  nome = data!.name
  nomeDaDona = (await db().from('users').select('name').eq('id', dona.userId).single<{ name: string }>()).data!.name
  for (const [tabela, linhas] of [
    ['platform_trial_notes', { tenant_id: outra.tenantId, staff_id: admin.staffId, nota: NOTA, proximo_contato: diaEmSP(new Date()) }],
    ['platform_emails_do_teste', [1, 2].map(numero => ({ tenant_id: outra.tenantId, numero, situacao: 'enviado', enviado_em: new Date().toISOString() }))],
  ] as const) expect((await db().from(tabela).insert(linhas as never)).error, tabela).toBeNull()
})

test.afterAll(async () => {
  if (dona) await dona.limpar()
  if (outra) {
    for (const t of ['platform_audit_log', 'platform_trial_notes', 'platform_emails_do_teste']) await db().from(t).delete().eq('tenant_id', outra.tenantId)
    await outra.limpar()
  }
  for (const a of [admin, gerente]) if (a) await a.limpar()
})

async function com(browser: Browser, quem: AtendenteDeTeste, fn: (p: Page) => Promise<void>, width = 1366) {
  const c = await browser.newContext({ storageState: quem.estado, viewport: { width, height: 850 } })
  try { await fn(await c.newPage()) } finally { await c.close() }
}
const abas = (p: Page) => p.getByRole('navigation', { name: 'Abas da rede' })

test('o Início abre pelos números, e a atenção abre as redes de cada motivo', async ({ browser }) => {
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/?teste=1&grupo=${encodeURIComponent(nome.replace('[e2e] ', ''))}`)
    const motivo = (m: string) => p.locator(`[data-motivo="${m}"]`)
    for (const [m, titulo, texto] of [
      ['contato', '1 contato para hoje', 'Contato combinado para hoje'],
      ['teste-acabando', '1 teste acabando', 'Teste termina em 3 dias'],
    ] as const) {
      await expect(motivo(m).locator('summary')).toContainText(titulo)
      await expect(motivo(m).getByRole('link', { name: nome })).toBeHidden()
      await motivo(m).locator('summary').click()
      await expect(motivo(m).getByRole('link', { name: nome })).toHaveAttribute('href', `/redes/${outra.tenantId}`)
      await expect(motivo(m)).toContainText(texto)
    }
    await expect(motivo('fatura')).toContainText('0 redes com fatura vencida')
    const kpis = p.locator('.sistema-kpis [data-kpi]')
    expect(await kpis.evaluateAll(l => l.map(k => k.getAttribute('data-kpi')))).toEqual(['mrr', 'em-teste', 'cadastros', 'acessaram'])
    expect((await kpis.first().boundingBox())!.y).toBeLessThan((await motivo('contato').boundingBox())!.y)
    for (const s of ['emails', 'whatsapp', 'webhooks', 'custos']) await expect(p.locator(`[data-saude="${s}"]`), s).toBeVisible()
    await expect(p.locator('[data-etapa-do-funil]')).toHaveCount(4)
    for (const k of ['recebido', 'custos', 'resultado']) await expect(p.locator(`[data-dinheiro="${k}"]`), k).toBeVisible()

    // Os outros quatro números moram na Receita.
    await p.goto(`${SIS()}/relatorios`)
    for (const k of ['em-dia', 'suspensas', 'novas', 'canceladas']) await expect(p.locator(`[data-kpi="${k}"]`), k).toBeVisible()
  })
})

test('a página da rede: o resumo no topo e as quatro abas', async ({ browser }) => {
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/redes/${outra.tenantId}`)
    await expect(p.locator('[data-resumo-da-rede]')).toContainText(/Próximo vencimento\s*teste até/)
    await expect(abas(p).getByRole('link')).toHaveText(['Assinatura', 'Contato', 'Equipe', 'Registro'])
    await expect(p.getByRole('region', { name: 'Assinatura' })).toBeVisible()

    await abas(p).getByRole('link', { name: 'Contato' }).click()
    await expect(p.getByText(NOTA)).toBeVisible()
    await expect(p.locator('[data-emails-do-teste]')).toContainText('2 de 7')
    await expect(p.getByRole('region', { name: 'Assinatura' })).toHaveCount(0)
    await p.getByLabel('Anotação').fill(`Segunda nota ${marca}`)
    await p.getByRole('button', { name: 'Salvar anotação' }).click()
    await expect(p.getByRole('list', { name: 'Anotações' })).toContainText(`Segunda nota ${marca}`, { timeout: 15_000 })
    // Salvou, o campo volta vazio: a próxima nota não sai repetida.
    await expect(p.getByLabel('Anotação')).toHaveValue('')

    await abas(p).getByRole('link', { name: 'Equipe' }).click()
    await expect(p.getByRole('table', { name: 'Equipe' })).toContainText(nomeDaDona)
    await abas(p).getByRole('link', { name: 'Registro' }).click()
    await expect(p.getByText('Abriu o painel da rede').first()).toBeVisible()
  })
})

test('a rede que não está em teste também tem o Contato, e o GERENTE só lê', async ({ browser }) => {
  const { error } = await db().from('tenants').update({ plan_status: 'active', trial_ends_at: '2020-01-01T00:00:00Z' }).eq('id', outra.tenantId)
  expect(error).toBeNull()
  await com(browser, gerente, async p => {
    await p.goto(`${SIS()}/redes/${outra.tenantId}?aba=contato`)
    await expect(p.getByText(NOTA)).toBeVisible()
    await expect(p.getByRole('button', { name: 'Salvar anotação' })).toBeDisabled()
    await expect(p.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0)
  })
})

test('no celular, nada sai da tela', async ({ browser }) => {
  await com(browser, admin, async p => {
    for (const rota of ['/', `/redes/${outra.tenantId}`, `/redes/${outra.tenantId}?aba=contato`, `/redes/${outra.tenantId}?aba=equipe`]) {
      await p.goto(`${SIS()}${rota}`)
      await expect(p.locator('h1')).toBeVisible()
      expect(await p.evaluate(() => document.documentElement.scrollWidth), rota).toBeLessThanOrEqual(390)
    }
  }, 390)
})

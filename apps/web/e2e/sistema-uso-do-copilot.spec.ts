import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { adiarRede, apagarRedeDeTeste, limpezaAdiada } from './apoio/limpeza-adiada'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { redeDoCopilot, comSessao, TODAS, type RedeDoCopilot } from './apoio/copilot'
import { subirOpenaiFalsa, type OpenaiFalsa } from './apoio/openai-falsa'

/**
 * O USO DO COPILOT de todas as redes, no sistema (pedido do Heitor,
 * 2026-10-08): o mês escolhido, da rede que mais gasta para a que menos, com
 * pedidos, tokens, a cota e o custo estimado (US$, e R$ pela cotação); e o
 * histórico dos últimos meses. O ADMIN e o GERENTE veem.
 *
 * O uso entra direto no banco (`copilot_uso_mensal`), como a clínica grava.
 */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
test.describe.configure({ mode: 'serial' })

const SIS = () => urlDaPlataforma('sistema')
const marca = Date.now().toString(36)
const db = () => banco()
let admin: AtendenteDeTeste
let gerente: AtendenteDeTeste
let a: RedeDoCopilot
let b: RedeDoCopilot
let falsa: OpenaiFalsa

function mes(deslocamento = 0): string {
  const [ano, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' })
    .format(new Date()).split('-').map(Number)
  const d = new Date(Date.UTC(ano!, m! - 1 + deslocamento, 1))
  return d.toISOString().slice(0, 10)
}

test.beforeAll(async () => {
  test.setTimeout(300_000)
  falsa = await subirOpenaiFalsa()
  // A OpenAI cobrou US$ 1,20 neste mês. Antes da primeira tela: o sistema
  // guarda o custo real por 1 h.
  // A admin key é da ORGANIZAÇÃO: o custo de outro projeto da mesma conta não
  // entra (o filtro por OPENAI_PROJECT_ID).
  falsa.custos = [
    { dia: `${mes().slice(0, 8)}01`, usd: 0.7, projeto: 'proj_e2e_bellaris' },
    { dia: new Date().toISOString().slice(0, 10), usd: 0.5, projeto: 'proj_e2e_bellaris' },
    { dia: new Date().toISOString().slice(0, 10), usd: 9.99, projeto: 'proj_outro_projeto' },
  ]
  admin = await criarAtendente(`ucad${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`ucge${marca}`, { papel: 'GERENTE' })
  a = await redeDoCopilot(`uA${marca}`)
  b = await redeDoCopilot(`uB${marca}`)
  await a.plano(TODAS, 1_000_000)
  await b.plano(TODAS, null)
  const { error } = await db().from('copilot_uso_mensal').insert([
    { tenant_id: a.outra.tenantId, mes: mes(), tokens: 400_000, pedidos: 80, custo_usd: 0.5 },
    { tenant_id: b.outra.tenantId, mes: mes(), tokens: 120_000, pedidos: 30, custo_usd: 0.1 },
    { tenant_id: a.outra.tenantId, mes: mes(-1), tokens: 50_000, pedidos: 9, custo_usd: 0.02 },
  ])
  expect(error, 'gravar o uso de teste').toBeNull()
})
test.afterAll(async () => {
  await db().from('copilot_uso_mensal').delete().in('tenant_id', [a?.outra.tenantId, b?.outra.tenantId].filter(Boolean) as string[])
  await a?.limpar()
  await b?.limpar()
  await admin?.limpar()
  await gerente?.limpar()
  await falsa?.fechar()
})

test('o ADMIN vê o mês: da rede que mais gasta para a que menos, com a cota e o custo', async ({ browser }) => {
  await comSessao(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/`)
    await p.getByRole('link', { name: 'Financeiro', exact: true }).click()
    await p.getByRole('link', { name: 'Copilot', exact: true }).click()
    await expect(p.getByRole('heading', { name: 'Uso do Copilot' })).toBeVisible()
    // As redes de teste só com o filtro, como na lista de redes.
    await p.goto(`${SIS()}/copilot?teste=1`)
    const linhas = p.locator('[data-uso-por-rede] tbody tr', { hasText: marca })
    await expect(linhas).toHaveCount(2)
    await expect(linhas.nth(0)).toContainText(`uA${marca}`)
    await expect(linhas.nth(0)).toContainText('400.000')
    await expect(linhas.nth(0)).toContainText('40%')
    await expect(linhas.nth(0)).toContainText('US$ 0,50')
    await expect(linhas.nth(1)).toContainText(`uB${marca}`)
    await expect(linhas.nth(1)).toContainText('sem limite')
    await expect(linhas.nth(1)).toContainText('US$ 0,10')
    // O histórico dos últimos meses.
    await expect(p.locator('[data-historico-do-copilot]')).toBeVisible()
  })
})

test('o mês anterior pelo seletor', async ({ browser }) => {
  await comSessao(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/copilot?teste=1&mes=${mes(-1)}`)
    const linhas = p.locator('[data-uso-por-rede] tbody tr', { hasText: marca })
    await expect(linhas.filter({ hasText: `uA${marca}` })).toContainText('50.000')
    await expect(linhas.filter({ hasText: `uB${marca}` })).not.toContainText('120.000')
  })
})

test('o GERENTE também vê (é leitura)', async ({ browser }) => {
  await comSessao(browser, gerente.estado, async p => {
    await p.goto(`${SIS()}/copilot?teste=1`)
    await expect(p.getByRole('heading', { name: 'Uso do Copilot' })).toBeVisible()
    await expect(p.locator('[data-uso-por-rede] tbody tr', { hasText: `uA${marca}` })).toBeVisible()
  })
})

test('o custo REAL da OpenAI no mês, e o rateio dele por rede (na proporção do estimado)', async ({ browser }) => {
  await comSessao(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/copilot?teste=1`)
    const real = p.locator('[data-custo-real]')
    await expect(real).toContainText('US$ 1,20')
    const linha = (m: string) => p.locator('[data-uso-por-rede] tbody tr', { hasText: m })
    const valor = async (m: string) => {
      // O valor sem arredondar (o texto mostra 2 casas).
      return Number(await linha(m).locator('[data-custo-rateado]').getAttribute('data-custo-rateado'))
    }
    // A estimou US$ 0,50 e B US$ 0,10: o real se divide 5 para 1 entre os dois.
    const [va, vb] = [await valor(`uA${marca}`), await valor(`uB${marca}`)]
    expect(vb).toBeGreaterThan(0)
    expect(va / vb).toBeCloseTo(5, 3)
  })
  expect(falsa.pedidos.some(x => x.caminho.endsWith('/organization/costs') && x.autorizacao === 'Bearer e2e-chave-admin-da-openai-falsa')).toBe(true)
})

// O Heitor, 28/12: "pode esconder as simulações" (era "não tira as redes de teste
// em nada", 02/12). A [sim] só aparece com "Mostrar simulações", e os cartões e o
// histórico (das redes) não a contam. O custo real e o estimado de "todas as
// redes" são a fatura da OpenAI, que ela também gastou: continuam com ela.
test('a rede [sim] só aparece com "Mostrar simulações", e fica fora dos tokens, das redes que usaram e do histórico', async ({ browser }) => {
  const cartao = (p: Page, rotulo: string) => p.locator('.sistema-kpi', { has: p.getByText(rotulo, { exact: true }) })
  const numeros = async (p: Page) => ({
    tokens: await cartao(p, 'Tokens no mês').textContent(),
    usaram: await cartao(p, 'Redes que usaram').textContent(),
    sub: await p.locator('.suporte-sub').textContent(),
    historico: await p.locator('[data-historico-do-copilot] tbody tr[aria-current="true"]').textContent(),
  })
  let antes: Awaited<ReturnType<typeof numeros>> | null = null
  await comSessao(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/copilot`)
    await expect(p.getByRole('heading', { name: 'Uso do Copilot' })).toBeVisible()
    antes = await numeros(p)
  })
  const { data, error } = await db().from('tenants').insert({
    name: `[sim] Copilot ${marca}`, slug: `e2e-sim-uc-${marca}`, email: `e2e-sim-uc-${marca}@bellaris.invalid`,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const sim = data!.id
  try {
    const uso = await db().from('copilot_uso_mensal')
      .insert({ tenant_id: sim, mes: mes(), tokens: 7_777_777, pedidos: 77, custo_usd: 0.77 })
    expect(uso.error).toBeNull()
    await comSessao(browser, admin.estado, async p => {
      const daSim = p.locator('[data-uso-por-rede] tbody tr', { hasText: `[sim] Copilot ${marca}` })
      await p.goto(`${SIS()}/copilot`)
      expect(await numeros(p)).toEqual(antes)
      await expect(daSim).toHaveCount(0)
      await p.getByRole('link', { name: 'Mostrar simulações' }).click()
      await expect(daSim).toContainText('7.777.777')
      expect(await numeros(p)).toEqual(antes)
    })
  } finally {
    await db().from('copilot_uso_mensal').delete().eq('tenant_id', sim)
    // A limpeza do apoio nunca apaga [sim]: renomeia antes.
    await db().from('tenants').update({ name: `[e2e] Copilot ${marca}` }).eq('id', sim)
    if (limpezaAdiada()) adiarRede(sim)
    else for (const f of await apagarRedeDeTeste(sim)) console.warn(`[e2e] não apagou ${f.o_que}: ${f.erro}`)
  }
})

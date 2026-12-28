import { test, expect, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco } from './apoio/banco'
import { chamarAcao } from './apoio/acao-direta'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * A aba Custos do sistema (desenho de 2026-12-26; o Heitor: "temos como ter os
 * custos da infra toda?"): o consumo que o serviço Custos Cron entrega, os
 * valores digitados pelo ADMIN e o total do mês. O GERENTE só vê.
 *
 * O mês é o mais antigo da tela: ela é da plataforma inteira, e os recentes têm
 * o custo do Copilot dos outros testes. A limpeza apaga só o que é deste teste
 * (o atendente e o ciclo dele), nunca por mês ou por nome de serviço.
 */
test.skip(!plataformaNoAr(), 'a aba mora no app do sistema: só contra o build')
test.describe.configure({ mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
const SIS = () => urlDaPlataforma('sistema')
const DOMINIO = `[e2e] Domínio ${marca}`

const [ANO, MES] = (() => {
  const [a, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date()).split('-').map(Number)
  const d = new Date(Date.UTC(a!, m! - 12, 1))
  return [d.getUTCFullYear(), d.getUTCMonth()]
})()
const mes = new Date(Date.UTC(ANO, MES, 1)).toISOString().slice(0, 10)
// Milissegundo próprio: o ciclo é a chave da linha.
const inicio = new Date(Date.UTC(ANO, MES - 1, 27, 14, 29, 59, Date.now() % 1000)).toISOString()
const fim = new Date(Date.UTC(ANO, MES, 27, 14, 29, 59, Date.now() % 1000)).toISOString()
/** Consumo de US$ 6 do BellarisOS numa conta de US$ 12, com fatura de US$ 11,00: a parte é US$ 5,50. */
const ciclo = (x = {}) => ({ inicio, fim, fechado: true, projeto: { NETWORK_TX_GB: 120 }, conta: { NETWORK_TX_GB: 240 }, faturaCentavos: 1100, ...x })

let admin: AtendenteDeTeste
let gerente: AtendenteDeTeste

test.beforeAll(async () => {
  test.setTimeout(240_000)
  admin = await criarAtendente(`cuad${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`cuge${marca}`, { papel: 'GERENTE' })
})
test.afterAll(async () => {
  const falhas: string[] = []
  const a = await db().from('platform_custos').delete().in('staff_id', [admin, gerente].flatMap(x => x ? [x.staffId] : []))
  if (a.error) falhas.push(a.error.message)
  const b = await db().from('platform_custos_railway').delete().eq('ciclo_inicio', inicio)
  if (b.error) falhas.push(b.error.message)
  for (const x of [gerente, admin]) if (x) await x.limpar()
  expect(falhas).toEqual([])
})

async function com(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const tabela = (p: Page) => p.getByRole('table', { name: 'Custos do mês' })
const linha = (p: Page, servico: string) => tabela(p).getByRole('row').filter({ hasText: servico })
const total = (p: Page) => p.locator('[data-kpi="total"]')
const entregar = (p: Page, corpo: unknown, segredo = process.env.CRON_SECRET) =>
  p.request.post(`${SIS()}/api/cron/custos-railway`, { data: corpo as object, headers: segredo ? { authorization: `Bearer ${segredo}` } : {} })

test('a rota da Railway recusa sem o segredo e recusa o corpo malformado', async ({ page }) => {
  expect((await entregar(page, { ciclos: [ciclo()] }, '')).status()).toBe(401)
  expect((await entregar(page, { ciclos: [ciclo()] }, 'errado')).status()).toBe(401)
  expect((await entregar(page, { ciclos: [ciclo({ projeto: { NETWORK_TX_GB: -1 } })] })).status()).toBe(400)
  const { data } = await db().from('platform_custos_railway').select('ciclo_inicio').eq('ciclo_inicio', inicio)
  expect(data).toEqual([])
})

test('a leitura entra uma vez por ciclo, e a repetida atualiza a mesma linha', async ({ page }) => {
  expect((await entregar(page, { ciclos: [ciclo({ faturaCentavos: null })] })).status()).toBe(200)
  expect((await entregar(page, { ciclos: [ciclo()] })).status()).toBe(200)
  // A fatura que some da resposta não desfaz a que já entrou.
  expect((await entregar(page, { ciclos: [ciclo({ faturaCentavos: null })] })).status()).toBe(200)
  const { data } = await db().from('platform_custos_railway').select('usd, origem').eq('ciclo_inicio', inicio)
  expect(data).toEqual([{ usd: 5.5, origem: 'fatura' }])
})

test('o ADMIN vê a Railway lida e o que falta', async ({ browser }) => {
  await com(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/`)
    await p.getByRole('link', { name: 'Financeiro', exact: true }).click()
    await p.getByRole('link', { name: 'Custos', exact: true }).click()
    await expect(p.getByRole('heading', { name: 'Custos', exact: true, level: 1 })).toBeVisible()
    await p.goto(`${SIS()}/custos?mes=${mes}`)
    await expect(linha(p, 'Railway')).toContainText('US$ 5,50')
    await expect(linha(p, 'Railway')).toContainText('fatura')
    await expect(linha(p, 'Supabase')).toContainText('—')
    await expect(total(p)).toContainText('US$ 5,50')
    await expect(total(p)).toContainText('o Supabase')
  })
})

test('o ADMIN lança em real, o total soma pela cotação; o repetido é recusado', async ({ browser }) => {
  await com(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/custos?mes=${mes}`)
    const lancar = async (valor: string) => {
      await p.getByRole('button', { name: 'Lançar custo' }).click()
      const janela = p.getByRole('dialog', { name: 'Lançar custo' })
      await janela.getByLabel('Serviço').selectOption('outro')
      await janela.getByLabel('Nome do serviço').fill(DOMINIO)
      await janela.getByRole('button', { name: 'R$', exact: true }).click()
      await janela.getByLabel('Valor').fill(valor)
      await janela.getByRole('button', { name: 'Lançar', exact: true }).click()
      return janela
    }
    await expect(await lancar('55,00')).toBeHidden()
    const { data } = await db().from('platform_custos').select('mes, centavos, moeda').eq('servico', DOMINIO)
    expect(data).toEqual([{ mes, centavos: 5500, moeda: 'BRL' }])
    await expect(linha(p, DOMINIO)).toContainText('R$ 55,00')
    const somado = Number(await total(p).getAttribute('data-usd'))
    const doDominio = Number(await linha(p, DOMINIO).getAttribute('data-usd'))
    expect(doDominio).toBeGreaterThan(0)
    expect(somado).toBeCloseTo(5.5 + doDominio, 4)
    const janela = await lancar('10')
    await expect(janela.getByRole('alert')).toContainText('Já há um valor')
  })
})

test('o digitado vale sobre a leitura da Railway, e apagar devolve a leitura', async ({ browser }) => {
  await com(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/custos?mes=${mes}`)
    await p.getByRole('button', { name: 'Lançar custo' }).click()
    const nova = p.getByRole('dialog', { name: 'Lançar custo' })
    await nova.getByLabel('Serviço').selectOption('Railway')
    await nova.getByLabel('Valor').fill('10.86')
    await nova.getByRole('button', { name: 'Lançar', exact: true }).click()
    await expect(linha(p, 'Railway')).toContainText('US$ 10,86')
    await expect(linha(p, 'Railway')).toContainText('digitado')

    await linha(p, 'Railway').getByRole('button', { name: 'Editar' }).click()
    const edicao = p.getByRole('dialog', { name: 'Editar Railway' })
    await expect(edicao.getByLabel('Valor')).toHaveValue('10,86')
    await edicao.getByLabel('Valor').fill('7,00')
    await edicao.getByRole('button', { name: 'Salvar' }).click()
    await expect(linha(p, 'Railway')).toContainText('US$ 7,00')

    await linha(p, 'Railway').getByRole('button', { name: 'Apagar' }).click()
    await linha(p, 'Railway').getByRole('button', { name: 'Apagar custo' }).click()
    await expect(linha(p, 'Railway')).toContainText('US$ 5,50')
  })
  const { data } = await db().from('platform_audit_log').select('kind').eq('staff_id', admin.staffId).like('kind', 'custo.%')
  expect((data ?? []).map(d => d.kind).sort()).toEqual(['custo.apagado', 'custo.editado', 'custo.lancado', 'custo.lancado'])
})

test('o GERENTE vê, com os botões travados, e a action direta o recusa', async ({ browser }) => {
  const { data: antes } = await db().from('platform_custos').select('id, centavos').eq('servico', DOMINIO).single()
  await com(browser, gerente.estado, async p => {
    await p.goto(`${SIS()}/custos?mes=${mes}`)
    await expect(linha(p, DOMINIO)).toContainText('R$ 55,00')
    await expect(p.getByRole('button', { name: 'Lançar custo' })).toBeDisabled()
    await expect(linha(p, DOMINIO).getByRole('button', { name: 'Editar' })).toBeDisabled()
    for (const [funcao, args] of [['apagarCusto', [antes!.id]], ['editarCusto', [{ id: antes!.id, valor: '1', moeda: 'BRL' }]],
      ['lancarCusto', [{ mes, servico: 'Railway', valor: '1', moeda: 'USD' }]]] as const) {
      const r = await chamarAcao(p, 'actions/custos.ts', funcao, `${SIS()}/custos`, [...args])
      expect(r.texto, funcao).not.toContain('"ok":true')
    }
  })
  const { data: depois } = await db().from('platform_custos').select('id, centavos').eq('servico', DOMINIO).single()
  expect(depois).toEqual(antes)
  const { data: railway } = await db().from('platform_custos').select('id').eq('mes', mes).eq('servico', 'Railway')
  expect(railway).toEqual([])
  // O controle: a mesma chamada, pelo ADMIN, apaga.
  await com(browser, admin.estado, async p => {
    await p.goto(`${SIS()}/custos?mes=${mes}`)
    const r = await chamarAcao(p, 'actions/custos.ts', 'apagarCusto', `${SIS()}/custos`, [antes!.id])
    expect(r.texto).toContain('"ok":true')
  })
})

test('pela chave pública ninguém lê nem grava as tabelas', async () => {
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  for (const t of ['platform_custos', 'platform_custos_railway']) {
    const lido = await anon.from(t).select('*').limit(1)
    expect(lido.error, t).not.toBeNull()
  }
  const gravado = await anon.from('platform_custos').insert({ mes, servico: 'x invasor', centavos: 1, moeda: 'USD' })
  expect(gravado.error).not.toBeNull()
})

test('a entrega da Railway anota o tamanho do servidor do Supabase no dia, e a chave pública não alcança nem a tabela nem a função', async ({ page }) => {
  const dia = new Date().toISOString().slice(0, 10)
  const antes = Date.now()
  expect((await entregar(page, { ciclos: [ciclo()] })).status()).toBe(200)
  const { data } = await db().from('platform_custos_servidor').select('conexoes, lido_em').gte('dia', dia)
  expect(data?.length).toBeGreaterThan(0)
  expect(data![0]!.conexoes).toBeGreaterThan(0)
  expect(Date.parse(data![0]!.lido_em)).toBeGreaterThan(antes - 60_000)
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  expect((await anon.from('platform_custos_servidor').select('*').limit(1)).error).not.toBeNull()
  expect((await anon.rpc('custos_anotar_servidor')).error).not.toBeNull()
})

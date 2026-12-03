import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D1 da 66ª simulação (plataforma:CG-17). Quem tem os Cargos em Ver abria a aba
 * Cargos e lia só "Esta configuração é só da Admin da rede.", sem a lista dos
 * cargos nem a matriz; a aba Fichas em Ver, o mesmo.
 *
 * A regra é a fala do Heitor de 25/11, "8 - a": "o nível passa a se chamar
 * 'Ver': a pessoa abre a aba e lê, como já acontece". Mudar continua só da
 * Admin da rede (o Heitor, 18/11: "Configuração da rede toda só pela conta
 * admin"): quem só lê vê a lista e a matriz sem botão de mudar, e o aviso de
 * quem muda continua em cima. A Admin da rede é o controle.
 */

const marca = `cf${Date.now().toString(36)}`
const db = () => banco()
const FICHA = `${PREFIXO} Peeling ${marca}`
let rede: OutraRede
let leitora: MembroDeTeste
let daUnidade: MembroDeTeste
let dona: MembroDeTeste
let ficha = ''
test.describe.configure({ timeout: 180_000 })

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(240_000)
  rede = await criarOutraRede(marca)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  // "A rede inteira", com os Cargos e as Fichas em Ver e mais nada.
  leitora = await criarMembro(`l${marca}`, {
    tenant: rede.tenantId, branchId: null, rotulo: 'Lê cargos e fichas',
    permissoes: [{ modulo: 'roles', nivel: 'VIEW' }, { modulo: 'forms', nivel: 'VIEW' }],
  })
  // UMA unidade só, com as Fichas em Ver e mais nada (a sobra da D1: a ficha de saúde).
  daUnidade = await criarMembro(`u${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Lê fichas da unidade',
    permissoes: [{ modulo: 'forms', nivel: 'VIEW' }],
  })
  dona = await criarMembro(`d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  const r = await db().from('forms').insert({
    tenant_id: rede.tenantId, name: FICHA, is_active: true, tipo: 'PROCEDIMENTO',
    schema: { rows: [{ id: 'r1', fields: [{ id: 'regiao', type: 'text', label: 'Região tratada' }] }] },
  }).select('id').single<{ id: string }>()
  expect(r.error).toBeNull()
  ficha = r.data!.id
})

test.afterAll(async () => {
  if (ficha) await db().from('forms').delete().eq('id', ficha)
  await leitora?.limpar(); await daUnidade?.limpar(); await dona?.limpar(); await rede?.limpar()
})

test('D1 da 66ª: os Cargos em Ver abrem a lista e a matriz, só para ler', async ({ browser }) => {
  await como(browser, leitora, async p => {
    await p.goto('/admin/settings?tab=permissions')
    // O aviso de quem muda continua (a action segue recusando).
    await expect(p.locator('[data-config-da-rede]')).toContainText('Esta configuração é só da Admin da rede')
    // A lista dos cargos da rede, com o dela.
    await expect(p.locator('[data-cargo]').filter({ hasText: 'Lê cargos e fichas' })).toBeVisible()
    await expect(p.locator('[data-cargo]').filter({ hasText: 'Acesso total à rede' })).toBeVisible()
    // A matriz do cargo escolhido, travada.
    await expect(p.locator('[data-matriz-so-leitura]')).toHaveCount(1)
    await expect(p.locator('[data-modulo="agenda"]')).toBeVisible()
    await expect(p.locator('[data-modulo="agenda"] button').first()).toBeDisabled()
    // Nenhum comando de mudar.
    await expect(p.getByRole('button', { name: 'Salvar acessos' })).toHaveCount(0)
    await expect(p.getByRole('button', { name: /^Novo$/ })).toHaveCount(0)
    await expect(p.locator('[title="Renomear"]')).toHaveCount(0)
    await expect(p.locator('[data-duplicar-cargo]')).toHaveCount(0)
    await expect(p.locator('[title="Excluir"]')).toHaveCount(0)
  })
})

test('D1 da 66ª: as Fichas em Ver abrem as fichas, cada uma com "Ver", sem criar, editar, ativar nem excluir', async ({ browser }) => {
  await como(browser, leitora, async p => {
    await p.goto('/admin/settings?tab=fichas')
    await expect(p.locator('[data-config-da-rede]')).toContainText('Esta configuração é só da Admin da rede')
    const lista = p.locator('[data-fichas-de-atendimento]')
    await expect(lista).toContainText(FICHA)
    await expect(lista.getByRole('button', { name: 'Nova ficha de atendimento' })).toHaveCount(0)
    await expect(lista.locator('[data-desativar-ficha], [data-ativar-ficha]')).toHaveCount(0)
    await expect(lista.locator('[title="Editar a ficha de atendimento"]')).toHaveCount(0)
    await expect(lista.locator('[title="Excluir a ficha de atendimento"]')).toHaveCount(0)
    // "Ver" abre a prévia da ficha, só de leitura.
    await lista.locator('[data-ver-ficha]').first().click()
    await expect(p.getByRole('dialog')).toContainText('Região tratada')
    await p.keyboard.press('Escape')
    // A ficha de saúde (a rede nasce com ela): lê-se o envio, sem salvar nem editar as perguntas.
    const saude = p.locator('[data-pre-atendimento]')
    await expect(saude).toBeVisible()
    await expect(saude.getByRole('button', { name: 'Salvar o envio' })).toHaveCount(0)
    await expect(saude.getByRole('button', { name: /Editar perguntas/ })).toHaveCount(0)
    await expect(saude.locator('input[type="checkbox"]')).toBeDisabled()
  })
})

// A sobra da D1 da 66ª (CG-17; o Heitor, 25/11, "8 - a": "a pessoa abre a aba e lê"): a ficha
// de saúde só era lida para quem era da rede (`ctx.branchId === null`); quem tem as Fichas
// em Ver de UMA unidade abria a aba Fichas sem ela. Lê-se como a de atendimento: as
// perguntas pelo "Ver perguntas", o envio travado, sem editar nem salvar.
test('as Fichas em Ver de uma unidade só leem a ficha de saúde, sem editar nem salvar', async ({ browser }) => {
  const { data: saudeDaRede, error } = await db().from('forms').select('name')
    .eq('tenant_id', rede.tenantId).eq('tipo', 'PRE_ATENDIMENTO').single<{ name: string }>()
  expect(error, 'a rede nasce com a ficha de saúde').toBeNull()
  await como(browser, daUnidade, async p => {
    await p.goto(`/e2e-un-${marca}/settings?tab=fichas`)
    await expect(p.locator('[data-config-da-rede]')).toContainText('Esta configuração é só da Admin da rede')
    const saude = p.locator('[data-pre-atendimento]')
    await expect(saude).toBeVisible()
    await expect(saude.getByRole('button', { name: 'Salvar o envio' })).toHaveCount(0)
    await expect(saude.getByRole('button', { name: /Editar perguntas/ })).toHaveCount(0)
    await expect(saude.locator('input[type="checkbox"]')).toBeDisabled()
    await saude.locator('[data-ver-perguntas]').click()
    await expect(p.getByRole('dialog')).toContainText(saudeDaRede!.name)
  })
})

test('controle: a Admin da rede tem os comandos nas duas abas', async ({ browser }) => {
  await como(browser, dona, async p => {
    await p.goto('/admin/settings?tab=permissions')
    await expect(p.locator('[data-config-da-rede]')).toHaveCount(0)
    await expect(p.locator('[data-matriz-so-leitura]')).toHaveCount(0)
    await expect(p.getByRole('button', { name: 'Salvar acessos' })).toBeVisible()
    await p.goto('/admin/settings?tab=fichas')
    const lista = p.locator('[data-fichas-de-atendimento]')
    await expect(lista.getByRole('button', { name: 'Nova ficha de atendimento' })).toBeVisible()
    await expect(lista.locator('[title="Editar a ficha de atendimento"]').first()).toBeVisible()
    await expect(lista.locator('[data-ver-ficha]')).toHaveCount(0)
  })
})

// A2 da 67ª (CG-17; R90, o Heitor, 03/12: "O menu e a busca oferecem Configurações com essas abas (a
// proposta)"): quem tem só os Cargos e as Fichas em Ver não achava Configurações no menu nem na busca
// ("Nada encontrado para Cargos"). As duas abas contam: o menu e a busca levam a elas, só para ler.
// Escrito, não rodado.
test('A2 da 67ª: o menu e a busca oferecem Configurações a quem tem Cargos e Fichas em Ver', async ({ browser }) => {
  await como(browser, leitora, async p => {
    await p.goto('/admin/dashboard')
    const configuracoes = p.locator('aside nav').getByRole('link', { name: /^Configurações$/ })
    await expect(configuracoes).toBeVisible()
    await configuracoes.click()
    // Abre nos Cargos (a primeira das duas na tela), só para ler.
    await expect(p.locator('[data-matriz-so-leitura]')).toHaveCount(1, { timeout: 20_000 })
    const campo = p.getByRole('combobox', { name: 'Busca universal' })
    await p.keyboard.press('Control+k')
    await campo.fill('cargos')
    await p.getByRole('option', { name: /Configurações → Cargos/ }).click()
    await expect(p).toHaveURL(/\/admin\/settings\?tab=permissions/, { timeout: 20_000 })
    await campo.fill('fichas')
    await expect(p.getByRole('option', { name: /Configurações → Fichas/ })).toBeVisible()
  })
  // Na unidade, só com as Fichas em Ver: o menu da unidade também oferece.
  await como(browser, daUnidade, async p => {
    await p.goto(`/e2e-un-${marca}/dashboard`)
    await expect(p.locator('aside nav').getByRole('link', { name: /^Configurações$/ })).toBeVisible()
  })
})

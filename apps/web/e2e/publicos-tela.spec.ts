import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { partsInTZ } from '../lib/datetime'

/**
 * As telas dos públicos (o Heitor, 18/12): montar "Aniversariantes do mês" pelo
 * construtor, usar numa campanha, arquivar. "não criamos nada engessado, damos
 * os meios para eles construam suas proprias logicas".
 */
test.describe.configure({ timeout: 180_000, mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
const LISTA = '/admin/notificacoes/publicos'
const ANIVERSARIANTES = `${PREFIXO} Aniversariantes ${marca}`
let rede: OutraRede, admin: MembroDeTeste, ver: MembroDeTeste

test.beforeAll(async () => {
  test.setTimeout(240_000)
  rede = await criarOutraRede(`pubt${marca}`)
  admin = await criarMembro(`pubta${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  ver = await criarMembro(`pubtv${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'VIEW' }] })
  const deste = String(partsInTZ(new Date()).month).padStart(2, '0')
  const outro = String((partsInTZ(new Date()).month % 12) + 1).padStart(2, '0')
  const nasceu = async (rotulo: string, mes: string) => {
    const id = await rede.criarCliente(rotulo)
    expect((await db().from('clients').update({ birth_date: `1990-${mes}-10` }).eq('id', id)).error).toBeNull()
    return id
  }
  await nasceu('Deste mês A', deste); await nasceu('Deste mês B', deste)
  const c = await nasceu('Do outro mês', outro)
  expect((await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: c, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    status: 'COMPLETED', source: 'INTERNAL', duration_min: 30, price: 0, scheduled_at: new Date(Date.now() - 200 * 86_400_000).toISOString(),
  })).error).toBeNull()
})
test.afterAll(async () => { await admin?.limpar(); await ver?.limpar(); await rede?.limpar() })

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>, viewport?: { width: number; height: number }) {
  const ctx = await browser.newContext({ storageState: m.estado, ...(viewport ? { viewport } : {}) })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const regra = (p: Page, i: number) => p.locator('[data-regra]').nth(i)
const alcance = (p: Page) => p.getByTestId('alcance-da-campanha')

test('a Admin monta "Aniversariantes do mês", vê quantas são e acha o público na lista', async ({ browser }) => {
  await como(browser, admin, async p => {
    await p.goto(LISTA)
    // Só o item da tela fica aceso no menu.
    await expect(p.locator('nav a[aria-current="page"]')).toHaveText(['Públicos'])
    await p.getByRole('link', { name: 'Novo público' }).first().click()
    await p.getByLabel('Nome do público').fill(ANIVERSARIANTES)
    await expect(alcance(p)).toContainText('3 clientes no público')
    await p.getByRole('button', { name: 'Regra', exact: true }).click()
    // Sem o dado escolhido, não conta nem salva.
    await p.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(p.locator('main').getByRole('alert')).toContainText('Escolha o dado.')
    await regra(p, 0).getByLabel('Dado').selectOption({ label: 'Data de nascimento' })
    await regra(p, 0).getByLabel('Comparação').selectOption({ label: 'mês igual ao do disparo' })
    await expect(alcance(p)).toContainText('2 clientes no público')
    await p.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(p).toHaveURL(new RegExp(`${LISTA}$`))
    const linha = p.locator('[data-publico]').filter({ hasText: ANIVERSARIANTES })
    await expect(linha).toContainText('Data de nascimento: mês igual ao do disparo')
    await expect(linha).toContainText('2 clientes')
    // Quantas recebem, como no editor: nenhuma tem aparelho nesta rede.
    await expect(linha).toContainText('0 recebem')
  })
  const { data } = await db().from('publicos').select('juncao, regras').eq('tenant_id', rede.tenantId).eq('nome', ANIVERSARIANTES).single()
  expect(data).toEqual({ juncao: 'e', regras: [{ campo: 'cliente.nascimento', operador: 'mes_do_disparo' }] })
})

test('o registro: "tem ao menos um atendimento em que procedimento é… e data há mais de N dias"; reaberto, volta igual', async ({ browser }) => {
  const nome = `${PREFIXO} Botox antigo ${marca}`
  await como(browser, admin, async p => {
    await p.goto(`${LISTA}/novo`)
    await p.getByLabel('Nome do público').fill(nome)
    await p.getByRole('button', { name: 'Regra', exact: true }).click()
    await regra(p, 0).getByLabel('Dado').first().selectOption({ label: 'Atendimento' })
    await expect(regra(p, 0).getByLabel('Quantos')).toHaveValue('ao_menos_um')
    const cond = (i: number) => regra(p, 0).locator('[data-condicao]').nth(i)
    await regra(p, 0).getByRole('button', { name: 'Condição' }).click()
    await cond(0).getByLabel('Dado').selectOption({ label: 'Procedimento' })
    await cond(0).getByRole('button', { name: 'Escolher' }).click()
    await p.locator('[data-painel-picker]').getByRole('button', { name: new RegExp(`Proc pubt${marca}`) }).click()
    await p.keyboard.press('Escape')
    await regra(p, 0).getByRole('button', { name: 'Condição', exact: true }).click()
    await cond(1).getByLabel('Dado').selectOption({ label: 'Data' })
    await cond(1).getByLabel('Comparação').selectOption({ label: 'há mais de' })
    await cond(1).getByLabel('Número de dias').fill('120')
    await expect(alcance(p)).toContainText('1 cliente no público')
    await p.getByRole('button', { name: 'Salvar', exact: true }).click()
    await p.locator('[data-publico]').filter({ hasText: nome }).getByRole('link', { name: nome }).click()
    await expect(cond(1).getByLabel('Número de dias')).toHaveValue('120')
    await expect(cond(0)).toContainText(`Proc pubt${marca}`)
    await expect(alcance(p)).toContainText('1 cliente no público')
  })
})

test('a campanha escolhe o público, o Revisar diz as regras, e o público em uso só se arquiva', async ({ browser }) => {
  await como(browser, admin, async p => {
    await p.goto('/admin/notificacoes/nova')
    await p.getByRole('button', { name: 'Próximo' }).click()
    await p.getByPlaceholder('ex: Dia das Mães').fill(`${PREFIXO} Parabéns ${marca}`)
    await p.getByPlaceholder(/Feliz Dia das Mães/).fill('Oi, {{first_name}}')
    await p.getByPlaceholder(/Como presente/).fill('Texto da campanha.')
    await p.getByRole('button', { name: 'Próximo' }).click()
    await expect(alcance(p)).toContainText('3 clientes no público')
    await expect(p.getByRole('link', { name: 'Novo público' })).toHaveAttribute('target', '_blank')
    await p.getByLabel('Público da campanha').selectOption({ label: ANIVERSARIANTES })
    await expect(alcance(p)).toContainText('2 clientes no público')
    await p.getByRole('button', { name: 'Próximo' }).click()
    const revisar = p.locator('[data-filtros-do-publico]')
    await expect(revisar).toContainText(ANIVERSARIANTES)
    await expect(revisar).toContainText('Data de nascimento: mês igual ao do disparo')
    await p.getByRole('button', { name: 'Salvar rascunho' }).click()
    await expect(p).toHaveURL(/\/admin\/notificacoes$/)

    await p.goto(LISTA)
    await p.getByRole('link', { name: ANIVERSARIANTES }).click()
    await expect(p.locator('[data-campanhas-do-publico]')).toContainText(`${PREFIXO} Parabéns ${marca}`)
    // Em uso não se apaga: a tela só oferece o Arquivar.
    await expect(p.getByRole('button', { name: 'Apagar' })).toHaveCount(0)
    await p.getByRole('button', { name: 'Arquivar' }).click()
    await expect(p.getByRole('button', { name: 'Reativar' })).toBeVisible()

    await p.goto('/admin/notificacoes/nova')
    await p.getByRole('button', { name: 'Próximo' }).click()
    await p.getByPlaceholder('ex: Dia das Mães').fill('x')
    await p.getByPlaceholder(/Feliz Dia das Mães/).fill('x')
    await p.getByPlaceholder(/Como presente/).fill('x')
    await p.getByRole('button', { name: 'Próximo' }).click()
    await expect(p.getByLabel('Público da campanha').locator('option', { hasText: ANIVERSARIANTES })).toHaveCount(0)
  })
})

test('quem só vê o Marketing lê a lista e as regras, sem botão de mexer', async ({ browser }) => {
  const { data } = await db().from('publicos').select('id').eq('tenant_id', rede.tenantId).eq('nome', ANIVERSARIANTES).single<{ id: string }>()
  await como(browser, ver, async p => {
    await p.goto(LISTA)
    await expect(p.getByText('Esta configuração é só da Admin da rede.')).toBeVisible()
    await expect(p.getByRole('link', { name: 'Novo público' })).toHaveCount(0)
    await p.goto(`${LISTA}/${data!.id}`)
    await expect(p.getByText('Data de nascimento: mês igual ao do disparo')).toBeVisible()
    await expect(alcance(p)).toContainText('2 clientes no público')
    for (const b of ['Salvar', 'Arquivar', 'Reativar', 'Apagar', 'Regra']) await expect(p.getByRole('button', { name: b, exact: true }), b).toHaveCount(0)
    await p.goto(`${LISTA}/novo`)
    await expect(p).toHaveURL(new RegExp(`${LISTA}$`))
  })
})

test('o público arquivado em outra aba não vira "todas": a campanha pede outro', async ({ browser }) => {
  const nome = `${PREFIXO} Some ${marca}`
  const { data, error } = await db().from('publicos').insert({ tenant_id: rede.tenantId, nome, juncao: 'e',
    regras: [{ campo: 'cliente.nascimento', operador: 'mes_do_disparo' }] }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  await como(browser, admin, async p => {
    await p.goto('/admin/notificacoes/nova')
    await p.getByRole('button', { name: 'Próximo' }).click()
    await p.getByPlaceholder('ex: Dia das Mães').fill('x')
    await p.getByPlaceholder(/Feliz Dia das Mães/).fill('x')
    await p.getByPlaceholder(/Como presente/).fill('x')
    await p.getByRole('button', { name: 'Próximo' }).click()
    await p.getByLabel('Público da campanha').selectOption({ label: nome })
    expect((await db().from('publicos').update({ arquivado_em: new Date().toISOString() }).eq('id', data!.id)).error).toBeNull()
    // Voltar à aba atualiza a lista, e o arquivado sai dela.
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(p.locator('main').getByRole('alert')).toContainText('O público escolhido foi arquivado ou apagado. Escolha outro.')
    await expect(p.getByRole('button', { name: 'Próximo' })).toBeDisabled()
    await p.getByLabel('Público da campanha').selectOption({ label: 'Todas as clientes ativas' })
    await expect(p.getByRole('button', { name: 'Próximo' })).toBeEnabled()
  })
})

test('no celular, a regra se monta sem a página rolar de lado', async ({ browser }) => {
  await como(browser, admin, async p => {
    await p.goto(`${LISTA}/novo`)
    await p.getByRole('button', { name: 'Regra', exact: true }).click()
    await regra(p, 0).getByLabel('Dado').selectOption({ label: 'Data de nascimento' })
    await regra(p, 0).getByLabel('Comparação').selectOption({ label: 'entre' })
    await expect(regra(p, 0).getByLabel('Até')).toBeVisible()
    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(sobra).toBeLessThanOrEqual(0)
    const direita = await regra(p, 0).getByLabel('Até').evaluate(e => e.getBoundingClientRect().right)
    expect(direita).toBeLessThanOrEqual(375)
  }, { width: 375, height: 812 })
})

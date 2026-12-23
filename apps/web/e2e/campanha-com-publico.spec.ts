import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { partsInTZ } from '../lib/datetime'

/**
 * A campanha dispara pelo público salvo (o Heitor, 18/12: "usar esse publico
 * para os disparos"; "pode seguir com a regra viva"): a prévia e o disparo
 * contam as mesmas clientes, e o envio guarda as regras com que saiu.
 */
test.describe.configure({ timeout: 180_000 })

const marca = Date.now().toString(36)
const db = () => banco()
const ACOES = 'actions/notification-campaigns.ts'
const NOVA = '/admin/notificacoes/nova'
const TAG = `VIP ${marca}`
const SO_VIP = [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [TAG] }]

let rede: OutraRede, vizinha: OutraRede, admin: MembroDeTeste
let vip: string, comum: string, inativa: string

test.beforeAll(async () => {
  test.setTimeout(240_000)
  ;[rede, vizinha] = await Promise.all([criarOutraRede(`ccp${marca}`), criarOutraRede(`ccv${marca}`)])
  admin = await criarMembro(`ccp${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  vip = await rede.criarCliente('Vip'); comum = await rede.criarCliente('Comum'); inativa = await rede.criarCliente('Inativa')
  expect((await db().from('clients').update({ tags: [TAG] }).eq('id', vip)).error).toBeNull()
  expect((await db().from('clients').update({ tags: [TAG], is_active: false }).eq('id', inativa)).error).toBeNull()
})
test.afterAll(async () => { await admin?.limpar(); await rede?.limpar(); await vizinha?.limpar() })

async function comoAdmin<T>(browser: Browser, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
async function publico(nome: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('publicos')
    .insert({ tenant_id: rede.tenantId, nome: `${PREFIXO} ${nome} ${marca}`, juncao: 'e', regras: SO_VIP, ...extra }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
async function campanha(nome: string, extra: Record<string, unknown>) {
  const { data, error } = await db().from('notification_campaigns').insert({
    tenant_id: rede.tenantId, name: `${PREFIXO} ${nome} ${marca}`, status: 'DRAFT', type: 'IMMEDIATE',
    title: 'Oi', body: `${PREFIXO} ${marca}`, notification_type: 'promotion', ...extra,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const recebidas = async (id: string) => ((await db().from('client_notifications').select('client_id').eq('data->>campaign_id', id)).data ?? [])
  .map(n => n.client_id as string).sort()
const gravada = async (id: string) => (await db().from('notification_campaigns').select('*').eq('id', id).single()).data!
const entrada = (nome: string, extra: Record<string, unknown>) =>
  ({ name: `${PREFIXO} ${nome} ${marca}`, type: 'IMMEDIATE', title: 'Oi', body: 'x', notification_type: 'promotion', ...extra })

test('a prévia e o disparo chegam às mesmas clientes, e o envio guarda as regras com que saiu', async ({ browser }) => {
  const p1 = await publico('Vips')
  const c1 = await campanha('Pelo público', { publico_id: p1 })
  await comoAdmin(browser, async p => {
    expect((await chamarAcao(p, ACOES, 'previewAudienceCount', NOVA, [p1])).texto).toContain('"count":1')
    expect((await chamarAcao(p, ACOES, 'activateCampaign', NOVA, [c1])).texto).not.toMatch(/^\d+:\{"error":/m)
  })
  await expect.poll(() => recebidas(c1)).toEqual([vip])
  const saiu = (await gravada(c1)).publico_enviado as { nome: string; juncao: string; regras: unknown; enviado_em: string }
  expect(saiu).toMatchObject({ nome: `${PREFIXO} Vips ${marca}`, juncao: 'e', regras: SO_VIP })
  expect(new Date(saiu.enviado_em).getTime()).toBeGreaterThan(Date.now() - 10 * 60_000)

  // Editar o público depois não muda o que já saiu, e o detalhe mostra o que saiu.
  await comoAdmin(browser, async p => {
    const r = await chamarAcao(p, 'actions/publicos.ts', 'salvarPublico', '/admin/notificacoes/publicos/novo',
      [{ id: p1, nome: `${PREFIXO} Vips ${marca}`, publico: { juncao: 'e', regras: [{ campo: 'cliente.cidade', operador: 'contem', valor: 'Floripa' }] } }])
    expect(r.texto).not.toMatch(/^\d+:\{"error":/m)
    await p.goto(`/admin/notificacoes/${c1}`)
    await expect(p.locator('[data-publico-da-campanha]')).toContainText(`Tags: tem todas: ${TAG}`)
    await expect(p.locator('[data-publico-da-campanha]')).not.toContainText('Floripa')
  })
  expect((await gravada(c1)).publico_enviado).toEqual(saiu)
})

test('sem público, vai a todas as clientes ativas', async ({ browser }) => {
  const c = await campanha('Todas', { publico_id: null })
  await comoAdmin(browser, async p => {
    expect((await chamarAcao(p, ACOES, 'previewAudienceCount', NOVA, [null])).texto).toContain('"count":2')
    await chamarAcao(p, ACOES, 'activateCampaign', NOVA, [c])
  })
  await expect.poll(() => recebidas(c)).toEqual([vip, comum].sort())
})

test('a de antes, com as regras gravadas nela e sem público, segue mandando só a quem as regras deixam', async ({ browser }) => {
  const c = await campanha('De antes', { audience_rules: { tags: [TAG] } })
  await comoAdmin(browser, async p => { await chamarAcao(p, ACOES, 'activateCampaign', NOVA, [c]) })
  await expect.poll(() => recebidas(c)).toEqual([vip])
})

test('a de todo ano segue disparando com o público arquivado depois', async ({ request }) => {
  const segredo = process.env.CRON_SECRET
  test.skip(!segredo, 'CRON_SECRET não está no .env.local')
  const hoje = partsInTZ(new Date())
  const arquivado = await publico('Arquivado depois', { arquivado_em: new Date().toISOString() })
  const c = await campanha('Todo ano', {
    publico_id: arquivado, status: 'ACTIVE', type: 'SCHEDULED', trigger_type: 'ANNUAL_DATE', trigger_config: { month: hoje.month, day: hoje.day },
  })
  const r = await request.get('/api/cron/notification-campaigns?hora=10', { headers: { authorization: `Bearer ${segredo}` } })
  expect(r.status()).toBe(200)
  await expect.poll(() => recebidas(c)).toEqual([vip])
  const depois = await gravada(c)
  expect(depois.status).toBe('ACTIVE')
  expect(depois.publico_enviado).toMatchObject({ regras: SO_VIP })
})

test('o detalhe da campanha que ainda guarda regras antigas conta para quem só vê o Marketing', async ({ browser }) => {
  const antiga = await campanha('Regras antigas', { audience_rules: { tags: [TAG] } })
  const ver = await criarMembro(`ccpv${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'VIEW' }] })
  try {
    const ctx = await browser.newContext({ storageState: ver.estado })
    const p = await ctx.newPage()
    await p.goto(`/admin/notificacoes/${antiga}`)
    await expect(p.getByTestId('alcance-da-campanha')).toContainText('1 cliente no público')
    await ctx.close()
  } finally { await ver.limpar() }
})

test('criar e trocar: só público da rede e não arquivado; quem já o usa segue editando a campanha', async ({ browser }) => {
  const vivo = await publico('Vivo')
  const arquivado = await publico('Arquivado', { arquivado_em: new Date().toISOString() })
  const { data: deFora } = await db().from('publicos').insert({ tenant_id: vizinha.tenantId, nome: 'De fora', regras: [] }).select('id').single<{ id: string }>()
  const nomes = async (nome: string) => ((await db().from('notification_campaigns').select('publico_id').eq('tenant_id', rede.tenantId).eq('name', `${PREFIXO} ${nome} ${marca}`)).data ?? [])
  await comoAdmin(browser, async p => {
    const criar = async (nome: string, extra: Record<string, unknown>) => (await chamarAcao(p, ACOES, 'createCampaign', NOVA, [entrada(nome, extra)])).texto
    expect(await criar('Com vivo', { publico_id: vivo })).not.toMatch(/^\d+:\{"error":/m)
    expect(await nomes('Com vivo')).toEqual([{ publico_id: vivo }])
    expect(await criar('Com arquivado', { publico_id: arquivado })).toContain('Este público está arquivado. Escolha outro.')
    expect(await criar('Com o de fora', { publico_id: deFora!.id })).toContain('Público não encontrado.')
    // A aba aberta antes da mudança ainda manda as regras soltas: nunca vira "todas".
    expect(await criar('Aba velha', { audience_rules: { tags: [TAG] } })).toContain('Recarregue a página')
    for (const n of ['Com arquivado', 'Com o de fora', 'Aba velha']) expect(await nomes(n), n).toEqual([])

    const usa = await campanha('Já usava', { publico_id: arquivado })
    const editar = async (input: Record<string, unknown>) => (await chamarAcao(p, ACOES, 'updateCampaign', NOVA, [usa, input])).texto
    expect(await editar({ title: 'Novo título', publico_id: arquivado })).not.toMatch(/^\d+:\{"error":/m)
    expect(await gravada(usa)).toMatchObject({ title: 'Novo título', publico_id: arquivado })
    expect(await editar({ publico_id: deFora!.id })).toContain('Público não encontrado.')
    expect(await editar({ publico_id: null })).not.toMatch(/^\d+:\{"error":/m)
    expect(await editar({ publico_id: arquivado })).toContain('Este público está arquivado. Escolha outro.')
    expect((await gravada(usa)).publico_id).toBeNull()
  })
})

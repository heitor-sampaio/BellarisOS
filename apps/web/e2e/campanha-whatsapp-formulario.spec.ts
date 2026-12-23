import { test, expect, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { subirUazapiFalsa, type UazapiFalsa } from './apoio/uazapi-falsa'
import { subirGraphFalsa, type GraphFalsa } from './apoio/graph-falsa'

/**
 * A campanha por WhatsApp no formulário (o Heitor, 23/12: "podemos manter a
 * selecao dos dois canais mesmo"; "vamos permitir a configuracao de um ritmo
 * fixo, ou, variavel randomico"; "permitir escolher texto livre se estiver
 * dentro da janela, ou, template salvo").
 */
test.describe.configure({ timeout: 120_000 })
const marca = Date.now().toString(36)
const db = () => banco()
const CAMPANHAS = 'actions/notification-campaigns.ts', NOVA = '/admin/notificacoes/nova'
let rede: OutraRede, vazia: OutraRede, admin: MembroDeTeste, adminVazia: MembroDeTeste, uazapi: UazapiFalsa, graph: GraphFalsa
let web: string, oficial: string, daVizinha: string, waba: string
let tMarketing: string, tOutraConta: string, publico: string
let seq = Date.now() % 100_000
const fone = () => { seq += 1; return `48994${String(seq).padStart(6, '0')}` }

test.beforeAll(async () => {
  test.setTimeout(240_000)
  ;[rede, vazia, uazapi, graph] = await Promise.all([criarOutraRede(`cwf${marca}`), criarOutraRede(`cwv${marca}`), subirUazapiFalsa(), subirGraphFalsa()])
  ;[admin, adminVazia] = await Promise.all([
    criarMembro(`cwf${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] }),
    criarMembro(`cwv${marca}`, { tenant: vazia.tenantId, donoDaRede: true, permissoes: [] })])
  waba = `W${Date.now()}`
  const numero = async (tenant: string, rotulo: string, extra: Record<string, unknown>) => {
    const { data, error } = await db().from('whatsapp_numbers').insert({ tenant_id: tenant, label: rotulo, is_active: true, is_default: false, ...extra }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    return data!.id
  }
  web = await numero(rede.tenantId, `Web ${marca}`, { provider: 'uazapi', is_default: true, config: { token: `w${marca}`, baseUrl: uazapi.url } })
  oficial = await numero(rede.tenantId, `Oficial ${marca}`, { provider: 'official', phone_number_id: `P${marca}`, waba_id: waba,
    config: { accessToken: `o${marca}`, phoneNumberId: `P${marca}`, wabaId: waba, graphBase: graph.url } })
  daVizinha = await numero(vazia.tenantId, `Vizinha ${marca}`, { provider: 'uazapi', is_active: false, config: { token: `v${marca}`, baseUrl: uazapi.url } })
  const template = async (conta: string, nome: string) => {
    const { data, error } = await db().from('message_templates').insert({ tenant_id: rede.tenantId, waba_id: conta, name: nome, category: 'MARKETING', language: 'pt_BR',
      body_text: 'Oi, {{nome}}! Volte.', status: 'APPROVED' }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    return data!.id
  }
  tMarketing = await template(waba, `volta_${marca}`)
  tOutraConta = await template('W0', `alheio_${marca}`)
  // Dez clientes que recebem, uma sem telefone, uma que pediu para sair e um celular repetido.
  const tag = `F${marca}`, saiu = fone(), repetido = fone()
  const linhas = [...Array.from({ length: 9 }, () => fone()), repetido, repetido, saiu, null].map((phone, i) => ({
    tenant_id: rede.tenantId, branch_id: rede.branchId, name: `Bia${i} ${PREFIXO}`, phone: phone ?? '', tags: [tag] }))
  const { error } = await db().from('clients').insert(linhas)
  expect(error).toBeNull()
  await db().from('campanha_preferencias').insert({ tenant_id: rede.tenantId, telefone_chave: `55${saiu.slice(0, 2)}${saiu.slice(-8)}`, situacao: 'SAIU', origem: 'ficha' })
  const { data: pub } = await db().from('publicos').insert({ tenant_id: rede.tenantId, nome: `Público ${marca}`, juncao: 'e',
    regras: [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [tag] }] }).select('id').single<{ id: string }>()
  publico = pub!.id
})
test.afterAll(async () => {
  await admin?.limpar(); await adminVazia?.limpar(); await rede?.limpar(); await vazia?.limpar(); await uazapi?.fechar(); await graph?.fechar()
})
test.beforeEach(() => { graph.responder(`/P${marca}`, { whatsapp_business_manager_messaging_limit: 'TIER_250' }) })

async function como<T>(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<T>, largura = 1280): Promise<T> {
  const ctx = await browser.newContext({ storageState: m.estado, viewport: { width: largura, height: 900 } })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const proximo = (p: Page) => p.getByRole('button', { name: 'Próximo' })
const canal = (p: Page, nome: string) => p.getByRole('group', { name: 'Canais da campanha' }).getByRole('button', { name: nome })
/** Abre a criação no conteúdo, só com o WhatsApp marcado. */
async function soWhatsapp(p: Page, nome: string) {
  await p.goto(NOVA)
  await canal(p, 'WhatsApp').click()
  await canal(p, 'Aviso no celular').click()
  await proximo(p).click()
  await p.getByPlaceholder('ex: Dia das Mães').fill(nome)
}
async function gravada(nome: string) {
  return (await db().from('notification_campaigns').select('*').eq('tenant_id', rede.tenantId).eq('name', nome).single()).data as
    { id: string; title: string; body: string; channels: string[]; whatsapp: Record<string, unknown> }
}
async function salvar(p: Page) {
  await p.getByRole('button', { name: 'Salvar rascunho' }).click()
  await p.waitForURL(/\/admin\/notificacoes$/)
}

test('sem canal não segue; só WhatsApp não pede título; o ritmo variável e os padrões do Web se gravam', async ({ browser }) => {
  const nome = `${PREFIXO} web ${marca}`
  await como(browser, admin, async p => {
    await p.goto(NOVA)
    await expect(canal(p, 'Aviso no celular')).toHaveAttribute('aria-pressed', 'true')
    await canal(p, 'Aviso no celular').click()
    await expect(proximo(p)).toBeDisabled()
    await canal(p, 'WhatsApp').click()
    await proximo(p).click()
    await expect(p.getByPlaceholder(/Feliz Dia das Mães/)).toHaveCount(0)
    await p.getByPlaceholder('ex: Dia das Mães').fill(nome)
    await expect(p.getByLabel('Número', { exact: true })).toHaveValue(web)
    await expect(proximo(p)).toBeDisabled()
    await p.getByLabel('Mensagem do WhatsApp').fill('Oi, {{first_name}}!')
    await p.getByRole('button', { name: 'Responda PARAR para não receber mais.' }).click()
    await expect(p.getByLabel('Mensagem do WhatsApp')).toHaveValue('Oi, {{first_name}}!\n\nResponda PARAR para não receber mais.')
    await expect(p.getByLabel('De quantos segundos')).toHaveValue('30')
    await expect(p.getByLabel('Até quantos segundos')).toHaveValue('60')
    await expect(p.getByText('Disparo em massa pode fazer o WhatsApp banir este número.')).toBeVisible()
    await proximo(p).click(); await proximo(p).click()
    await salvar(p)
  })
  expect(await gravada(nome)).toMatchObject({ title: nome, body: '', channels: ['whatsapp'], whatsapp: {
    numeroId: web, intervaloMin: 30, intervaloMax: 60, horaInicio: '09:00', horaFim: '20:00', maxPorDia: 200, quemRecebe: 'nao_saiu',
    mensagem: { tipo: 'texto', texto: 'Oi, {{first_name}}!\n\nResponda PARAR para não receber mais.', imagem: null, foraDaJanela: null } } })
})

test('trocar para o número oficial troca só os padrões que ninguém mexeu, e o ritmo fixo grava os dois iguais', async ({ browser }) => {
  const nome = `${PREFIXO} oficial ${marca}`
  await como(browser, admin, async p => {
    await soWhatsapp(p, nome)
    await p.getByLabel('Horário: até').fill('18:30')
    await p.getByLabel('Número', { exact: true }).selectOption(oficial)
    await expect(p.getByLabel('A cada quantos segundos')).toHaveValue('5')
    await expect(p.getByLabel('Horário: até')).toHaveValue('18:30')
    await expect(p.getByLabel('Máximo por dia')).toHaveValue('')
    await p.getByRole('button', { name: 'Template salvo' }).click()
    await p.getByLabel('Template', { exact: true }).selectOption(tMarketing)
    await expect(p.getByLabel('Template', { exact: true }).locator('option', { hasText: `alheio_${marca}` })).toHaveCount(0)
    await expect(proximo(p)).toBeDisabled()
    await p.getByLabel('{{nome}}').fill('{{first_name}}')
    await p.getByRole('button', { name: 'Variável' }).click()
    await p.getByLabel('De quantos segundos').fill('10')
    await p.getByLabel('Até quantos segundos').fill('40')
    await p.getByRole('button', { name: 'Fixo' }).click()
    await p.getByLabel('A cada quantos segundos').fill('12')
    await proximo(p).click(); await proximo(p).click()
    await salvar(p)
  })
  expect((await gravada(nome)).whatsapp).toMatchObject({ numeroId: oficial, intervaloMin: 12, intervaloMax: 12, horaFim: '18:30', maxPorDia: null,
    mensagem: { tipo: 'modelo', modelo: { templateId: tMarketing, valores: { nome: '{{first_name}}' }, imagem: null } } })
})

test('a revisão conta o que a rodada grava, com o custo e o limite da Meta', async ({ browser }) => {
  const nome = `${PREFIXO} revisao ${marca}`
  await como(browser, admin, async p => {
    await soWhatsapp(p, nome)
    await p.getByLabel('Número', { exact: true }).selectOption(oficial)
    await p.getByRole('button', { name: 'Template salvo' }).click()
    await p.getByLabel('Template', { exact: true }).selectOption(tMarketing)
    await p.getByLabel('{{nome}}').fill('{{first_name}}')
    await proximo(p).click()
    await p.getByLabel('Público da campanha').selectOption(publico)
    await proximo(p).click()
    const r = p.locator('[data-revisao-do-whatsapp]')
    await expect(r).toContainText('13 clientes no público')
    await expect(r).toContainText('10 vão receber por WhatsApp')
    await expect(r).toContainText('1 sem telefone')
    await expect(r).toContainText('1 pediu para sair')
    await expect(r).toContainText('1 celular repetido')
    await expect(r).toContainText('R$ 3,22')
    await expect(r).toContainText('Limite da Meta: 250 pessoas a cada 24 horas. 0 já usadas por este sistema.')
    await expect(r).toContainText('Termina')
    await salvar(p)
  })
  const c = await gravada(nome)
  const clientes = (await db().from('clients').select('id').eq('tenant_id', rede.tenantId).contains('tags', [`F${marca}`])).data!.map(x => x.id)
  const { data: id } = await db().rpc('campanha_criar_rodada', { p_tenant: rede.tenantId, p_campanha: c.id, p_dia: '2026-12-23', p_clientes: clientes, p_config: c.whatsapp })
  const { data: linhas } = await db().from('campanha_destinatarios').select('situacao, motivo').eq('rodada_id', id)
  const conta = (m: string | null) => linhas!.filter(l => l.motivo === m).length
  expect([conta(null), conta('sem_telefone'), conta('saiu'), conta('celular_repetido')]).toEqual([10, 1, 1, 1])
})

test('o número de outra rede e o template de outra conta são recusados pela action', async ({ browser }) => {
  const criar = (whatsapp: Record<string, unknown>, channels: string[] = ['whatsapp']) => como(browser, admin, async p =>
    (await chamarAcao(p, CAMPANHAS, 'createCampaign', NOVA, [{ name: `${PREFIXO} r ${randomUUID()}`, type: 'IMMEDIATE', title: '', body: '', notification_type: 'promotion', channels, whatsapp }])).texto.match(/^1:.*$/m)?.[0] ?? '')
  const base = { intervaloMin: 5, intervaloMax: 5, horaInicio: '09:00', horaFim: '20:00', maxPorDia: null, quemRecebe: 'nao_saiu' }
  const texto = { tipo: 'texto', texto: 'Oi', imagem: null, foraDaJanela: null }
  expect(await criar({ ...base, numeroId: daVizinha, mensagem: texto })).toContain('Escolha o número.')
  expect(await criar({ ...base, numeroId: oficial, mensagem: { tipo: 'modelo', modelo: { templateId: tOutraConta, valores: { nome: 'x' }, imagem: null } } })).toContain('não é da conta deste número')
  expect(await criar({ ...base, numeroId: web, mensagem: texto }, [])).toContain('Escolha ao menos um canal.')
  // Com o aviso no celular, o título e a mensagem dele são obrigatórios.
  expect(await criar({ ...base, numeroId: web, mensagem: texto }, ['in_app', 'whatsapp'])).toContain('Escreva o título e a mensagem do aviso no celular.')
})

test('rede sem número leva a conectar um; e nada passa da largura em 375 px', async ({ browser }) => {
  await como(browser, adminVazia, async p => {
    await p.goto(NOVA)
    await canal(p, 'WhatsApp').click()
    await proximo(p).click()
    await expect(p.getByRole('link', { name: 'Conectar um número' })).toHaveAttribute('href', /\/admin\/settings\?tab=integrations/)
  })
  await como(browser, admin, async p => {
    const cabe = async () => expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await soWhatsapp(p, `${PREFIXO} cel ${marca}`)
    await p.getByLabel('Mensagem do WhatsApp').fill('Oi!')
    await cabe()
    await proximo(p).click(); await cabe()
    await proximo(p).click()
    await expect(p.locator('[data-revisao-do-whatsapp]')).toContainText('vão receber por WhatsApp')
    await cabe()
  }, 375)
})

test('editar a campanha traz o WhatsApp como estava', async ({ browser }) => {
  const { data } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} ed ${marca}`, status: 'DRAFT', type: 'IMMEDIATE', title: 'T', body: 'B',
    notification_type: 'promotion', channels: ['in_app', 'whatsapp'], whatsapp: { numeroId: web, mensagem: { tipo: 'texto', texto: 'Guardado', imagem: null, foraDaJanela: null },
      intervaloMin: 7, intervaloMax: 9, horaInicio: '10:00', horaFim: '11:00', maxPorDia: 3, quemRecebe: 'aceitou' } }).select('id').single<{ id: string }>()
  await como(browser, admin, async p => {
    await p.goto(`/admin/notificacoes/${data!.id}/editar`)
    await expect(canal(p, 'WhatsApp')).toHaveAttribute('aria-pressed', 'true')
    await proximo(p).click()
    await expect(p.getByLabel('Mensagem do WhatsApp')).toHaveValue('Guardado')
    await expect(p.getByLabel('Até quantos segundos')).toHaveValue('9')
    await expect(p.getByLabel('Máximo por dia')).toHaveValue('3')
    await expect(p.getByLabel('Quem recebe')).toHaveValue('aceitou')
    await expect(p.getByText('Um intervalo curto aumenta o risco de o WhatsApp banir este número.')).toBeVisible()
  })
})

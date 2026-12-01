import { test, expect, request, chromium, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

/**
 * As MÍDIAS DO MARKETING (2026-12-01). O Heitor: "preciso de imagens e vídeos
 * do sistema em uso, destacando as principais funcionalidades… crus… e nomeie
 * cada arquivo com o campo exato que está sendo mostrado na imagem".
 *
 * Não é teste: é a câmera. Roda contra o build do app da rede e o banco de
 * testes LOCAL, com a "Clínica Aurora" de demonstração já montada nele
 * (`scripts/rede-de-demonstracao.mjs --local` e `-extras.mts --local`). Não cria
 * rede nem pessoa: abre a sessão dos membros e de uma cliente da Aurora pelo
 * link mágico do Auth LOCAL (sem tocar senha) e navega como eles.
 *
 *   MIDIAS_SAIDA=<pasta fora do repo> node scripts/com-banco-local.mjs \
 *     pnpm exec playwright test -c playwright.midias.config.ts
 *
 * Os nomes dos arquivos são o caminho na tela ("Agenda - Semana.png"), e cada
 * um entra no `Índice.csv` da pasta.
 */

const SAIDA = process.env.MIDIAS_SAIDA ?? ''
const URL_DO_BANCO = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(URL_DO_BANCO)
test.skip(!SAIDA || !LOCAL, 'só com MIDIAS_SAIDA e contra o banco LOCAL (scripts/com-banco-local.mjs)')

const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100'
const COMPUTADOR = { width: 1440, height: 900 }
const CELULAR = { width: 390, height: 844 }
const VIDEO = { width: 1920, height: 1080 }
const DOMINIO = 'demo.bellarisos.com'

const PASTAS = {
  computador: path.join(SAIDA, 'Imagens', 'Computador'),
  celular: path.join(SAIDA, 'Imagens', 'Celular'),
  videos: path.join(SAIDA, 'Vídeos', 'Computador'),
  videosCelular: path.join(SAIDA, 'Vídeos', 'Celular'),
  brutos: path.join(SAIDA, '..', 'videos-brutos'),
  sessoes: path.join(SAIDA, '..', 'sessoes'),
}

const db = createClient(URL_DO_BANCO, process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'x', { auth: { persistSession: false } })

// ─── A Aurora (lida do banco) ───────────────────────────────────────────────
type Aurora = { tenant: string; J: { id: string; slug: string }; M: { id: string; slug: string } }
let aurora: Aurora

async function lerAurora(): Promise<Aurora> {
  const { data: t } = await db.from('tenants').select('id').eq('name', 'Clínica Aurora').eq('email', `helena.duarte@${DOMINIO}`).single<{ id: string }>()
  expect(t, 'a Clínica Aurora no banco local').toBeTruthy()
  const { data: b } = await db.from('branches').select('id, slug, name').eq('tenant_id', t!.id)
  const J = b!.find(x => x.name === 'Aurora Jardins')!
  const M = b!.find(x => x.name === 'Aurora Moema')!
  return { tenant: t!.id, J: { id: J.id, slug: J.slug }, M: { id: M.id, slug: M.slug } }
}

// ─── As sessões ─────────────────────────────────────────────────────────────
/** Abre a sessão pelo link mágico do Auth LOCAL e grava os cookies num arquivo. */
async function sessao(email: string): Promise<string> {
  const arquivo = path.join(PASTAS.sessoes, `${email.split('@')[0]}.json`)
  if (fs.existsSync(arquivo) && Date.now() - fs.statSync(arquivo).mtimeMs < 40 * 60_000) return arquivo
  const anon = createClient(URL_DO_BANCO, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: link, error } = await db.auth.admin.generateLink({ type: 'magiclink', email })
  expect(error, `link de ${email}`).toBeNull()
  const { data, error: e2 } = await anon.auth.verifyOtp({ token_hash: link!.properties!.hashed_token, type: 'magiclink' })
  expect(e2, `sessão de ${email}`).toBeNull()
  const ctx = await request.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } })
  const res = await ctx.post('/api/auth/session', { data: { access_token: data.session!.access_token, refresh_token: data.session!.refresh_token } })
  expect(res.ok(), `/api/auth/session de ${email}`).toBeTruthy()
  fs.mkdirSync(PASTAS.sessoes, { recursive: true })
  await ctx.storageState({ path: arquivo })
  await ctx.dispose()
  return arquivo
}

// Quem está logado em cada mídia: pela PERMISSÃO, nunca pelo nome do cargo.
const QUEM = {
  helena: { email: `helena.duarte@${DOMINIO}`, descricao: 'a Admin da rede (todas as permissões, a rede inteira)' },
  bruna: { email: `bruna.lopes@${DOMINIO}`, descricao: 'quem tem a Agenda, o PDV, Clientes e o CRM em Gerenciar e o Copilot em Ver, na Aurora Jardins' },
  ana: { email: `ana.lima@${DOMINIO}`, descricao: 'quem tem o Atendimento e o Prontuário em Gerenciar e atende (sem a Agenda nem o Financeiro: vê as vistas pessoais)' },
  camila: { email: `camila.souza@${DOMINIO}`, descricao: 'quem tem o Atendimento e o Prontuário em Gerenciar e atende (sem a Agenda nem o Financeiro: vê as vistas pessoais)' },
  renata: { email: `renata.moraes@${DOMINIO}`, descricao: 'quem tem o Financeiro, a Agenda, o Estoque e a Equipe em Gerenciar e o Copilot em Ver, na Aurora Jardins' },
  beatriz: { email: `beatriz.nogueira@${DOMINIO}`, descricao: 'a cliente, no app da cliente (Beatriz Castro Nogueira, fictícia)' },
} satisfies Record<string, Quem>
const CLIENTE_DA_FICHA = 'Beatriz Castro Nogueira'

async function abrir(browser: Browser, quem: Quem, o: { celular?: boolean; video?: boolean } = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const estado = await sessao(quem.email)
  const ctx = await browser.newContext({
    baseURL: BASE, storageState: estado, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    viewport: o.celular ? CELULAR : o.video ? VIDEO : COMPUTADOR,
    deviceScaleFactor: o.video && !o.celular ? 1 : o.celular ? 3 : 2,
    ...(o.celular ? { isMobile: true, hasTouch: true } : {}),
    // O celular não usa o recordVideo (ele não escala: a tela 1× ficava num canto do
    // quadro); é filmado pelo screencast do CDP, em 1170×2532 (`filmar`).
    ...(o.video && !o.celular ? { recordVideo: { dir: PASTAS.brutos, size: VIDEO } } : {}),
  })
  return { ctx, page: await ctx.newPage() }
}

// ─── O índice ───────────────────────────────────────────────────────────────
type Entrada = { arquivo: string; mostra: string; caminho: string; quem: string }
const ARQ_INDICE = path.join(SAIDA, '..', 'indice.json')
function registrar(e: Entrada) {
  const atual: Record<string, Entrada> = fs.existsSync(ARQ_INDICE) ? JSON.parse(fs.readFileSync(ARQ_INDICE, 'utf8')) : {}
  atual[e.arquivo] = e
  fs.writeFileSync(ARQ_INDICE, JSON.stringify(atual, null, 1))
  const csv = (v: string) => `"${v.replace(/"/g, '""')}"`
  const linhas = ['arquivo;o que a tela mostra;caminho no sistema;quem estava logado',
    ...Object.values(atual).sort((a, b) => a.arquivo.localeCompare(b.arquivo, 'pt-BR')).map(x => [x.arquivo, x.mostra, x.caminho, x.quem].map(csv).join(';'))]
  // Com BOM: o Excel em português abre o UTF-8 com os acentos certos.
  fs.writeFileSync(path.join(SAIDA, 'Índice.csv'), '﻿' + linhas.join('\r\n') + '\r\n')
}

/** O nome do arquivo como a tela escreve, só com os caracteres proibidos no Windows trocados. */
const nomeDeArquivo = (s: string) => s.replace(/[/\\:*?"<>|]/g, '-')

/** A tela carregada e parada: as fontes, a rede quieta, sem "Carregando…". */
async function parada(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle').catch(() => {})
  await expect(page.getByText(/^Carregando/).filter({ visible: true })).toHaveCount(0, { timeout: 30_000 })
  await page.mouse.move(0, 0)
  // Os gráficos (recharts) se desenham por JS: espera a animação acabar.
  await page.waitForTimeout(await page.locator('.recharts-surface').count() ? 2500 : 700)
}

type Quem = { email: string; descricao: string }
async function foto(page: Page, nome: string, mostra: string, quem: Quem, o: { celular?: boolean; alvo?: import('@playwright/test').Locator } = {}) {
  await parada(page)
  const pasta = o.celular ? PASTAS.celular : PASTAS.computador
  fs.mkdirSync(pasta, { recursive: true })
  const arquivo = `${nomeDeArquivo(nome)}.png`
  const opcoes = { path: path.join(pasta, arquivo), animations: 'disabled' as const, caret: 'hide' as const }
  if (o.alvo) await o.alvo.screenshot(opcoes)
  else await page.screenshot(opcoes)
  const url = new URL(page.url())
  registrar({ arquivo: `Imagens/${o.celular ? 'Celular' : 'Computador'}/${arquivo}`, mostra, caminho: url.pathname + url.search, quem: quem.descricao })
}
/** A tela inteira e, junto, o recorte do elemento em destaque. */
async function fotoComRecorte(page: Page, nome: string, mostra: string, quem: Quem, alvo: import('@playwright/test').Locator, o: { celular?: boolean } = {}) {
  await foto(page, nome, mostra, quem, o)
  await foto(page, `${nome} - recorte`, `${mostra} (só o elemento em destaque)`, quem, { ...o, alvo })
}

const visivel = (l: import('@playwright/test').Locator) => l.filter({ visible: true }).first()
const botao = (page: Page, nome: string | RegExp) => visivel(page.getByRole('button', { name: nome, exact: typeof nome === 'string' }))
// A aba da tela (dentro do <main>: o menu lateral tem itens com o mesmo nome).
const aba = (page: Page, nome: string) => {
  const main = page.locator('main')
  return visivel(main.getByRole('tab', { name: nome, exact: true }).or(main.getByRole('link', { name: nome, exact: true })).or(main.getByRole('button', { name: nome, exact: true })))
}

// ─── Reconhecimento: o que cada tela diz (títulos, abas, botões) ─────────────
test('reconhecimento', async ({ browser }) => {
  test.skip(!process.env.MIDIAS_RECONHECER, 'só com MIDIAS_RECONHECER')
  aurora = await lerAurora()
  const quem = QUEM[(process.env.MIDIAS_QUEM ?? 'helena') as keyof typeof QUEM]
  const { ctx, page } = await abrir(browser, quem, { celular: quem === QUEM.beatriz })
  const J = `/${aurora.J.slug}`
  const rotas = (process.env.MIDIAS_RECONHECER === '1'
    ? ['/admin/dashboard', `${J}/dashboard`, `${J}/agenda`, `${J}/clients`, `${J}/documentos`, `${J}/planejamentos`, `${J}/injetaveis`, `${J}/pdv`, `${J}/inbox`, `${J}/oportunidades`,
      `${J}/procedures`, `${J}/pacotes`, `${J}/financeiro`, `${J}/financeiro/comissoes`, `${J}/estoque`, `${J}/reports`, `${J}/team`, `${J}/settings`, '/admin/automacoes', '/admin/settings']
    : (process.env.MIDIAS_RECONHECER ?? '').split(',').map(r => r.replace('{J}', J)))
  const saida: Record<string, unknown> = {}
  for (const r of rotas) {
    await page.goto(r)
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(800)
    saida[r] = await page.evaluate(() => {
      const t = (s: string) => [...document.querySelectorAll(s)].map(e => (e as HTMLElement).innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 40)
      return { url: location.pathname + location.search, h1: t('main h1'), h2: t('main h2'), tabs: t('[role=tab], [role=tablist] a, nav[aria-label] a'), botoes: t('button').slice(0, 40), links: t('a').slice(0, 40), texto: (document.querySelector('main') ?? document.body).innerText.slice(0, 1500) }
    })
  }
  fs.writeFileSync(path.join(SAIDA, '..', 'reconhecimento.json'), JSON.stringify(saida, null, 1))
  await ctx.close()
})

// ─── Exploração: passos de um JSON, com foto e os botões depois de cada um ────
test('exploração', async ({ browser }) => {
  test.skip(!process.env.MIDIAS_EXPLORAR, 'só com MIDIAS_EXPLORAR (arquivo JSON de passos)')
  aurora = await lerAurora()
  const plano = JSON.parse(fs.readFileSync(process.env.MIDIAS_EXPLORAR!, 'utf8')) as { quem: keyof typeof QUEM; celular?: boolean; passos: Record<string, string>[] }
  const quem = QUEM[plano.quem]
  const { ctx, page } = await abrir(browser, quem, { celular: plano.celular })
  const pasta = path.join(SAIDA, '..', 'explorar')
  fs.rmSync(pasta, { recursive: true, force: true }); fs.mkdirSync(pasta, { recursive: true })
  const log: unknown[] = []
  let n = 0
  for (const p of plano.passos) {
    n++
    try {
      if (p.goto) await page.goto(p.goto.replace('{J}', `/${aurora.J.slug}`).replace('{M}', `/${aurora.M.slug}`))
      if (p.botao) await botao(page, p.exato === 'nao' ? new RegExp(p.botao) : p.botao).click({ timeout: 10_000 })
      if (p.texto) await visivel(page.getByText(p.texto, { exact: p.exato !== 'nao' })).click({ timeout: 10_000 })
      if (p.css) await visivel(page.locator(p.css)).click({ timeout: 10_000 })
      if (p.preencher) await visivel(page.locator(p.preencher)).fill(p.valor ?? '', { timeout: 10_000 })
      if (p.escolher) await page.locator(p.escolher).nth(Number(p.qual ?? 0)).selectOption(p.indice ? { index: Number(p.indice) } : { label: p.valor }, { timeout: 10_000 })
      if (p.tecla) await page.keyboard.press(p.tecla)
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.waitForTimeout(Number(p.espera ?? 900))
    } catch (e) { log.push({ n, passo: p, erro: String(e).slice(0, 300) }) }
    await page.screenshot({ path: path.join(pasta, `${String(n).padStart(2, '0')}.png`), fullPage: p.inteira === 'sim' })
    log.push({ n, passo: p, url: page.url(), botoes: await page.evaluate(() => [...document.querySelectorAll('button, a, [role=tab], [role=dialog] h2, input, select, textarea')].filter(e => (e as HTMLElement).offsetParent).map(e => (e.tagName === 'INPUT' || e.tagName === 'SELECT' || e.tagName === 'TEXTAREA') ? `${e.tagName}#${e.id}[${(e as HTMLInputElement).name}](${(e as HTMLInputElement).placeholder ?? ''})` : (e as HTMLElement).innerText.trim().replace(/\s+/g, ' ').slice(0, 70)).filter(Boolean).slice(-90)) })
  }
  fs.writeFileSync(path.join(pasta, 'log.json'), JSON.stringify(log, null, 1))
  await ctx.close()
})

// ─── As fotos do computador ─────────────────────────────────────────────────
const J = () => `/${aurora.J.slug}`
test.beforeAll(async () => { aurora = await lerAurora() })

test('painéis', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto('/admin/dashboard?period=last_month')
  await expect(page.getByRole('heading', { name: 'Visão geral da rede' })).toBeVisible()
  await foto(page, 'Dashboard - Visão geral da rede', 'O painel da rede inteira no mês anterior (novembro): receita, despesas, atendimentos, clientes e o que está em andamento hoje nas duas unidades.', QUEM.helena)
  await page.goto(`${J()}/dashboard`)
  await expect(page.getByRole('heading', { name: 'Agenda de hoje' })).toBeVisible()
  await foto(page, 'Dashboard', 'O painel da unidade Aurora Jardins: faturamento, a agenda de hoje, os procedimentos mais procurados e os clientes do mês.', QUEM.helena)
  await ctx.close()
})

test('agenda', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto(`${J()}/agenda`)
  await expect(botao(page, 'Agendar')).toBeVisible()
  await foto(page, 'Agenda - Dia', 'A agenda do dia da Aurora Jardins, uma coluna por profissional.', QUEM.helena)
  // "Sala" e "Profissional" são filtros (uma lista para marcar), não outra visão da agenda.
  await botao(page, 'Semana').click()
  await foto(page, 'Agenda - Semana', 'A agenda da semana da Aurora Jardins.', QUEM.helena)
  await botao(page, 'Mês').click()
  await foto(page, 'Agenda - Mês', 'A agenda do mês da Aurora Jardins, com a ocupação de cada dia.', QUEM.helena)
  await ctx.close()
})

test('clientes e a ficha', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto(`${J()}/clients`)
  await expect(page.getByText(CLIENTE_DA_FICHA).first()).toBeVisible()
  await foto(page, 'Clientes', 'A lista de clientes da rede, com a situação e a última visita de cada uma.', QUEM.helena)
  await page.getByText(CLIENTE_DA_FICHA).first().click()
  await expect(page.getByRole('heading', { name: CLIENTE_DA_FICHA })).toBeVisible()
  for (const [nomeDaAba, mostra] of [
    ['Visão geral', 'A ficha da cliente: o resumo, os próximos horários, os pontos e o que ela já fez.'],
    ['Histórico', 'A ficha da cliente: o histórico de atendimentos.'],
    ['Planejamento', 'A ficha da cliente: os planos de tratamento e os pacotes.'],
    ['Prontuário', 'A ficha da cliente: o prontuário, com a ficha de saúde e as evoluções.'],
    ['Financeiro', 'A ficha da cliente: os pagamentos, o que está em aberto e os pontos.'],
    ['Documentos', 'A ficha da cliente: os termos e contratos, assinados e pendentes.'],
    ['Dados', 'A ficha da cliente: o cadastro.'],
  ] as const) {
    await aba(page, nomeDaAba).click()
    await foto(page, `Clientes - ${nomeDaAba}`, mostra, QUEM.helena)
  }
  await ctx.close()
})

test('listas do atendimento e do comercial', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  const telas: [string, string, string, string][] = [
    [`${J()}/documentos?period=last_month`, 'Documentos', 'Documentos', 'Os termos e contratos emitidos em novembro, com a situação de cada um (assinado, pendente).'],
    [`${J()}/planejamentos`, 'Tratamentos', 'Tratamentos', 'Os planos de tratamento: em montagem, propostos, aceitos e concluídos.'],
    [`${J()}/injetaveis`, 'Injetáveis', 'Injetáveis', 'Os planejamentos de injetáveis das clientes.'],
    [`${J()}/pdv`, 'PDV', 'PDV', 'O PDV: as comandas abertas para receber.'],
    [`${J()}/oportunidades`, 'Oportunidades', 'Oportunidades', 'O quadro de oportunidades (CRM), uma coluna por etapa do funil.'],
    [`${J()}/procedures`, 'Procedimentos', 'Procedimentos', 'O catálogo de procedimentos, com duração, preço e comissão.'],
    [`${J()}/pacotes`, 'Pacotes', 'Pacotes', 'Os pacotes de sessões à venda.'],
    [`${J()}/estoque`, 'Estoque', 'Estoque', 'Os produtos do estoque, com o saldo de cada unidade.'],
    [`${J()}/team`, 'Equipe', 'Equipe', 'A equipe, com o cargo, as unidades e a comissão de cada pessoa.'],
    ['/admin/automacoes', 'Automações', 'Automações', 'A lista de automações da rede.'],
  ]
  for (const [rota, titulo, nome, mostra] of telas) {
    await page.goto(rota)
    await expect(page.locator('main h1, main h2').filter({ hasText: titulo }).first()).toBeVisible()
    await foto(page, nome, mostra, QUEM.helena)
  }
  await page.goto(`${J()}/pdv?fechar=1`)
  await expect(page.getByRole('heading', { name: /Fechamento do dia/ })).toBeVisible()
  await foto(page, 'Fechamento do dia', 'O fechamento do caixa do dia, por forma de pagamento.', QUEM.helena)
  await ctx.close()
})

test('financeiro', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto(`${J()}/financeiro?period=last_month`)
  await expect(page.getByRole('heading', { name: 'Financeiro', exact: true })).toBeVisible()
  for (const [nomeDaAba, mostra] of [
    ['Resumo', 'O resumo do financeiro do mês anterior (novembro): receita, despesa, resultado e o fluxo de caixa.'],
    ['A receber', 'O que a unidade tem a receber: parcelas do crediário e recebíveis do cartão.'],
    ['A pagar', 'As despesas a pagar.'],
    ['Movimentações', 'O extrato: cada entrada e saída do período.'],
    ['Comissões', 'As comissões de cada profissional, para fechar e pagar.'],
  ] as const) {
    await aba(page, nomeDaAba).click()
    await foto(page, `Financeiro - ${nomeDaAba}`, mostra, QUEM.helena)
  }
  await ctx.close()
})

test('relatórios', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto(`${J()}/reports?period=last_month`)
  for (const nomeDaAba of ['Visão Geral', 'Financeiro', 'Vendas', 'Agenda', 'Clientes', 'Procedimentos', 'Profissionais', 'Estoque', 'Oportunidades']) {
    await aba(page, nomeDaAba).click()
    await foto(page, `Relatórios - ${nomeDaAba}`, `O relatório ${nomeDaAba} da Aurora Jardins, no mês anterior (novembro).`, QUEM.helena)
  }
  await ctx.close()
})

test('configurações', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto(`${J()}/settings`)
  await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible()
  await foto(page, 'Configurações - Unidade', 'A configuração da unidade: dados, horário de funcionamento e salas.', QUEM.helena)
  await aba(page, 'Cargos').click()
  await foto(page, 'Configurações - Cargos', 'Os cargos da rede e a matriz de permissões por módulo (Ver, Gerenciar).', QUEM.helena)
  await page.goto('/admin/settings')
  await aba(page, 'Fidelidade').click()
  await foto(page, 'Configurações - Fidelidade', 'A configuração do programa de fidelidade: pontos por real, resgate e recompensas.', QUEM.helena)
  await aba(page, 'Documentos').click()
  await foto(page, 'Configurações - Documentos', 'Os modelos de termos e contratos da rede.', QUEM.helena)
  await ctx.close()
})

// ─── Mais fotos do computador ───────────────────────────────────────────────
const PLANO_DA_BEATRIZ = 'a5e7529e-168d-4ade-a5e7-f9d12653da0e'
const MAPA_DA_BEATRIZ = 'ab072e55-13f6-4ebc-b94b-72e3c52a3cbf'
const CODIGO_DO_CONTRATO = 'SNXH-VT6Y-0SDS'

test('detalhes', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto(`${J()}/planejamentos/${PLANO_DA_BEATRIZ}`)
  await expect(page.getByRole('heading', { name: 'Harmonização: toxina e lábios' })).toBeVisible()
  await foto(page, 'Tratamentos - Harmonização: toxina e lábios', 'Um plano de tratamento aceito: o aceite, os documentos assinados, o pagamento em parcelas e as sessões realizadas.', QUEM.helena)

  await page.goto(`${J()}/injetaveis/${MAPA_DA_BEATRIZ}`)
  await expect(page.getByText('16/06/2026 · Dra. Ana Lima').first()).toBeVisible()
  await foto(page, 'Injetáveis - Toxina · full face', 'O mapa de injetáveis de uma cliente: os pontos de aplicação no rosto, a dose de cada um e as aplicações anteriores.', QUEM.helena)

  await page.goto(`${J()}/inbox`)
  await visivel(page.getByRole('button', { name: /Bruno Campos/ })).click()
  await page.waitForTimeout(1500)
  await foto(page, 'Inbox', 'A caixa de entrada das conversas (WhatsApp e redes sociais) das duas unidades, com uma conversa aberta.', QUEM.helena)

  await page.goto(`${J()}/oportunidades`)
  await visivel(page.getByText('Carolina Almeida', { exact: true })).click()
  const dialogo = visivel(page.getByRole('dialog'))
  await expect(dialogo.getByText('Editar oportunidade')).toBeVisible()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await fotoComRecorte(page, 'Oportunidades - Editar oportunidade', 'Uma oportunidade aberta: contato, procedimentos de interesse, origem, etapa do funil e valor estimado.', QUEM.helena, dialogo)
  await page.keyboard.press('Escape')

  await page.goto(`${J()}/estoque`)
  await botao(page, 'Movimentar').click()
  await page.waitForTimeout(1200)
  await foto(page, 'Estoque - Gerenciar estoque', 'A movimentação do estoque de um produto: entrada, transferência, ajuste ou perda, com lote, validade e custo.', QUEM.helena)
  await page.keyboard.press('Escape')

  await page.goto('/admin/settings')
  await aba(page, 'Comissões e taxas').click()
  await foto(page, 'Configurações - Comissões e taxas', 'As regras de comissão e as taxas das maquininhas da rede.', QUEM.helena)

  await page.goto(`/verificar/${CODIGO_DO_CONTRATO}`)
  await expect(page.locator('h1').first()).toBeVisible()
  await foto(page, 'Documento autêntico', 'A página pública que confere a autenticidade de um documento assinado pelo código impresso nele.', QUEM.helena)
  await ctx.close()
})

test('assinatura de documento', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  const { data: doc } = await db.from('issued_documents').select('id').eq('tenant_id', aurora.tenant).eq('status', 'PENDENTE')
    .eq('title', 'Termo de consentimento: toxina botulínica').limit(1).single<{ id: string }>()
  await page.goto(`${J()}/documentos/${doc!.id}/assinar`)
  await page.waitForTimeout(1200)
  await foto(page, 'Documentos - Termo de consentimento: toxina botulínica', 'A assinatura de um termo de consentimento na tela, com a cliente presente.', QUEM.helena)
  await ctx.close()
})

test('automação', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.helena)
  await page.goto('/admin/automacoes')
  await botao(page, /Começar por um modelo|Usar um modelo/).click()
  await expect(visivel(page.getByRole('button', { name: 'Usar este modelo' }))).toBeVisible()
  await foto(page, 'Automações - Modelos de automação', 'Os modelos de automação prontos para a rede usar: reativação, aniversário, retorno e lembrete.', QUEM.helena)
  await visivel(page.getByRole('button', { name: 'Usar este modelo' })).click()
  await page.waitForTimeout(1500)
  await foto(page, 'Automações - Reativação de quem sumiu', 'O editor de uma automação criada a partir de um modelo: o gatilho, a busca das clientes e a mensagem.', QUEM.helena)
  await ctx.close()
})

test('vistas pessoais', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.ana)
  await page.goto(`${J()}/agenda`)
  await foto(page, 'Minha agenda', 'A agenda pessoal de quem atende: só os próprios horários.', QUEM.ana)
  await page.goto(`${J()}/financeiro/comissoes`)
  await foto(page, 'Minhas comissões', 'As comissões pessoais de quem atende: o lançado, o pago e o extrato.', QUEM.ana)
  await ctx.close()
})

// ─── O app da cliente, no celular ───────────────────────────────────────────
test('app da cliente', async ({ browser }) => {
  const q = QUEM.beatriz
  const { ctx, page } = await abrir(browser, q, { celular: true })
  const C = `${J()}/cliente`
  const cel = { celular: true }
  await page.goto(`${C}/home`)
  await expect(page.getByRole('heading', { name: 'Olá, Beatriz!' })).toBeVisible()
  await foto(page, 'Início', 'A tela inicial do app da cliente: os pontos, o próximo horário e os atendimentos para avaliar.', q, cel)
  await page.goto(`${C}/fidelidade`)
  await foto(page, 'Início - Meus pontos', 'Os pontos da cliente no app: o saldo, as recompensas para trocar e o extrato.', q, cel)
  await page.goto(`${C}/agendamentos`)
  await foto(page, 'Agenda', 'Os horários da cliente no app: os próximos e o histórico.', q, cel)
  await page.goto(`${C}/agendamentos/novo`)
  await expect(page.getByRole('heading', { name: 'Novo agendamento' })).toBeVisible()
  await foto(page, 'Agenda - Novo agendamento', 'O agendamento pelo app: a cliente escolhe a unidade e o procedimento.', q, cel)
  await page.goto(`${C}/historico`)
  await foto(page, 'Histórico - Procedimentos', 'O histórico da cliente no app: os procedimentos feitos.', q, cel)
  await visivel(page.getByRole('button', { name: /^Pagamentos/ })).click()
  await foto(page, 'Histórico - Pagamentos', 'O histórico da cliente no app: os pagamentos.', q, cel)
  await page.goto(`${C}/financeiro`)
  await foto(page, 'Financeiro', 'O financeiro da cliente no app: o total investido e as parcelas a vencer.', q, cel)
  await page.goto(`${C}/planos/${PLANO_DA_BEATRIZ}`)
  await foto(page, 'Harmonização: toxina e lábios', 'O plano de tratamento no app da cliente: as sessões, os pagamentos e os documentos.', q, cel)
  await page.goto(`${C}/documentos`)
  await foto(page, 'Perfil - Documentos', 'Os documentos da cliente no app: para assinar e assinados.', q, cel)
  await page.goto(`${C}/perfil`)
  await foto(page, 'Perfil', 'O perfil da cliente no app: os dados pessoais e o pedido dos dados (LGPD).', q, cel)
  await ctx.close()
})

// ─── Os vídeos ──────────────────────────────────────────────────────────────
/** Um cursor desenhado na página: o vídeo do Playwright não mostra o do sistema. */
function cursorDaGravacao() {
  const pintar = () => {
    if (document.getElementById('cursor-da-gravacao')) return
    const c = document.createElement('div')
    c.id = 'cursor-da-gravacao'
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" fill="#1d1d1f" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    Object.assign(c.style, { position: 'fixed', left: '-40px', top: '-40px', zIndex: '2147483647', pointerEvents: 'none', transition: 'transform 80ms' })
    document.documentElement.appendChild(c)
    addEventListener('mousemove', e => { c.style.left = `${e.clientX - 3}px`; c.style.top = `${e.clientY - 2}px` }, true)
    addEventListener('mousedown', () => { c.style.transform = 'scale(.85)' }, true)
    addEventListener('mouseup', () => { c.style.transform = '' }, true)
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', pintar)
  else pintar()
}

type Filmagem = { page: Page; ctx: BrowserContext; pronto: () => void }
/** Grava o que o `roteiro` faz e converte para MP4 (H.264, sem áudio), sem o começo em branco. */
async function filmar(browser: Browser, quem: Quem, nome: string, mostra: string, roteiro: (f: Filmagem) => Promise<void>, o: { celular?: boolean } = {}) {
  fs.mkdirSync(PASTAS.brutos, { recursive: true })
  // Celular: o screencast do CDP sai na escala do navegador, e só com o
  // --force-device-scale-factor=3 ele entrega a tela inteira em 1170×2532 (sem a
  // flag, 390×844). Por isso o celular é filmado num navegador próprio.
  const navegador = o.celular ? await chromium.launch({ args: ['--force-device-scale-factor=3'] }) : null
  const { ctx, page } = await abrir(navegador ?? browser, quem, { video: true, celular: o.celular })
  if (!o.celular) await ctx.addInitScript(cursorDaGravacao)
  const t0 = Date.now()
  let inicio = 0
  let inicioEpoca = 0
  let caminho = ''
  const pasta = o.celular ? PASTAS.videosCelular : PASTAS.videos
  fs.mkdirSync(pasta, { recursive: true })
  const arquivo = `${nomeDeArquivo(nome)}.mp4`

  // Cada quadro do screencast chega com o seu instante (metadata.timestamp, em
  // segundos de época); o ffmpeg monta o vídeo no tempo real.
  const quadros: { arq: string; t: number }[] = []
  const pastaQuadros = path.join(PASTAS.brutos, `quadros-${Date.now()}`)
  const cdp = o.celular ? await ctx.newCDPSession(page) : null
  if (cdp) {
    fs.mkdirSync(pastaQuadros, { recursive: true })
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const arq = path.join(pastaQuadros, `q${String(quadros.length).padStart(5, '0')}.jpg`)
      fs.writeFileSync(arq, Buffer.from(data, 'base64'))
      quadros.push({ arq, t: metadata.timestamp ?? Date.now() / 1000 })
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: 1170, maxHeight: 2532, everyNthFrame: 1 })
  }

  await roteiro({ page, ctx, pronto: () => { inicio = (Date.now() - t0) / 1000; inicioEpoca = Date.now() / 1000; caminho = new URL(page.url()).pathname } })
  await page.waitForTimeout(1500)

  if (cdp) {
    await cdp.send('Page.stopScreencast').catch(() => {})
    const fim = Date.now() / 1000
    await ctx.close()
    await navegador!.close()
    const [larg, alt] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', quadros[0]!.arq]).toString().trim().split(',').map(Number)
    if (larg !== 1170 || alt !== 2532) throw new Error(`O screencast saiu em ${larg}×${alt}, não em 1170×2532.`)
    // Do instante "pronto" (menos 0,3 s) ao fim, cada quadro dura até o próximo.
    const corte = inicioEpoca - 0.3
    const primeiro = Math.max(0, quadros.findLastIndex(q => q.t <= corte))
    const usados = quadros.slice(primeiro)
    // Cada quadro vai para a casa de 1/30 s mais perto do seu instante (sem repetir
    // casa), e dura até a casa do seguinte. Sem isso, o tique do screencast (~34 ms)
    // contra o de 33,3 ms do vídeo repetia um quadro e pulava o próximo a cada seis.
    const casas: number[] = []
    for (const q of usados) casas.push(Math.max(Math.round((Math.max(q.t, corte) - corte) * 30), (casas.at(-1) ?? -1) + 1))
    const casaFim = Math.max(Math.round((fim - corte) * 30), (casas.at(-1) ?? 0) + 1)
    // "option framerate 30": sem ela a imagem entra na base de tempo de 1/25 s, e as
    // durações de 1/30 s viravam quadro repetido seguido de quadro pulado.
    const lista = usados.map((q, i) => `file '${q.arq.replace(/\\/g, '/')}'\noption framerate 30\nduration ${(((casas[i + 1] ?? casaFim) - casas[i]!) / 30).toFixed(6)}`)
    lista.push(`file '${usados[usados.length - 1]!.arq.replace(/\\/g, '/')}'\noption framerate 30`)
    const arqLista = path.join(pastaQuadros, 'lista.txt')
    fs.writeFileSync(arqLista, lista.join('\n') + '\n')
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', arqLista,
      '-vf', 'fps=30,scale=1170:2532:flags=lanczos:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-an', '-movflags', '+faststart', path.join(pasta, arquivo)])
  } else {
    const video = page.video()!
    await ctx.close()
    const bruto = await video.path()
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', Math.max(0, inicio - 0.3).toFixed(2), '-i', bruto,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', path.join(pasta, arquivo)])
  }
  // Os trechos de rolagem, em segundos do vídeo: é onde se confere o movimento.
  if (cdp) fs.writeFileSync(path.join(PASTAS.brutos, `rolagens-${nomeDeArquivo(nome)}.json`), JSON.stringify(ROLAGENS.map(r => ({ de: +(r.de - inicioEpoca + 0.3).toFixed(2), ate: +(r.ate - inicioEpoca + 0.3).toFixed(2) }))))
  registrar({ arquivo: `Vídeos/${o.celular ? 'Celular' : 'Computador'}/${arquivo}`, mostra, caminho, quem: quem.descricao })
}

type Alvo = import('@playwright/test').Locator
/** Leva o cursor até o elemento, devagar, e clica. */
async function clicar(page: Page, alvo: Alvo, pausa = 700) {
  await alvo.scrollIntoViewIfNeeded()
  const caixa = await alvo.boundingBox()
  if (caixa) await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2, { steps: 22 })
  await page.waitForTimeout(250)
  await alvo.click()
  await page.waitForTimeout(pausa)
}
// ─── O celular: rolagem e toque no ritmo de quem usa ─────────────────────────
/** Os trechos de rolagem do vídeo do celular (instante de época de início e fim). */
const ROLAGENS: { de: number; ate: number }[] = []
/** Rola de 40 em 40 px, um passo a cada ~16 ms, até o alvo ficar na faixa visível. */
async function rolarSuave(page: Page, alvo: Alvo) {
  await alvo.waitFor({ state: 'visible' })
  const topo = 110
  const base = CELULAR.height - 150
  await page.mouse.move(CELULAR.width / 2, CELULAR.height / 2)
  let de = 0
  // Mede a distância uma vez e rola em passos fixos; no fim, confere e acerta.
  for (let volta = 0; volta < 3; volta++) {
    const caixa = await alvo.boundingBox()
    if (!caixa) break
    const centro = caixa.y + caixa.height / 2
    const falta = centro < topo ? centro - topo : centro > base ? centro - (topo + base) / 2 : 0
    if (Math.abs(falta) < 1) break
    if (!de) de = Date.now() / 1000
    let resta = falta
    while (Math.abs(resta) >= 1) {
      const delta = Math.sign(resta) * Math.min(40, Math.abs(resta))
      await page.mouse.wheel(0, delta)
      resta -= delta
      await page.waitForTimeout(16)
    }
    await page.waitForTimeout(120)
    const depois = await alvo.boundingBox()
    if (!depois || Math.abs(depois.y - caixa.y) < 1) break // a página não rola mais
  }
  if (de) { ROLAGENS.push({ de, ate: Date.now() / 1000 }); await page.waitForTimeout(350) }
}
/** Toque no celular: rola até o alvo, para um instante, toca e espera a tela assentar. */
async function tocar(page: Page, alvo: Alvo, pausa = 1200) {
  await rolarSuave(page, alvo)
  await page.waitForTimeout(450)
  await alvo.tap()
  await page.waitForLoadState('load').catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(pausa)
}
async function digitar(page: Page, alvo: Alvo, texto: string) {
  await clicar(page, alvo, 200)
  await alvo.pressSequentially(texto, { delay: 65 })
  await page.waitForTimeout(600)
}
/** Escolhe a opção pelo começo do texto (a opção traz duração e preço: "Limpeza de pele profunda — 90min — R$ 230,00") ou pela posição. */
async function escolher(page: Page, alvo: Alvo, valor: { comeco?: string; index?: number }) {
  await alvo.scrollIntoViewIfNeeded()
  const caixa = await alvo.boundingBox()
  if (caixa) await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2, { steps: 22 })
  await page.waitForTimeout(300)
  let index = valor.index
  if (valor.comeco !== undefined) {
    const textos = await alvo.locator('option').allTextContents()
    index = textos.findIndex(t => t.trim().startsWith(valor.comeco!))
    expect(index, `a opção "${valor.comeco}" em ${textos.join(' | ')}`).toBeGreaterThan(-1)
  }
  await alvo.selectOption({ index })
  await page.waitForTimeout(900)
}
async function entrar(page: Page, rota: string) {
  await page.goto(rota)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle').catch(() => {})
  await expect(page.getByText(/^Carregando/).filter({ visible: true })).toHaveCount(0, { timeout: 30_000 })
  await page.mouse.move(960, 560)
  await page.waitForTimeout(400)
}

test('vídeo: agendar', async ({ browser }) => {
  const q = QUEM.bruna
  await filmar(browser, q, 'Agenda - Novo agendamento', 'Agendar uma cliente pela agenda: a cliente, o procedimento, a profissional, a sala e o horário.', async ({ page, pronto }) => {
    await entrar(page, `${J()}/agenda`)
    pronto()
    await page.waitForTimeout(1500)
    await clicar(page, botao(page, 'Agendar'), 1200)
    const d = visivel(page.getByRole('dialog'))
    await digitar(page, d.getByPlaceholder('Buscar cliente por nome ou telefone…'), 'Mariana And')
    await clicar(page, visivel(d.getByRole('button', { name: /Mariana Andrade Martins/ })), 900)
    await escolher(page, d.locator('#ag-procedimento'), { comeco: 'Limpeza de pele profunda' })
    await escolher(page, d.locator('#ag-profissional'), { index: 1 })
    if (await d.locator('#ag-sala').isVisible().catch(() => false)) await escolher(page, d.locator('#ag-sala'), { index: 1 })
    await clicar(page, d.locator('#ag-quando'), 300)
    await d.locator('#ag-quando').fill('2026-12-03T10:00')
    await page.waitForTimeout(1500)
    const proximo = visivel(d.getByRole('button', { name: /^Usar o próximo livre/ }))
    if (await proximo.isVisible().catch(() => false)) await clicar(page, proximo, 1200)
    await digitar(page, d.locator('#ag-notas'), 'Primeira limpeza de pele; prefere manhã.')
    await clicar(page, visivel(d.getByRole('button', { name: 'Confirmar agendamento' })), 2500)
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15_000 })
    await page.waitForTimeout(2000)
  })
})

test('vídeo: atender e concluir', async ({ browser }) => {
  const q = QUEM.camila
  const { data: ag } = await db.from('appointments').select('id, clients!inner(name)').eq('branch_id', aurora.J.id).eq('clients.name', 'Laura Oliveira')
    .gte('scheduled_at', '2026-12-01T03:00:00Z').lt('scheduled_at', '2026-12-02T03:00:00Z').in('status', ['CONFIRMED', 'SCHEDULED', 'ARRIVED'])
    .order('scheduled_at').limit(1).single<{ id: string }>()
  await filmar(browser, q, 'Agenda - Atendimento - Finalizar atendimento', 'Um atendimento do começo ao fim: iniciar, registrar a evolução e o insumo usado, e finalizar.', async ({ page, pronto }) => {
    await entrar(page, `${J()}/agenda`)
    pronto()
    await page.waitForTimeout(1500)
    await clicar(page, visivel(page.getByText('Laura Oliveira')), 2000)
    await expect(page).toHaveURL(new RegExp(ag!.id))
    await page.waitForTimeout(1200)
    await clicar(page, botao(page, 'Iniciar atendimento'), 1500)
    const mesmoAssim = visivel(page.getByRole('button', { name: 'Iniciar mesmo assim' }))
    if (await mesmoAssim.isVisible().catch(() => false)) await clicar(page, mesmoAssim, 1500)
    await expect(botao(page, 'Finalizar atendimento')).toBeVisible({ timeout: 15_000 })

    // As fotos do atendimento em andamento (computador, 1440), numa aba à parte: nada se grava nela.
    const { ctx: c2, page: p2 } = await abrir(browser, q)
    await p2.goto(`${J()}/agenda/${ag!.id}`)
    await expect(botao(p2, 'Finalizar atendimento')).toBeVisible()
    await foto(p2, 'Agenda - Atendimento', 'A tela do atendimento em andamento: a ficha de saúde, o tratamento, os insumos, a evolução e as fotos.', q)
    await p2.locator('#avaliacao-evolucao').fill('Hidratação facial com máscara calmante. Pele responde bem, sem vermelhidão.')
    await botao(p2, 'Finalizar atendimento').click()
    const dlg = visivel(p2.getByRole('dialog'))
    await expect(dlg.getByText('Finalizar atendimento')).toBeVisible()
    await fotoComRecorte(p2, 'Agenda - Atendimento - Finalizar atendimento', 'A confirmação ao finalizar o atendimento: a evolução que vai ao prontuário.', q, dlg)
    await c2.close()

    await digitar(page, page.locator('#avaliacao-evolucao'), 'Hidratação facial com máscara calmante. Pele responde bem, sem vermelhidão.')
    // O insumo do procedimento já vem na lista (a máscara, 25 g): o cursor passa por ele.
    const insumo = visivel(page.getByText('Máscara calmante 500 g'))
    await insumo.scrollIntoViewIfNeeded()
    const caixa = await insumo.boundingBox()
    if (caixa) await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2, { steps: 22 })
    await page.waitForTimeout(1800)
    await clicar(page, botao(page, 'Finalizar atendimento'), 1500)
    await clicar(page, visivel(page.getByRole('button', { name: 'Confirmar conclusão' })), 3000)
    await page.waitForTimeout(2000)
  })
})

test('vídeo: receber dividindo', async ({ browser }) => {
  const q = QUEM.bruna
  await filmar(browser, q, 'PDV - Receber - Dividir o pagamento', 'Receber uma comanda no PDV dividindo o pagamento em Pix e cartão de crédito em 2x.', async ({ page, pronto }) => {
    await entrar(page, `${J()}/pdv`)
    pronto()
    await page.waitForTimeout(1500)
    await clicar(page, visivel(page.getByRole('button', { name: /Laura Oliveira/ }).or(page.getByRole('link', { name: /Laura Oliveira/ }))), 2000)
    await clicar(page, visivel(page.getByText('Pix', { exact: true })), 900)
    await clicar(page, botao(page, 'Dividir o pagamento'), 1000)
    await escolher(page, page.locator("select[aria-label='2ª forma']"), { comeco: 'Crédito' })
    await digitar(page, page.locator("input[aria-label='Valor da 2ª forma']"), '100,00')
    await escolher(page, page.locator("select[aria-label='Vezes no cartão da 2ª forma']"), { comeco: '2x' })
    await clicar(page, botao(page, /^Receber R\$/), 3000)
    await expect(page.getByText(/^Recebido R\$/)).toBeVisible()
    await page.waitForTimeout(2000)
  })
})

test('foto: PDV com comanda', async ({ browser }) => {
  const { ctx, page } = await abrir(browser, QUEM.bruna)
  await page.goto(`${J()}/pdv`)
  await visivel(page.getByRole('button', { name: /Vanessa Siqueira Borges/ }).or(page.getByRole('link', { name: /Vanessa Siqueira Borges/ }))).click()
  await expect(page.getByText(/Comanda nº/)).toBeVisible()
  await foto(page, 'PDV - Receber', 'Uma comanda aberta no PDV: o que está nela, o desconto, os pontos e as formas de pagamento.', QUEM.bruna)
  await ctx.close()
})

test('vídeo: montar e aceitar o plano', async ({ browser }) => {
  const q = QUEM.helena
  await filmar(browser, q, 'Tratamentos - Novo plano', 'Montar um plano de tratamento para uma cliente, sessão por sessão, e registrar o aceite.', async ({ page, pronto }) => {
    await entrar(page, `${J()}/planejamentos`)
    pronto()
    await page.waitForTimeout(1500)
    await clicar(page, botao(page, /Novo plano/), 1200)
    await digitar(page, page.locator('#novo-plano-nome'), 'Rejuvenescimento com bioestimulador')
    await digitar(page, page.locator('#novo-plano-cliente'), 'Isabela Mon')
    await clicar(page, visivel(page.getByText(/^Isabela Monteiro/)), 900)
    await clicar(page, botao(page, 'Criar'), 3000)
    await expect(page.getByRole('heading', { name: 'Rejuvenescimento com bioestimulador' })).toBeVisible()
    const procs = () => page.locator('main select:has(option:has-text("Selecionar procedimento"))')
    await clicar(page, botao(page, 'Nova sessão'), 900)
    await clicar(page, page.locator('main button:has-text("Adicionar procedimento")').last(), 900)
    await escolher(page, procs().last(), { comeco: 'Bioestimulador de colágeno' })
    await clicar(page, page.locator('main button:has-text("Nova sessão")').last(), 900)
    await clicar(page, page.locator('main button:has-text("Adicionar procedimento")').last(), 900)
    await escolher(page, procs().last(), { comeco: 'Skinbooster' })
    await digitar(page, page.locator("textarea[placeholder^='Recomendações']"), 'Flacidez leve no terço inferior. Bioestimulador primeiro; skinbooster 30 dias depois.')
    await clicar(page, botao(page, 'Salvar plano'), 2500)
    await clicar(page, botao(page, 'Aceitar plano'), 3500)
    await expect(page.getByText(/Aceito em/).first()).toBeVisible()
    await page.mouse.wheel(0, 400)
    await page.waitForTimeout(2500)
  })
})

test('vídeo: mover a oportunidade', async ({ browser }) => {
  const q = QUEM.bruna
  await filmar(browser, q, 'Oportunidades - Mover para a etapa', 'O quadro de oportunidades: abrir uma oportunidade e levá-la para a próxima etapa do funil.', async ({ page, pronto }) => {
    await entrar(page, `${J()}/oportunidades`)
    pronto()
    await page.waitForTimeout(2000)
    const card = visivel(page.locator('[draggable="true"]').filter({ hasText: 'Alice Castro' }))
    await clicar(page, card.getByText('Alice Castro', { exact: true }), 2500)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(1000)
    await clicar(page, card.getByRole('button', { name: 'Ações da oportunidade' }), 1200)
    await clicar(page, visivel(page.locator('[data-mover-para-etapa]').getByText('Em contato', { exact: true })), 2500)
    await page.waitForTimeout(2000)
  })
})

test('vídeo: vender produto', async ({ browser }) => {
  const q = QUEM.bruna
  await filmar(browser, q, 'PDV - Nova venda - Produto', 'Vender produtos no PDV: a cliente, os produtos, quem vendeu e a forma de pagamento.', async ({ page, pronto }) => {
    await entrar(page, `${J()}/pdv`)
    pronto()
    await page.waitForTimeout(1500)
    await clicar(page, visivel(page.getByText('Nova venda', { exact: true })), 1500)
    await digitar(page, page.locator('#cliente-da-venda'), 'Adriana Vieira')
    await clicar(page, visivel(page.getByText(/^Adriana Vieira Soares/)), 2000)
    await clicar(page, botao(page, 'Produto'), 1200)
    await clicar(page, botao(page, 'Adicionar produto'), 1000)
    const produtos = page.locator('[data-nova-venda] select').filter({ has: page.locator('option', { hasText: /em estoque/ }) })
    await escolher(page, produtos.last(), { index: 2 })
    const vendeu = page.locator('[data-nova-venda] select').filter({ has: page.locator('option', { hasText: 'Escolha quem vendeu' }) })
    await escolher(page, vendeu, { index: 1 })
    await clicar(page, visivel(page.locator('[data-nova-venda]').getByText('Pix', { exact: true })), 1000)
    await clicar(page, visivel(page.getByRole('button', { name: /^Vender por R\$/ })), 3000)
    await page.waitForTimeout(2000)
  })
})

test('vídeo: a cliente agenda pelo app', async ({ browser }) => {
  const q = QUEM.beatriz
  await filmar(browser, q, 'Agenda - Novo agendamento', 'A cliente agenda pelo app: a unidade, o procedimento, a profissional, o dia e um horário livre.', async ({ page, pronto }) => {
    const C = `${J()}/cliente`
    await entrar(page, `${C}/home`)
    pronto()
    await page.waitForTimeout(1800)
    await tocar(page, visivel(page.getByRole('link', { name: 'Agenda', exact: true })), 1500)
    await tocar(page, visivel(page.locator('main a[href$="/cliente/agendamentos/novo"]')), 1800)
    await tocar(page, visivel(page.getByText('Aurora Jardins', { exact: true })), 900)
    await tocar(page, visivel(page.getByRole('button', { name: /^Avaliação estética/ })), 1500)
    // Com uma profissional só para o procedimento, o app pula a escolha dela.
    const semPreferencia = visivel(page.getByText('Sem preferência'))
    if (await semPreferencia.waitFor({ timeout: 3000 }).then(() => true, () => false)) await tocar(page, semPreferencia, 1500)
    await tocar(page, visivel(page.getByRole('button', { name: 'Amanhã' })), 2000)
    // Agenda cheia no dia: o próximo dia com horário livre.
    for (const dia of ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-07']) {
      if (!(await page.getByText('Nenhum horário disponível para esta data.').isVisible().catch(() => false))) break
      await tocar(page, visivel(page.getByRole('textbox', { name: 'Data' })), 300)
      await page.getByRole('textbox', { name: 'Data' }).fill(dia)
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(2000)
    }
    await tocar(page, visivel(page.locator('[role=group] button').filter({ hasText: /\d\d:\d\d/ })), 1500)
    await tocar(page, visivel(page.getByRole('button', { name: 'Confirmar agendamento' })), 3000)
    await page.waitForTimeout(2000)
  }, { celular: true })
})

// ─── O Copilot (só o histórico gravado: nenhuma pergunta nova) ───────────────
async function abrirOCopilot(page: Page) {
  await visivel(page.getByRole('button', { name: 'Copilot', exact: true })).click()
  const painel = page.locator('section.copilot-painel')
  await expect(painel).toBeVisible()
  return painel
}
async function abrirAConversa(page: Page, painel: import('@playwright/test').Locator, comeco: string) {
  await painel.getByRole('button', { name: 'Conversas', exact: true }).click()
  await painel.locator('button.copilot-conversa').filter({ hasText: comeco }).first().click()
  await expect(painel.locator('.copilot-cabecalho')).toContainText(comeco.slice(0, 20))
  await page.waitForTimeout(1500)
}

test('copilot', async ({ browser }) => {
  {
    const q = QUEM.helena
    const { ctx, page } = await abrir(browser, q)
    await page.goto('/admin/dashboard')
    const painel = await abrirOCopilot(page)
    await painel.getByRole('button', { name: 'Conversas', exact: true }).click()
    await expect(painel.locator('button.copilot-conversa').first()).toBeVisible()
    await fotoComRecorte(page, 'Copilot - Suas conversas', 'O Copilot aberto com as conversas guardadas de quem está usando.', q, painel)
    await painel.locator('button.copilot-conversa').filter({ hasText: 'Fecha novembro pra mim' }).first().click()
    await expect(painel.locator('.copilot-cabecalho')).toContainText('Fecha novembro')
    await page.waitForTimeout(1500)
    const titulo = (await painel.locator('.copilot-titulo span').last().innerText()).trim()
    await fotoComRecorte(page, `Copilot - ${titulo}`, 'Uma conversa de consulta: o fechamento de novembro, com receita, despesas, lucro e as vendas por tipo.', q, painel)
    // O painel do Copilot fica aberto entre as telas: fecha antes da Assinatura.
    await painel.getByRole('button', { name: 'Fechar o Copilot' }).click()
    await expect(painel).toHaveCount(0)
    await page.goto('/admin/settings')
    await aba(page, 'Assinatura').click()
    const uso = page.locator('[data-uso-do-copilot]')
    await expect(uso).toBeVisible()
    await uso.evaluate(e => e.scrollIntoView({ block: 'center' }))
    await fotoComRecorte(page, 'Configurações - Assinatura', 'A assinatura da rede, com o consumo do Copilot no mês.', q, uso)
    await ctx.close()
  }
  {
    const q = QUEM.bruna
    const { ctx, page } = await abrir(browser, q)
    await page.goto(`${J()}/agenda`)
    const painel = await abrirOCopilot(page)
    await abrirAConversa(page, painel, 'Agenda uma limpeza de pele profunda')
    const titulo = (await painel.locator('.copilot-titulo span').last().innerText()).trim()
    await fotoComRecorte(page, `Copilot - ${titulo}`, 'Um pedido de ação: o Copilot preparou o agendamento e ele foi confirmado no cartão.', q, painel)
    await ctx.close()
  }
  {
    const q = QUEM.renata
    const { ctx, page } = await abrir(browser, q)
    await page.goto(`${J()}/agenda`)
    const painel = await abrirOCopilot(page)
    await abrirAConversa(page, painel, 'Passa a depilação a laser')
    const titulo = (await painel.locator('.copilot-titulo span').last().innerText()).trim()
    await fotoComRecorte(page, `Copilot - ${titulo}`, 'Uma ação recusada: o Copilot preparou a remarcação, ela foi cancelada no cartão e nada mudou na agenda.', q, painel)
    await ctx.close()
  }
  {
    const q = QUEM.bruna
    const { ctx, page } = await abrir(browser, q, { celular: true })
    await page.goto(`${J()}/agenda`)
    const painel = await abrirOCopilot(page)
    await abrirAConversa(page, painel, 'Como tá a agenda de amanhã')
    const titulo = (await painel.locator('.copilot-titulo span').last().innerText()).trim()
    await foto(page, `Copilot - ${titulo}`, 'O Copilot no celular, no app da equipe: a agenda de amanhã e a confirmação de uma cliente.', q, { celular: true })
    await ctx.close()
  }
})

#!/usr/bin/env node
/**
 * As imagens dos cartões do tour do sistema (o Heitor, 14/12; desenho em
 * docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md): uma por
 * parada, da tela EM USO com os dados fictícios da Clínica Aurora (a rede de
 * demonstração), em `public/tour/<chave>.png`.
 *
 * Roda contra a homologação local (`scripts/homologacao.mjs --demonstracao`),
 * e SÓ contra ela: o endereço tem de ser 127.0.0.1 e o banco o do
 * `.env.banco-local`. Entra por um link de acesso gerado com a chave do banco
 * LOCAL (sem senha em lugar nenhum) e marca o tour da pessoa como visto, para
 * ele não aparecer nas fotos.
 *
 *   node scripts/capturar-tour.mjs --email <e-mail da Admin da Aurora> [--base http://127.0.0.1:3200] [--so agenda,clients] [--novidades | --site]
 *
 * Com `--novidades`, as fotos da janela das novidades (`lib/tour/novidades.ts`),
 * em `public/novidades/<chave>.png`: a tela estreita, no dobro da densidade,
 * para caber na vitrine da janela sem encolher a letra.
 *
 * Com `--site`, a tela da campanha para bellarisos.com, em
 * `apps/site/public/telas/` mais de perto que as outras (`dePerto`, 1520×1140): a
 * campanha enviada, com quem leu e respondeu, só existe nesta rede.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const novidades = args.includes('--novidades')
const site = args.includes('--site')
const SAIDA = site ? path.join(WEB, '..', 'site', 'public', 'telas') : path.join(WEB, 'public', novidades ? 'novidades' : 'tour')

const arg = (n, padrao) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : padrao }
const email = arg('--email')
const base = arg('--base', 'http://127.0.0.1:3200')
const so = arg('--so')?.split(',')
if (!email) { console.error('Diga quem entra: --email <e-mail da Admin da Aurora>.'); process.exit(1) }
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) { console.error('Só contra a homologação local (http://127.0.0.1:<porta>).'); process.exit(1) }

const env = Object.fromEntries(fs.readFileSync(path.join(WEB, '.env.banco-local'), 'utf8')
  .split(/\r?\n/).map(l => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2]]))
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? '')) {
  console.error('O .env.banco-local não aponta para o banco local.'); process.exit(1)
}

/** A tela de cada parada, no portal da rede (os hrefs de ADMIN_MENU). Topo e Dashboard: o painel. */
const TELAS = {
  dashboard: '/admin/dashboard',
  agenda: '/admin/agenda',
  clients: '/admin/clients',
  documentos: '/admin/documentos',
  planejamentos: '/admin/planejamentos',
  injetaveis: '/admin/injetaveis',
  pdv: '/admin/pdv',
  fechamento: '/admin/pdv?fechar=1',
  inbox: '/admin/inbox',
  oportunidades: '/admin/oportunidades',
  procedures: '/admin/procedures',
  pacotes: '/admin/pacotes',
  notificacoes: '/admin/notificacoes',
  publicos: '/admin/notificacoes/publicos',
  marketing: '/admin/marketing',
  templates: '/admin/templates',
  financial: '/admin/financeiro',
  'minhas-comissoes': '/admin/financeiro/comissoes',
  stock: '/admin/estoque',
  reports: '/admin/reports',
  auditoria: '/admin/auditoria',
  team: '/admin/team',
  automations: '/admin/automacoes',
  settings: '/admin/settings',
  topo: '/admin/dashboard',
}

/** O que abrir na tela antes da foto: o modelo aberto mostra a prévia da mensagem. */
const ABRIR = { templates: '[data-template="lembrete_consulta"]' }

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { error: eTour } = await db.from('users').update({ tour_estado: 'concluido', novidades_vistas_ate: '2099-01-01' }).eq('email', email)
if (eTour) throw new Error(`marcar o tour como visto: ${eTour.message}`)
const { data: link, error: eLink } = await db.auth.admin.generateLink({ type: 'magiclink', email })
if (eLink || !link?.properties?.hashed_token) throw new Error(`gerar o link de acesso: ${eLink?.message ?? 'sem token'}`)

fs.mkdirSync(SAIDA, { recursive: true })
/** As telas da novidade no ar, e o que abrir nelas antes da foto. */
const DAS_NOVIDADES = {
  notificacoes: { rota: '/admin/notificacoes', abrir: p => p.locator('tr', { hasText: 'Black Friday Aurora' }).getByText('Ver', { exact: true }).click() },
  publicos: { rota: '/admin/notificacoes/publicos', abrir: p => p.getByRole('link', { name: /Mulheres que já fizeram depilação/ }).first().click() },
  templates: {
    rota: '/admin/templates',
    abrir: async p => {
      await p.locator('[data-template="lembrete_consulta"]').click()
      await p.getByText('Imagem', { exact: true }).first().click()
      // A foto começa na Categoria, com o cabeçalho de imagem no meio.
      await p.getByText('Categoria', { exact: true }).first().evaluate(e => { e.style.scrollMarginTop = '74px'; e.scrollIntoView({ block: 'start' }) })
    },
  },
}

const navegador = await chromium.launch()
const LARGURA = novidades ? 620 : site ? 760 : 1280
const ALTURA = novidades ? 640 : site ? 900 : 800
const ctx = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA }, deviceScaleFactor: novidades || site ? 2 : 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
const p = await ctx.newPage()
await p.goto(`${base}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/admin/dashboard`)
await p.waitForURL(/\/admin\//, { timeout: 60_000 })

if (site) {
  // Às 10h20, como as outras telas do site (a saudação do topo).
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  await p.clock.setFixedTime(new Date(`${hoje}T10:20:00-03:00`))
  await p.goto(`${base}/admin/notificacoes`, { waitUntil: 'networkidle', timeout: 90_000 })
  await DAS_NOVIDADES.notificacoes.abrir(p)
  await p.getByText('Responderam', { exact: true }).first().waitFor()
  await p.addStyleTag({ content: '.copilot-botao { display: none !important }' })
  await p.evaluate(() => document.fonts.ready)
  const topo = await p.locator('header').first().boundingBox()
  await p.waitForTimeout(1500)
  await p.screenshot({ path: path.join(SAIDA, 'campanha.png'), animations: 'disabled', caret: 'hide', clip: { x: 0, y: Math.round(topo.y + topo.height), width: LARGURA, height: 570 } })
  console.log('[site] campanha')
}

for (const [chave, { rota, abrir }] of Object.entries(novidades ? DAS_NOVIDADES : {})) {
  if (so && !so.includes(chave)) continue
  await p.goto(base + rota, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => {})
  await p.addStyleTag({ content: '.copilot-botao, .acao-presa { display: none !important }' })
  if (abrir) await abrir(p)
  await p.waitForLoadState('networkidle')
  await p.waitForTimeout(1500)
  const topbar = await p.locator('header').first().boundingBox()
  const y = Math.round(topbar.y + topbar.height)
  const arq = path.join(SAIDA, `${chave}.png`)
  await p.screenshot({ path: arq, clip: { x: 0, y, width: LARGURA, height: ALTURA - y } })
  console.log(`[novidades] ${chave}: ${(fs.statSync(arq).size / 1024).toFixed(0)} KB`)
}

for (const [chave, rota] of Object.entries(novidades || site ? {} : TELAS)) {
  if (so && !so.includes(chave)) continue
  await p.goto(base + rota, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => {})
  await p.waitForTimeout(1500)
  if (ABRIR[chave]) {
    await p.locator(ABRIR[chave]).click()
    await p.waitForTimeout(500)
  }
  const arq = path.join(SAIDA, `${chave}.png`)
  if (chave === 'topo') {
    await p.screenshot({ path: arq, clip: { x: 0, y: 0, width: 1280, height: 400 } })
  } else {
    const main = await p.locator('main').boundingBox()
    const topbar = await p.locator('header').first().boundingBox().catch(() => null)
    const y = Math.round(topbar ? topbar.y + topbar.height : 68)
    const x = Math.round(main?.x ?? 0)
    await p.screenshot({ path: arq, clip: { x, y, width: 1280 - x, height: 800 - y } })
  }
  console.log(`[tour] ${chave}: ${(fs.statSync(arq).size / 1024).toFixed(0)} KB`)
}
await navegador.close()

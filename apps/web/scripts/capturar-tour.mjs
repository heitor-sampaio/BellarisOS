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
 *   node scripts/capturar-tour.mjs --email <e-mail da Admin da Aurora> [--base http://127.0.0.1:3200] [--so agenda,clients]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SAIDA = path.join(WEB, 'public', 'tour')

const args = process.argv.slice(2)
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
const { error: eTour } = await db.from('users').update({ tour_estado: 'concluido' }).eq('email', email)
if (eTour) throw new Error(`marcar o tour como visto: ${eTour.message}`)
const { data: link, error: eLink } = await db.auth.admin.generateLink({ type: 'magiclink', email })
if (eLink || !link?.properties?.hashed_token) throw new Error(`gerar o link de acesso: ${eLink?.message ?? 'sem token'}`)

fs.mkdirSync(SAIDA, { recursive: true })
const navegador = await chromium.launch()
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
const p = await ctx.newPage()
await p.goto(`${base}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/admin/dashboard`)
await p.waitForURL(/\/admin\//, { timeout: 60_000 })

for (const [chave, rota] of Object.entries(TELAS)) {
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

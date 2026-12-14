#!/usr/bin/env node
/**
 * A HOMOLOGAÇÃO LOCAL (o Heitor, 2026-12-14: "pode ser a 1 local").
 *
 * Com a main sendo o que está no ar (CLAUDE.md §16), a entrega se testa antes
 * do merge no BUILD dos três apps, servido como a produção serve (o standalone
 * do Dockerfile, `servir-build.mjs`), contra o BANCO LOCAL (`banco-local.mjs`).
 * Nada na nuvem: o ambiente sai de `homologacao-ambiente.mjs` (o Asaas no
 * sandbox, sem a uazapi de verdade, sem o banco da nuvem).
 *
 * Uso (de apps/web, com o Docker aberto e o banco local de pé):
 *   node scripts/homologacao.mjs                 # build dos três apps e sobe
 *   node scripts/homologacao.mjs --sem-build     # sobe o último build
 *   node scripts/homologacao.mjs --demonstracao <arquivo.md>
 *        # cria no banco local a Clínica Aurora (rede-de-demonstracao.mjs) e
 *        # grava os logins no arquivo (fora do repositório)
 *
 * Endereços: app http://127.0.0.1:3200, sistema http://127.0.0.2:3201,
 * suporte http://127.0.0.3:3202. Ctrl+C derruba os três.
 *
 * O banco local é o MESMO da suíte E2E: `banco-local.mjs preparar` o refaz do
 * zero e apaga a rede de demonstração (crie de novo com --demonstracao). O cron
 * não roda aqui: automação e aviso agendado não saem sozinhos.
 */
import { spawn, spawnSync } from 'node:child_process'
import dotenv from 'dotenv'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ambienteDaHomologacao, ENDERECOS } from './homologacao-ambiente.mjs'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APPS = path.resolve(WEB, '..')
const ler = arq => fs.existsSync(arq) ? dotenv.parse(fs.readFileSync(arq)) : null

const bancoLocal = ler(path.join(WEB, '.env.banco-local'))
if (!bancoLocal) {
  console.error('[homologacao] falta apps/web/.env.banco-local: rode `node scripts/banco-local.mjs preparar` (com o Docker aberto).')
  process.exit(1)
}
let env
try {
  // O ambiente do processo entra INTEIRO na função (PATH e o resto), para ela tirar dele também o que é da nuvem.
  env = ambienteDaHomologacao({ local: { ...(ler(path.join(WEB, '.env.local')) ?? {}), ...process.env }, bancoLocal })
} catch (e) {
  console.error(`[homologacao] ${e.message}`)
  process.exit(1)
}

// O banco local está de pé?
try {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY }, signal: AbortSignal.timeout(5000) })
  if (!r.ok) throw new Error(`respondeu ${r.status}`)
} catch (e) {
  console.error(`[homologacao] o banco local não respondeu (${e.message}). Abra o Docker Desktop; se ele não voltar sozinho, \`node scripts/banco-local.mjs preparar\` (apaga os dados de lá).`)
  process.exit(1)
}

const args = process.argv.slice(2)
const rodar = (cmd, a, cwd) => spawnSync(cmd, a, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' }).status

if (args[0] === '--demonstracao') {
  const arq = args[1]
  if (!arq) { console.error('[homologacao] diga onde gravar os logins: --demonstracao <arquivo.md> (fora do repositório)'); process.exit(1) }
  process.exit(rodar('node', ['scripts/rede-de-demonstracao.mjs', '--local', '--credenciais', arq], WEB) ?? 1)
}

if (!args.includes('--sem-build')) {
  for (const app of Object.keys(ENDERECOS)) {
    console.log(`[homologacao] build de apps/${app}…`)
    if (rodar('pnpm', ['exec', 'next', 'build'], path.join(APPS, app)) !== 0) {
      console.error(`[homologacao] o build de apps/${app} falhou.`)
      process.exit(1)
    }
  }
}

const servidores = Object.entries(ENDERECOS).map(([app, { host, porta }]) =>
  spawn(process.execPath, [path.join(WEB, 'scripts', 'servir-build.mjs'), porta, app, host], { cwd: WEB, env, stdio: 'inherit' }))
const derrubar = () => { for (const s of servidores) s.kill() }
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => { derrubar(); process.exit(0) })
for (const s of servidores) s.on('exit', code => { if (code) { console.error('[homologacao] um dos servidores caiu; derrubando os outros.'); derrubar(); process.exit(code) } })

console.log(`
[homologacao] no ar, contra o banco local:
  app      ${env.CLINICA_URL}
  sistema  ${env.SISTEMA_URL}
  suporte  ${env.SUPORTE_URL}
Ctrl+C para derrubar.`)

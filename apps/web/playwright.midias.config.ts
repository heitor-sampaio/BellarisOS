import { defineConfig } from '@playwright/test'
import build from './playwright.build.config'

/**
 * A CÂMERA das mídias do marketing (2026-12-01). O Heitor: "preciso de imagens
 * e vídeos do sistema em uso, destacando as principais funcionalidades… crus".
 *
 * Fotografa e filma a "Clínica Aurora" de demonstração montada no banco de
 * testes LOCAL (`scripts/rede-de-demonstracao.mjs --local` e o `-extras`),
 * contra o build do app da rede. Não é teste e não entra na suíte: sem o
 * global-setup (a rede de teste não é tocada), só o servidor do app da rede.
 *
 *   node scripts/com-banco-local.mjs pnpm exec playwright test -c playwright.midias.config.ts
 *
 * Pede no ambiente `MIDIAS_SAIDA` (a pasta da entrega, fora do repositório).
 */
const web = (Array.isArray(build.webServer) ? build.webServer : [build.webServer]).filter(Boolean)[0]!

export default defineConfig({
  ...build,
  testDir: './e2e-capturas',
  testMatch: 'midias-do-marketing.spec.ts',
  testIgnore: undefined,
  globalSetup: undefined,
  timeout: 600_000,
  expect: { timeout: 30_000 },
  workers: 1,
  retries: 0,
  outputDir: 'test-results/midias',
  // Escolher as fotos por ambiente (o `-g` com "|" não passa pelo shell do Windows).
  grep: process.env.MIDIAS_GREP ? new RegExp(process.env.MIDIAS_GREP) : undefined,
  use: { ...build.use, storageState: undefined, trace: 'off', screenshot: 'off', video: 'off', actionTimeout: 20_000 },
  webServer: web,
})

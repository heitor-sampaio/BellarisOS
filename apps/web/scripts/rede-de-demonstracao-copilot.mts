#!/usr/bin/env tsx
// @ts-nocheck -- script avulso da rede de demonstração (roda pelo tsx); fica fora do typecheck do app.
/**
 * O USO DO COPILOT NA REDE DE DEMONSTRAÇÃO (2026-12-01).
 *
 * O Heitor, 01/12: "preciso que registros de uso do copilot na aurora tb, ja vi
 * aqui que ta habiltado no plano". Completa a "Clínica Aurora" (que
 * `rede-de-demonstracao.mjs` e `rede-de-demonstracao-extras.mts` montaram) com
 * conversas do Copilot de novembro e desta semana, de quem tem o Copilot no
 * cargo, cada uma dentro do que a permissão da pessoa abre.
 *
 * Nenhuma resposta é gerada por IA: as conversas são gravadas como o sistema as
 * grava (`app/api/copilot/route.ts`), e o que as ferramentas leem e preparam sai
 * do MESMO código do Copilot (`executarChamada` e `decidirAcao`, de
 * `lib/copilot/executor.ts`), com o relógio do app parado no momento da
 * conversa. Os números das respostas são os que a ferramenta devolveu. As ações
 * confirmadas gravam pelos núcleos do sistema (createAppointmentCore,
 * lib/appointments/alteracoes, lib/financeiro/lancamento, lib/estoque/movimentos,
 * lib/crm/oportunidade); as recusadas ficam "cancelada", sem gravar nada.
 *
 * Fases (cada uma se recusa a rodar duas vezes):
 *  - conversas: as conversas, na ordem do tempo; o uso de dezembro vai pela
 *               mesma função do sistema (`copilot_registrar_uso`), um pedido por vez;
 *  - uso:       o uso de novembro (`copilot_uso_mensal`, mês 2026-11-01), a soma
 *               dos pedidos de novembro, com o custo pela tabela do sistema.
 *
 * Nada sai. Fora o Supabase do projeto, nenhum endereço é chamado (o `fetch` do
 * processo recusa qualquer outro host); as chaves de serviços de fora (OpenAI,
 * uazapi, Meta, VAPID, Asaas, e-mail) saem do ambiente antes de tudo; o `after()`
 * do Next é um vazio que descarta o que o app faria depois da resposta (avisos à
 * cliente e à equipe, push, conversão da Meta, disparo de automação). O fato que
 * o núcleo da agenda grava dentro do `after()` (agendamento.criado) é gravado
 * pela mesma função (`emitirEventoDeAgendamento`); os fatos ficam datados e
 * despachados (a rede não tem automação nenhuma).
 *
 * Uso (de apps/web):
 *   node_modules/.bin/tsx scripts/rede-de-demonstracao-copilot.mts --rede <uuid> --estado <arquivo.json fora do repo> [--fase conversas|uso] [--ensaio]
 * `--ensaio`: não grava nada; mostra o que cada ferramenta leria e prepararia.
 * Com `--local`, no banco de testes da máquina (só 127.0.0.1 ou localhost).
 */
import { registerHooks } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
process.loadEnvFile(path.resolve(aqui, '..', '.env.local'))

// ─── Nada sai ───────────────────────────────────────────────────────────────
// As chaves de serviços de fora saem do ambiente: sem elas, nenhum cliente de
// OpenAI, WhatsApp, Meta, push, Asaas ou e-mail se monta.
const FORA = /OPENAI|UAZAPI|META|WHATSAPP|VAPID|FCM|FIREBASE|ASAAS|RESEND|SMTP|MAIL|GOOGLE|CRON_SECRET|TWILIO|SENTRY|POSTHOG|SLACK|STRIPE|PUSH/i
for (const k of Object.keys(process.env)) if (FORA.test(k) && !/SUPABASE/.test(k)) delete process.env[k]

// As libs do app importam `server-only`, `next/cache`, `next/server` (o `after`),
// `next/headers` e `next/navigation`: fora do Next, vazios. O `after()` NÃO roda o
// que recebe (avisos, push, Meta, automação): conta e descarta.
const STUB: Record<string, string> = {
  'server-only': 'module.exports = {}',
  'next/cache': 'module.exports = { unstable_cache: (fn) => fn, revalidateTag() {}, revalidatePath() {}, updateTag() {} }',
  'next/server': 'module.exports = { after(fn) { globalThis.__depoisDescartados = (globalThis.__depoisDescartados || 0) + 1 }, connection: async () => {}, NextResponse: class { static json() { return null } static redirect() { return null } static next() { return null } }, NextRequest: class {} }',
  'next/headers': 'module.exports = { headers: async () => new Headers(), cookies: async () => ({ get() { return undefined }, getAll() { return [] }, has() { return false }, set() {}, delete() {} }), draftMode: async () => ({ isEnabled: false }) }',
  'next/navigation': 'module.exports = { redirect(u) { throw new Error("redirect: " + u) }, permanentRedirect(u) { throw new Error("redirect: " + u) }, notFound() { throw new Error("notFound") }, useRouter() {}, usePathname() {}, useSearchParams() {} }',
  'web-push': 'module.exports = { setVapidDetails() {}, generateVAPIDKeys() { return {} }, sendNotification: async () => { throw new Error("push bloqueado no script") } }',
}
const dirStubs = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-copilot-stubs-'))
const urlsStub: Record<string, string> = {}
for (const [k, src] of Object.entries(STUB)) {
  const f = path.join(dirStubs, k.replace(/[^a-z]/gi, '_') + '.cjs')
  fs.writeFileSync(f, src)
  urlsStub[k] = pathToFileURL(f).href
  urlsStub[`${k}.js`] = urlsStub[k]
}
registerHooks({ resolve(spec, ctx, next) { return spec in urlsStub ? { url: urlsStub[spec], shortCircuit: true, format: 'commonjs' } : next(spec, ctx) } })

// ─── Argumentos e o banco ───────────────────────────────────────────────────
const args = process.argv.slice(2)
const arg = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] ?? null : null }
const REDE = arg('--rede')
const ARQ_ESTADO = arg('--estado') ? path.resolve(arg('--estado')!) : null
const SO_FASE = arg('--fase')
const ENSAIO = args.includes('--ensaio')
if (!REDE || !ARQ_ESTADO) {
  console.error('Uso: tsx scripts/rede-de-demonstracao-copilot.mts --rede <uuid> --estado <arquivo.json> [--fase conversas|uso] [--ensaio] [--local]')
  process.exit(1)
}
const RAIZ = path.resolve(aqui, '..', '..', '..')
if (ARQ_ESTADO.toLowerCase().startsWith(RAIZ.toLowerCase())) {
  console.error('O arquivo de estado fica FORA do repositório.')
  process.exit(1)
}
const PROJETO = 'tagetlgivjbwhfscofjs'
const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
const LOCAL = args.includes('--local')
if (LOCAL) {
  if (!url || !chave || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    console.error('--local: o Supabase do ambiente não é local (127.0.0.1 ou localhost). Nada foi gravado.')
    process.exit(1)
  }
} else if (!url || !chave || !new RegExp(`^https://${PROJETO}\\.supabase\\.co$`).test(url)) {
  console.error(`O .env.local não aponta para o projeto ${PROJETO}. Nada foi gravado.`)
  process.exit(1)
}
process.env.NEXT_PUBLIC_SUPABASE_URL = url

// O `fetch` do processo só fala com o Supabase do projeto. A escrita de quem
// pediu leva o login dela (`x-bellaris-ator`), como o servidor faz numa
// requisição com sessão (a auditoria diz o nome; a via "Copilot" vem do executor).
const fetchReal = globalThis.fetch
const bloqueados: string[] = []
let atorAtual: string | null = null
globalThis.fetch = (async (input: any, init?: any) => {
  const alvo = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!alvo.startsWith(`${url}/`)) {
    let host = alvo
    try { host = new URL(alvo).host } catch { /* fica o texto */ }
    bloqueados.push(host)
    throw new Error(`Bloqueado: este script só fala com o Supabase do projeto (pediu ${host}).`)
  }
  const metodo = String(init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (atorAtual && !['GET', 'HEAD', 'OPTIONS'].includes(metodo)) {
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    h.set('x-bellaris-ator', atorAtual)
    return fetchReal(input, { ...init, headers: h })
  }
  return fetchReal(input, init)
}) as typeof fetch

const { createClient } = await import('@supabase/supabase-js')
const db = createClient(url, chave!, { auth: { persistSession: false } })

const { createAdminClient } = await import('../lib/supabase/admin')
const { executarChamada, decidirAcao, contextoDoCopilot, ferramentasDoCargo } = await import('../lib/copilot/executor')
const { getCachedMember, getCachedRede, getCachedRolePermissions, getCachedRoleReportTabs } = await import('../lib/cached-queries')
const P = await import('../lib/permissions')
const { abasForaDoPlano, modulosForaDoPlano, cotaDoCopilot } = await import('@estetica-os/nucleo/lib/planos/recursos')
const { custoEmDolar } = await import('@estetica-os/nucleo/lib/planos/custo-do-copilot')
const { unidadesDoMembro } = await import('../lib/unidades/do-membro')
const { temComissaoNoNome } = await import('../lib/comissoes/comissao-no-nome')
const { emitirEventoDeAgendamento } = await import('../lib/events/agendamento')
const { oportunidadeDoAgendamento, ligarAgendamentoAOportunidade } = await import('../lib/crm/liga-agendamento')
const { EVENTOS } = await import('@estetica-os/types')
const admin = createAdminClient()

// O modelo de produção (a soma de novembro de todas as redes, US$ 1,07 por 3,67 mi
// tokens, só fecha com o preço do gpt-5-mini — o padrão de lib/copilot/openai.ts).
const MODELO = 'gpt-5-mini'

// ─── Utilitários (os mesmos dos outros dois scripts) ────────────────────────
type Q = PromiseLike<{ data: any; error: any }>
function falhou(oQue: string, error: any): never {
  throw new Error(`${oQue}: ${error?.message ?? JSON.stringify(error)}${error?.details ? ` (${error.details})` : ''}`)
}
// O deadlock, e a conexão que nem chegou a abrir (o pedido não saiu: repetir não duplica).
const travou = (e: any) => e && (e.code === '40P01' || /deadlock detected|could not serialize|UND_ERR_CONNECT_TIMEOUT|Connect Timeout Error/i.test(`${e.message ?? ''} ${e.details ?? ''}`))
const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
async function um(consulta: Q, oQue: string, refazer?: () => Q): Promise<any> {
  for (let t = 0; ; t++) {
    const { data, error } = await (t === 0 ? consulta : (refazer ?? (() => consulta))())
    if (!error) return data
    if (travou(error) && t < 6) { await espera(150 * (t + 1) + Math.random() * 200); continue }
    falhou(oQue, error)
  }
}
function mulberry32(a: number) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
const rnd = mulberry32(20261203)
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))

// ─── Datas (Brasília, -03:00) ───────────────────────────────────────────────
const RealDate = Date
const brt = (s: string) => new RealDate(`${s}:00-03:00`).getTime()
const isoDe = (ms: number) => new RealDate(ms).toISOString()
const ymdSP = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)

/** O relógio do app parado em `quando` enquanto `fn` roda (o banco segue com o `now()` dele). */
async function comRelogio<T>(quando: number, fn: () => Promise<T>): Promise<T> {
  const base = RealDate.now()
  class Parado extends RealDate {
    constructor(...a: any[]) { if (a.length === 0) super(quando + (RealDate.now() - base)); else super(...(a as [any])) }
    static now() { return quando + (RealDate.now() - base) }
  }
  ;(globalThis as any).Date = Parado
  try { return await fn() } finally { (globalThis as any).Date = RealDate }
}

// ─── O estado ───────────────────────────────────────────────────────────────
type Estado = { rede: string; fases: Record<string, string>; conversas: Record<string, string>; pedidos: { mes: string; tokens: number; custo: number }[]; inicio: string | null }
const estado: Estado = fs.existsSync(ARQ_ESTADO)
  ? JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8'))
  : { rede: REDE, fases: {}, conversas: {}, pedidos: [], inicio: null }
if (estado.rede !== REDE) { console.error('O estado é de outra rede.'); process.exit(1) }
const salvar = () => { if (!ENSAIO) fs.writeFileSync(ARQ_ESTADO, JSON.stringify(estado, null, 1)) }
function feita(nome: string) { estado.fases[nome] = new RealDate().toISOString(); salvar(); console.log(`✔ ${nome}`) }

// ─── A rede ─────────────────────────────────────────────────────────────────
const T = REDE
const EQUIPE_NOME: Record<string, string> = {
  helena: 'Helena Duarte', renata: 'Renata Moraes', paula: 'Paula Vasconcelos', bruna: 'Bruna Lopes', larissa: 'Larissa Teixeira',
  camila: 'Camila Souza', juliana: 'Juliana Prado', fernanda: 'Fernanda Alves', ana: 'Dra. Ana Lima', bianca: 'Dra. Bianca Rocha',
}
type Pessoa = 'helena' | 'renata' | 'paula' | 'bruna' | 'larissa'
const R: any = {}
async function carregar() {
  const rede = await um(db.from('tenants').select('id, name').eq('id', T).maybeSingle(), 'a rede')
  if (!rede || rede.name !== 'Clínica Aurora') throw new Error('A rede do --rede não é a Clínica Aurora de demonstração. Nada foi gravado.')
  const unidades = await um(db.from('branches').select('id, slug, name').eq('tenant_id', T), 'unidades')
  R.J = unidades.find((u: any) => u.slug === 'aurora-jardins')
  R.M = unidades.find((u: any) => u.slug === 'aurora-moema')
  if (!R.J || !R.M) throw new Error('Unidades da demonstração não encontradas.')
  const users = await um(db.from('users').select('id, name, auth_id').eq('tenant_id', T), 'equipe')
  R.eq = {}
  for (const [k, nome] of Object.entries(EQUIPE_NOME)) {
    const u = users.find((x: any) => x.name === nome)
    if (!u) throw new Error(`Membro ${nome} não encontrado.`)
    R.eq[k] = { id: u.id, authId: u.auth_id, nome }
  }
  R.rede = await getCachedRede(T)
}

/** O contexto da pessoa, montado como o `buildContext` (lib/auth.ts) monta. */
async function contextoDe(p: Pessoa): Promise<any> {
  const authId = R.eq[p].authId as string
  const member = await getCachedMember(authId)
  if (!member || !member.isActive) throw new Error(`${EQUIPE_NOME[p]} não é membro ativo.`)
  const isNetworkAdmin = member.ehAdminDaRede === true
  const plano = R.rede?.recursos ?? null
  let permissions: any
  let reportTabs: any[]
  if (isNetworkAdmin) { permissions = P.ALL_PERMISSIONS; reportTabs = [...P.ALL_REPORT_TABS] }
  else if (member.semCargo || !member.roleId) { permissions = P.NO_PERMISSIONS; reportTabs = [] }
  else {
    const [rows, tabRows] = await Promise.all([getCachedRolePermissions(T, member.roleId), getCachedRoleReportTabs(T, member.roleId)])
    permissions = P.resolvePermissions(rows as any)
    reportTabs = P.resolveReportTabs(tabRows as any)
    if (reportTabs.length === 0) permissions = { ...permissions, reports: 'NONE' }
  }
  if (plano) {
    const fora = modulosForaDoPlano(plano)
    if (fora.length) permissions = { ...permissions, ...Object.fromEntries(fora.map((m: string) => [m, 'NONE'])) }
    const abasFora = abasForaDoPlano(plano)
    reportTabs = reportTabs.filter(t => !abasFora.includes(t))
    if (reportTabs.length === 0) permissions = { ...permissions, reports: 'NONE' }
  }
  reportTabs = P.abasQueValem(reportTabs, permissions)
  if (reportTabs.length === 0) permissions = { ...permissions, reports: 'NONE' }
  if (!isNetworkAdmin) permissions = { ...permissions, ...Object.fromEntries(P.MODULOS_SO_DA_ADMIN.map((m: string) => [m, 'NONE'])) }
  const comissaoDeVenda = await temComissaoNoNome(member, permissions.financial)
  return {
    userId: authId, internalUserId: member.id, userName: member.name, roleLabel: member.roleLabel,
    tenantId: T, branchId: member.branchId, unidades: unidadesDoMembro(member),
    role: isNetworkAdmin ? 'NETWORK_ADMIN' : 'BRANCH_ADMIN', roleId: member.roleId, clientId: null,
    permissions, reportTabs, providesServices: member.providesServices, atendeEm: member.atendeEm,
    comissaoDeVenda, isNetworkAdmin, semCargo: member.semCargo === true, isClient: false, plano,
  }
}

// ─── As datas do que a ação gravou ──────────────────────────────────────────
// O banco grava `now()`: o que a ação criou no instante real do script vai para o
// momento da conversa. A janela é a do Confirmar (segundos), e sempre desta rede.
const PELA_UNIDADE: [string, string[]][] = [
  ['appointments', ['created_at', 'updated_at']], ['financial_transactions', ['created_at', 'updated_at']],
  ['stock_movements', ['created_at']], ['product_batches', ['received_at']], ['commissions', ['released_at']],
]
const PELA_REDE: [string, string[]][] = [
  ['comandas', ['aberta_em', 'cancelada_em']], ['comanda_itens', ['acrescentado_em']], ['contacts', ['created_at', 'updated_at']],
  ['issued_documents', ['created_at']], ['lead_events', ['created_at']], ['leads', ['created_at']],
  ['pre_atendimento_links', ['created_at']], ['pre_atendimentos', ['created_at', 'updated_at']], ['recebiveis_do_cartao', ['created_at']],
]
async function datarEfeitos(t0: string, t1: string, quando: number, agendamentos: string[]): Promise<Record<string, number>> {
  const q = isoDe(quando)
  const contou: Record<string, number> = {}
  const unidades = [R.J.id, R.M.id]
  for (const [tabela, cols] of PELA_UNIDADE) for (const col of cols) {
    const linhas = await um(db.from(tabela).update({ [col]: q }).in('branch_id', unidades).gte(col, t0).lte(col, t1).select('id'), `datar ${tabela}.${col}`)
    if (linhas?.length) contou[`${tabela}.${col}`] = linhas.length
    if (tabela === 'appointments') for (const l of linhas ?? []) if (!agendamentos.includes(l.id)) agendamentos.push(l.id)
  }
  for (const [tabela, cols] of PELA_REDE) for (const col of cols) {
    const linhas = await um(db.from(tabela).update({ [col]: q }).eq('tenant_id', T).gte(col, t0).lte(col, t1).select('id'), `datar ${tabela}.${col}`)
    if (linhas?.length) contou[`${tabela}.${col}`] = linhas.length
  }
  if (agendamentos.length) {
    const h = await um(db.from('appointment_history').update({ created_at: q }).in('appointment_id', agendamentos).gte('created_at', t0).lte('created_at', t1).select('id'), 'datar o histórico do agendamento')
    if (h?.length) contou['appointment_history.created_at'] = h.length
  }
  const f = await um(db.from('domain_events').update({ created_at: q, ocorrido_em: q, despachado_em: q }).eq('tenant_id', T).gte('created_at', t0).lte('created_at', t1).select('id, nome'), 'datar os fatos')
  if (f?.length) contou[`domain_events (${[...new Set(f.map((x: any) => x.nome))].join(', ')})`] = f.length
  return contou
}

// ─── A conversa, como a rota do Copilot grava ───────────────────────────────
interface Chamada { nome: string; args: Record<string, unknown>; paraOModelo: any; cartao?: any; callId: string }
const relatorio: any[] = []
const callId = () => `call_${randomBytes(12).toString('base64url').replace(/[-_]/g, 'x').slice(0, 24)}`
const chars = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v ?? '')).length

class Conversa {
  id: string | null = null
  relogio: number
  historico = 0 // caracteres que voltam ao modelo a cada pedido
  ctx: any
  ctxCopilot: any
  slugDoPortal: string | null
  constructor(readonly chave: string, readonly pessoa: Pessoa, readonly pagina: string, inicio: string) {
    this.relogio = brt(inicio)
    const primeiro = pagina.split('?')[0]!.split('/').filter(Boolean)[0] ?? 'admin'
    this.slugDoPortal = primeiro === 'admin' ? null : primeiro
  }
  avancar(segundos: number) { this.relogio += segundos * 1000 + int(0, 999); return this.relogio }
  cf() { return { ctx: this.ctxCopilot, admin, pagina: this.pagina, slugDoPortal: this.slugDoPortal, conversaId: this.id ?? 'ensaio' } }

  async abrir() {
    this.ctx = await contextoDe(this.pessoa)
    this.ctxCopilot = contextoDoCopilot(this.ctx)
    if (!this.ctx.permissions.copilot || this.ctx.permissions.copilot === 'NONE') throw new Error(`${EQUIPE_NOME[this.pessoa]} não tem o Copilot.`)
  }

  /** Um pedido: a fala, as voltas com ferramentas e a resposta. */
  async pedido(fala: string, corpo: (t: Turno) => Promise<string>, pausaAntes = 0) {
    if (pausaAntes) this.avancar(pausaAntes)
    const em = this.relogio
    if (!this.id && !ENSAIO) {
      const titulo = fala.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Nova conversa'
      const c = await um(db.from('copilot_conversas').insert({ tenant_id: T, user_id: this.ctx.internalUserId, titulo, criada_em: isoDe(em), atualizada_em: isoDe(em) }).select('id').single(), 'abrir a conversa')
      this.id = c.id
    }
    await this.gravar('user', { texto: fala, anexos: [] }, em)
    const t = new Turno(this, fala)
    const texto = (await corpo(t)).trim()
    if (/undefined|NaN|\[object Object\]/.test(texto)) throw new Error(`[${this.chave}] resposta com buraco: ${texto}`)
    // A última volta: o modelo escreve a resposta.
    const fim = this.avancar(int(6, 18))
    const ultimaEntrada = 5200 + Math.round((this.historico + chars(fala) + t.lido) / 3.8) + int(0, 400)
    const ultimaSaida = Math.round(texto.length / 3.6) + int(150, 420)
    const entrada = t.entrada + ultimaEntrada
    const saida = t.saida + ultimaSaida
    const cartoes = t.chamadas.filter(c => c.cartao).map(c => c.cartao)
    await this.gravar('assistant', { texto, cartoes }, fim, entrada, saida)
    this.historico += chars(fala) + t.lido + chars(texto)
    const mes = ymdSP(new RealDate(fim)).slice(0, 7)
    const custo = custoEmDolar(MODELO, entrada, saida) ?? 0
    if (!ENSAIO) {
      // Dezembro: pela função do sistema, um pedido por vez (é o mês corrente).
      if (mes === ymdSP(new RealDate()).slice(0, 7)) await um(db.rpc('copilot_registrar_uso', { p_tenant: T, p_tokens: entrada + saida, p_custo_usd: custo }), 'registrar o uso')
      estado.pedidos.push({ mes, tokens: entrada + saida, custo }); salvar()
    }
    relatorio.push({ conversa: this.chave, pessoa: this.pessoa, quando: new RealDate(em).toISOString(), fala, texto, tokens: entrada + saida, ferramentas: t.chamadas.map(c => c.nome) })
    if (ENSAIO) console.log(`\n── [${this.chave}] ${EQUIPE_NOME[this.pessoa]} · ${new RealDate(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}\n> ${fala}\n< ${texto}`)
    this.avancar(int(20, 90))
    return t
  }

  async gravar(papel: string, conteudo: unknown, em: number, entrada = 0, saida = 0) {
    if (ENSAIO) return
    await um(db.from('copilot_mensagens').insert({ conversa_id: this.id, tenant_id: T, papel, conteudo, tokens_entrada: entrada, tokens_saida: saida, criada_em: isoDe(em) }).select('id'), `gravar a mensagem (${papel})`)
    await um(db.from('copilot_conversas').update({ atualizada_em: isoDe(em) }).eq('id', this.id), 'atualizar a conversa')
  }

  /** O Confirmar (ou o Cancelar) do cartão, pelo `decidirAcao` do sistema. */
  async decidir(c: Chamada, decisao: 'confirmar' | 'cancelar', escolha?: string) {
    if (ENSAIO && !c) return null
    if (!c.cartao || c.cartao.tipo !== 'acao') throw new Error(`[${this.chave}] ${c.nome} não preparou cartão: ${JSON.stringify(c.paraOModelo)}`)
    const quando = this.avancar(int(12, 55))
    if (ENSAIO) { console.log(`   [${decisao}${escolha ? ` ${escolha}` : ''}] ${c.cartao.resumo.titulo}: ${c.cartao.resumo.linhas.map((l: any) => `${l.rotulo}=${l.valor}`).join(' · ')}${c.cartao.resumo.aviso ? ` (aviso: ${c.cartao.resumo.aviso})` : ''}`); return null }
    const t0 = new RealDate(RealDate.now() - 1000).toISOString()
    atorAtual = this.ctx.userId
    let r: any
    try {
      r = await comRelogio(quando, () => decidirAcao({ ctx: this.ctx, admin, pagina: this.pagina, slugDoPortal: this.slugDoPortal }, c.cartao.acaoId, decisao, escolha ?? null))
    } finally { atorAtual = null }
    const esperado = decisao === 'confirmar' ? 'feita' : 'cancelada'
    if (r.status !== esperado) throw new Error(`[${this.chave}] ${decisao} de ${c.nome} deu ${r.status}: ${JSON.stringify(r)}`)
    // O fato que o núcleo da agenda grava DENTRO do after() (que aqui não roda):
    // a mesma função, com o mesmo contexto (core.ts, o primeiro after).
    const agendados: string[] = []
    if (decisao === 'confirmar' && c.nome === 'agendar') {
      const id = String(r.resultado?.href ?? '').split('/agenda/')[1]?.split(/[?#]/)[0]
      if (!id) throw new Error(`[${this.chave}] o agendar não devolveu o agendamento.`)
      agendados.push(id)
      const ag = await um(db.from('appointments').select('client_id, procedure_id, scheduled_at, branch_id').eq('id', id).single(), 'ler o agendamento criado')
      await comRelogio(quando, async () => {
        const oportunidade = await oportunidadeDoAgendamento(admin, this.ctxCopilot, ag.client_id, null)
        if (oportunidade) await ligarAgendamentoAOportunidade(admin, this.ctxCopilot, oportunidade, { procedureId: ag.procedure_id, scheduledAt: ag.scheduled_at, branchId: ag.branch_id })
        await emitirEventoDeAgendamento(EVENTOS.AGENDAMENTO_CRIADO, id, this.ctxCopilot, { leadId: oportunidade?.aberta ? oportunidade.leadId : null })
      })
    }
    // Remarcar, cancelar e confirmar: o histórico do agendamento também vai para o clique.
    if (typeof c.args.agendamento === 'string') agendados.push(c.args.agendamento)
    const t1 = new RealDate(RealDate.now() + 1000).toISOString()
    // A nota que o executor grava na conversa (`notaDaDecisao`) vai para o instante do clique.
    await um(db.from('copilot_mensagens').update({ criada_em: isoDe(quando + 400) }).eq('conversa_id', this.id).eq('papel', 'nota').gte('criada_em', t0), 'datar a nota')
    await um(db.from('copilot_conversas').update({ atualizada_em: isoDe(quando + 400) }).eq('id', this.id), 'atualizar a conversa')
    const datas = decisao === 'confirmar' ? await datarEfeitos(t0, t1, quando, agendados) : {}
    console.log(`   ${decisao === 'confirmar' ? '✔' : '✖'} ${c.cartao.resumo.titulo}: ${r.resultado?.mensagem ?? 'cancelado'} ${Object.keys(datas).length ? JSON.stringify(datas) : ''}`)
    relatorio.push({ conversa: this.chave, pessoa: this.pessoa, decisao, ferramenta: c.nome, resultado: r.resultado ?? null, datas })
    this.avancar(int(15, 60))
    return r
  }
}

class Turno {
  chamadas: Chamada[] = []
  entrada = 0
  saida = 0
  lido = 0
  constructor(readonly conv: Conversa, readonly fala: string) {}

  /** Uma volta do modelo: as chamadas desta volta, na ordem, como a rota grava. */
  async volta(...pedidas: [string, Record<string, unknown>][]): Promise<Chamada[]> {
    const c = this.conv
    // O modelo lê o histórico, a fala e o que já leu neste pedido, e pede as ferramentas.
    this.entrada += 5200 + Math.round((c.historico + chars(this.fala) + this.lido) / 3.8) + int(0, 400)
    this.saida += 45 * pedidas.length + int(60, 220)
    const quando = c.avancar(int(2, 6))
    const feitas: Chamada[] = []
    for (const [nome, a] of pedidas) {
      const id = callId()
      let r: { paraOModelo: any; cartao?: any }
      if (ENSAIO) r = await comRelogio(quando, () => ensaiar(c, nome, a))
      else {
        atorAtual = c.ctx.userId
        try { r = await comRelogio(quando, () => executarChamada(c.cf() as any, { nome, argumentos: JSON.stringify(a) })) } finally { atorAtual = null }
        if (r.cartao?.tipo === 'acao') {
          await um(db.from('copilot_acoes').update({ criada_em: isoDe(quando), expira_em: isoDe(quando + 15 * 60_000) }).eq('id', r.cartao.acaoId), 'datar a ação')
        }
      }
      if (r.paraOModelo && typeof r.paraOModelo === 'object' && 'erro' in r.paraOModelo) {
        throw new Error(`[${c.chave}] ${nome}(${JSON.stringify(a)}) → ${JSON.stringify(r.paraOModelo)}`)
      }
      this.lido += chars(r.paraOModelo)
      feitas.push({ nome, args: a, paraOModelo: r.paraOModelo, cartao: r.cartao, callId: id })
    }
    await c.gravar('ferramenta', {
      itens: [
        ...feitas.map(f => ({ type: 'function_call', call_id: f.callId, name: f.nome, arguments: JSON.stringify(f.args) })),
        ...feitas.map(f => ({ type: 'function_call_output', call_id: f.callId, output: JSON.stringify(f.paraOModelo ?? null) })),
      ],
    }, quando + 1500)
    this.chamadas.push(...feitas)
    if (ENSAIO) for (const f of feitas) console.log(`   · ${f.nome}(${JSON.stringify(f.args)})\n     ${JSON.stringify(f.paraOModelo).slice(0, 2500)}`)
    return feitas
  }
}

/** O ensaio: a mesma ferramenta, sem gravar (a leitura executa; a gravação só prepara). */
async function ensaiar(c: Conversa, nome: string, a: Record<string, unknown>): Promise<{ paraOModelo: any; cartao?: any }> {
  const f: any = ferramentasDoCargo(c.ctxCopilot).find((x: any) => x.nome === nome)
  if (!f) return { paraOModelo: { erro: `A ferramenta ${nome} não é liberada para ${EQUIPE_NOME[c.pessoa]}.` } }
  const p = f.parametros.safeParse(a)
  if (!p.success) return { paraOModelo: { erro: 'Argumentos inválidos.', detalhes: p.error.issues } }
  const cf = c.cf()
  if (f.tipo === 'leitura') { const r = await f.executar(cf, p.data); return { paraOModelo: r.dados, cartao: r.cartao } }
  const prep = await f.preparar(cf, p.data)
  if ('erro' in prep) return { paraOModelo: { erro: prep.erro } }
  return { paraOModelo: { status: 'aguardando_confirmacao', acao: prep.resumo }, cartao: { tipo: 'acao', acaoId: 'ensaio', resumo: prep.resumo, status: 'pendente' } }
}

// ─── Fase: as conversas ─────────────────────────────────────────────────────
const SONDA = args.includes('--sonda')
async function sonda() {
  const casos: [Pessoa, string, string, [string, Record<string, unknown>][]][] = [
    ['helena', '/admin/dashboard', '2026-11-03T08:40', [['indicadores', { aba: 'overview', periodo: 'last_month' }], ['indicadores', { aba: 'financeiro', periodo: 'last_month' }]]],
    ['paula', '/aurora-moema/dashboard', '2026-11-09T09:00', [['indicadores', { aba: 'overview', periodo: 'custom', de: '2026-11-02', ate: '2026-11-08', unidade: 'Moema' }], ['indicadores', { aba: 'comercial', periodo: 'custom', de: '2026-11-16', ate: '2026-11-22' }]]],
    ['helena', '/admin/dashboard', '2026-11-27T10:00', [['indicadores', { aba: 'vendas', periodo: 'month' }], ['clientes', { filtro: 'aniversariantes', mes: 11 }], ['clientes', { filtro: 'novos', dias: 30 }]]],
    ['renata', '/aurora-jardins/financeiro', '2026-11-16T09:00', [['lancamentos', { tipo: 'despesa', situacao: 'pagos', de: '2026-11-09', ate: '2026-11-15' }], ['procedimentos', { busca: 'rino' }]]],
    ['paula', '/aurora-moema/agenda', '2026-12-01T13:05', [['indicadores', { aba: 'agenda', periodo: 'week', unidade: 'Moema' }], ['estoque', { filtro: 'produto', produto: 'Toxina' }]]],
    ['renata', '/aurora-jardins/estoque', '2026-12-01T11:20', [['estoque', { filtro: 'abaixo_do_minimo' }]]],
    ['bruna', '/aurora-jardins/agenda', '2026-12-01T11:02', [['agendamentos', { de: '2026-12-02', ate: '2026-12-02' }], ['oportunidades', {}]]],
    ['larissa', '/aurora-moema/agenda', '2026-12-01T11:10', [['horarios_livres', { data: '2026-12-03', profissional: 'Juliana' }]]],
    ['helena', '/admin/clientes', '2026-12-01T11:50', [['clientes', { filtro: 'sem_visita', dias: 90 }]]],
  ]
  for (const [p, pagina, quando, chamadas] of casos) {
    const c = new Conversa('sonda', p, pagina, quando)
    await c.abrir()
    console.log(`\n=== ${EQUIPE_NOME[p]} · ${quando} · ferramentas: ${ferramentasDoCargo(c.ctxCopilot).map((f: any) => f.nome).join(', ')}`)
    for (const [nome, a] of chamadas) {
      const r = await comRelogio(brt(quando), () => ensaiar(c, nome, a))
      console.log(`· ${nome}(${JSON.stringify(a)})\n${JSON.stringify(r.paraOModelo, null, 1).slice(0, 5000)}\n${r.cartao ? `cartão: ${JSON.stringify(r.cartao).slice(0, 600)}` : ''}`)
    }
  }
}

// ─── Quem e o quê (lido do banco, pelos mesmos critérios a cada rodada) ─────
const S: any = {}
const dia = (s: string) => new RealDate(`${s}-03:00`).toISOString()
async function clientesComOportunidadeAberta(): Promise<Set<string>> {
  const l = await um(db.from('leads').select('client_id, crm_stages!inner(outcome)').eq('tenant_id', T).not('client_id', 'is', null).eq('crm_stages.outcome', 'OPEN'), 'oportunidades abertas')
  return new Set((l ?? []).map((x: any) => x.client_id))
}
async function clientesComLead(): Promise<Set<string>> {
  const l = await um(db.from('leads').select('client_id').eq('tenant_id', T).not('client_id', 'is', null), 'oportunidades')
  return new Set((l ?? []).map((x: any) => x.client_id))
}
async function clientesComAgendaFutura(): Promise<Set<string>> {
  const l = await um(db.from('appointments').select('client_id').in('branch_id', [R.J.id, R.M.id]).gte('scheduled_at', dia('2026-12-01T00:00')).neq('status', 'CANCELLED'), 'agenda futura')
  return new Set((l ?? []).map((x: any) => x.client_id))
}
/** O agendamento do critério (um só), com o nome da cliente e do procedimento. */
const escolhidosNoLocal = new Set<string>()
async function agendamento(unidade: 'J' | 'M', prof: string, quando: string, criadoAntes: string) {
  let l = await um(db.from('appointments').select('id, status, created_at, treatment_plan_id, client_id, clients(name, gender), procedures(name)')
    .eq('branch_id', R[unidade].id).eq('professional_id', R.eq[prof].id).eq('scheduled_at', dia(quando)), `o agendamento de ${quando}`)
  // `--local`: a Aurora do banco da máquina foi montada noutro instante e os
  // horários não batem com os da produção. Vale o agendado da mesma profissional,
  // na mesma unidade e no mesmo dia, que cumpre os mesmos critérios, o mais perto
  // do horário pedido (a produção segue exigindo o horário exato).
  if (LOCAL && (l ?? []).length !== 1) {
    const doDia = await um(db.from('appointments').select('id, status, created_at, scheduled_at, treatment_plan_id, client_id, clients(name, gender), procedures(name)')
      .eq('branch_id', R[unidade].id).eq('professional_id', R.eq[prof].id).eq('status', 'SCHEDULED').is('treatment_plan_id', null)
      .gte('scheduled_at', dia(`${quando.slice(0, 10)}T00:00`)).lt('scheduled_at', dia(`${quando.slice(0, 10)}T23:59`)).lt('created_at', dia(criadoAntes)), `os agendamentos de ${quando.slice(0, 10)}`)
    const alvo = new RealDate(dia(quando)).getTime()
    const perto = (doDia ?? []).filter((x: any) => !escolhidosNoLocal.has(x.id))
      .sort((x: any, y: any) => Math.abs(new RealDate(x.scheduled_at).getTime() - alvo) - Math.abs(new RealDate(y.scheduled_at).getTime() - alvo))[0]
    l = perto ? [perto] : []
  }
  const a = (l ?? [])[0]
  if (a) escolhidosNoLocal.add(a.id)
  if (!a || (l ?? []).length !== 1) throw new Error(`Agendamento ${prof} ${quando} não encontrado (ou mais de um).`)
  if (a.treatment_plan_id) throw new Error(`O agendamento ${quando} é de um plano.`)
  if (!ENSAIO && a.status !== 'SCHEDULED' && !estado.conversas[`usado:${a.id}`]) throw new Error(`O agendamento ${quando} está ${a.status}.`)
  if (a.created_at >= dia(criadoAntes)) throw new Error(`O agendamento ${quando} foi criado depois da conversa.`)
  return { id: a.id as string, cliente: a.clients.name as string, procedimento: a.procedures.name as string, clientId: a.client_id as string, g: a.clients.gender as string | null }
}
/** Uma cliente ativa, sem oportunidade aberta e sem nada na agenda daqui para a frente, que já fez `procedimento` na unidade. */
async function clienteDoProcedimento(unidade: 'J' | 'M', procedimentos: string[], criadaAntes: string, fora: string[], semLeadNenhum = false) {
  const procs = await um(db.from('procedures').select('id, name').eq('tenant_id', T).in('name', procedimentos), 'procedimentos')
  const feitos = await um(db.from('appointments').select('client_id').eq('branch_id', R[unidade].id).eq('status', 'COMPLETED').in('procedure_id', procs.map((p: any) => p.id)), 'atendimentos feitos')
  const ids = [...new Set((feitos ?? []).map((x: any) => x.client_id))] as string[]
  const abertas = semLeadNenhum ? await clientesComLead() : await clientesComOportunidadeAberta()
  const futuras = await clientesComAgendaFutura()
  const cl = await um(db.from('clients').select('id, name, created_at, phone, auth_id, gender').eq('tenant_id', T).eq('is_active', true).in('id', ids).lt('created_at', dia(criadaAntes)).order('name'), 'clientes')
  const ok = (cl ?? []).filter((c: any) => !abertas.has(c.id) && !futuras.has(c.id) && !fora.includes(c.id) && c.phone && !c.auth_id)
  if (!ok.length) throw new Error(`Nenhuma cliente para ${procedimentos.join('/')} em ${unidade}.`)
  // Sem a de nome repetido na rede (o Copilot perguntaria qual).
  for (const c of ok) {
    const iguais = await um(db.from('clients').select('id').eq('tenant_id', T).ilike('name', c.name), 'homônimas')
    if ((iguais ?? []).length === 1) return { id: c.id as string, nome: c.name as string, g: c.gender as string | null }
  }
  throw new Error('Só homônimas.')
}
async function selecionar() {
  S.cancelar = await agendamento('J', 'camila', '2026-12-02T12:15', '2026-11-28T09:00')
  S.confirmar = await agendamento('J', 'camila', '2026-12-02T13:05', '2026-12-01T11:00')
  S.remarcar = await agendamento('M', 'fernanda', '2026-12-04T13:15', '2026-11-26T15:00')
  S.naoRemarcar = await agendamento('J', 'camila', '2026-12-03T11:35', '2026-12-01T12:40')
  S.agendarN24 = await clienteDoProcedimento('J', ['Limpeza de pele profunda'], '2026-11-20T00:00', [])
  S.agendarD01 = await clienteDoProcedimento('M', ['Massagem modeladora', 'Drenagem linfática'], '2026-11-20T00:00', [S.agendarN24.id])
  S.oportunidadeN12 = await clienteDoProcedimento('J', ['Depilação a laser (axilas)'], '2026-11-01T00:00', [S.agendarN24.id, S.agendarD01.id], true)
  const pacotes = await um(db.from('client_packages').select('id, client_id, total_sessions, used_sessions, purchased_at, clients(name, gender), service_packages(name)')
    .eq('branch_id', R.J.id).is('cancelado_em', null).lt('purchased_at', dia('2026-11-25T00:00')).order('purchased_at', { ascending: false }), 'pacotes')
  const comSaldo = (pacotes ?? []).filter((p: any) => Number(p.used_sessions) < Number(p.total_sessions))
  if (!comSaldo.length) throw new Error('Nenhum pacote com sessões.')
  S.pacote = { cliente: comSaldo[0].clients.name as string, clientId: comSaldo[0].client_id as string, g: comSaldo[0].clients.gender as string | null }
  console.log('Escolhidos:', JSON.stringify(Object.fromEntries(Object.entries(S).map(([k, v]: any) => [k, v.cliente ?? v.nome]))))
}

// ─── Texto ──────────────────────────────────────────────────────────────────
const e = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`
const primeiroNome = (n: string) => n.replace(/^Dra?\.\s+/, '').split(' ')[0]!
const CONFIRA = 'Confira e confirme no cartão abaixo.'
const dataBr = (ymd: string) => ymd.split('-').reverse().slice(0, 2).join('/')
// O artigo pelo gênero da ficha (`clients.gender`): "a Elaine", "o Felipe".
const oa = (g: string | null | undefined) => g === 'M' ? 'o' : 'a'
const OA = (g: string | null | undefined) => oa(g).toUpperCase()
const ela = (g: string | null | undefined) => g === 'M' ? 'ele' : 'ela'
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const numero = (s: string) => Number(String(s).replace(/\./g, '').replace(',', '.').match(/-?\d+(\.\d+)?/)?.[0] ?? NaN)
async function generoDaCliente(id: string | null | undefined): Promise<string | null> {
  if (!id) return null
  const c = await um(db.from('clients').select('gender').eq('id', id).maybeSingle(), 'o gênero da ficha')
  return c?.gender ?? null
}

// ─── As conversas, na ordem do tempo ────────────────────────────────────────
type Roteiro = { chave: string; pessoa: Pessoa; pagina: string; inicio: string; fazer: (c: Conversa) => Promise<void> }
const ROTEIROS: Roteiro[] = [
  {
    chave: 'N03-helena-outubro', pessoa: 'helena', pagina: '/admin/dashboard', inicio: '2026-11-03T08:40',
    async fazer(c) {
      await c.pedido('Bom dia! Como a rede fechou outubro?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'overview', periodo: 'last_month' }])
        const d = r!.paraOModelo
        return `Outubro fechou com **${d.faturamento}** de faturamento na rede, contra ${d.faturamentoAnterior} em setembro.\n\n` +
          `- Atendimentos concluídos: ${d.atendimentosConcluidos} (eram ${d.atendimentosConcluidosAnterior})\n` +
          `- Ticket médio: ${d.ticketMedio}\n- Clientes novos: ${d.novosClientes}\n- Lucro: ${d.lucro} (margem de ${d.margem})`
      })
      await c.pedido('E separado por unidade?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'financeiro', periodo: 'last_month' }])
        const d = r!.paraOModelo
        const rec = d.receitaPorUnidade.map((u: any) => `- ${u.unidade}: ${u.atual ?? u.valor}${u.anterior ? ` (em setembro, ${u.anterior})` : ''}`).join('\n')
        const desp = (d.despesaPorUnidade ?? []).map((u: any) => `${u.unidade} ${u.valor ?? u.atual}`)
        return `Receita de outubro por unidade:\n\n${rec}${desp.length ? `\n\nDespesas pagas no mês: ${e(desp)}.` : ''}`
      }, 40)
      await c.pedido('O que mais pesou nas despesas?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'financeiro', periodo: 'last_month' }])
        const cats = r!.paraOModelo.despesaPorCategoria.slice(0, 3).map((x: any) => `${x.categoria} (${x.valor})`)
        return `As três maiores categorias de outubro foram ${e(cats)}, de um total de ${r!.paraOModelo.despesas} em despesas pagas.`
      }, 70)
    },
  },
  {
    chave: 'N04-renata-dedetizacao', pessoa: 'renata', pagina: '/aurora-jardins/financeiro', inicio: '2026-11-04T09:15',
    async fazer(c) {
      const t = await c.pedido('Lança a dedetização da unidade: R$ 690, vence dia 10', async t => {
        await t.volta(['lancar', { tipo: 'despesa', descricao: 'Dedetização e controle de pragas', valor: 690, categoria: 'Manutenção', vencimento: '2026-11-10' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[0]!, 'confirmar', t.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'N05-bruna-rinomodelacao', pessoa: 'bruna', pagina: '/aurora-jardins/agenda', inicio: '2026-11-05T10:22',
    async fazer(c) {
      await c.pedido('quanto tá a rinomodelação e quanto tempo dura?', async t => {
        const [r] = await t.volta(['procedimentos', { busca: 'rinomodelação' }])
        const p = r!.paraOModelo.procedimentos[0]
        return `A ${p.nome} está ${p.preco} aqui na unidade, e a sessão dura ${p.duracaoMin} minutos.`
      })
      await c.pedido('e o preenchimento labial?', async t => {
        const [r] = await t.volta(['procedimentos', { busca: 'labial' }])
        const p = r!.paraOModelo.procedimentos[0]
        return `${p.nome}: ${p.preco}, ${p.duracaoMin} minutos.`
      }, 35)
    },
  },
  {
    chave: 'N06-larissa-oportunidade', pessoa: 'larissa', pagina: '/aurora-moema/oportunidades', inicio: '2026-11-06T14:08',
    async fazer(c) {
      const t = await c.pedido('Cria uma oportunidade pra Tatiana Lacerda, (11) 90000-1301. Veio pelo Instagram, quer drenagem pós-operatório de abdominoplastia, liberada pelo médico a partir do dia 15', async t => {
        await t.volta(['criar_oportunidade', { nome: 'Tatiana Lacerda', telefone: '(11) 90000-1301', origem: 'Instagram', interesse: ['Drenagem linfática'], observacao: 'Pós-operatório de abdominoplastia; liberada pelo médico a partir de 15/11.' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[0]!, 'confirmar')
    },
  },
  {
    chave: 'N09-paula-semana', pessoa: 'paula', pagina: '/aurora-moema/dashboard', inicio: '2026-11-09T08:55',
    async fazer(c) {
      await c.pedido('Como foi a semana passada aqui na Moema?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'overview', periodo: 'custom', de: '2026-11-02', ate: '2026-11-08', unidade: 'Moema' }])
        const d = r!.paraOModelo
        return `De 02/11 a 08/11 a Aurora Moema faturou **${d.faturamento}** (na semana anterior, ${d.faturamentoAnterior}).\n\n` +
          `- ${d.atendimentosConcluidos} atendimentos concluídos de ${d.agendamentos} agendamentos, com ${d.cancelados} cancelamentos e ${d.faltas} faltas\n` +
          `- Aproveitamento da agenda: ${d.aproveitamento.valor}\n- Ticket médio: ${d.ticketMedio}\n\n` +
          `As despesas pagas no período somaram ${d.despesas}, e o lucro da semana ficou em ${d.lucro}.`
      })
    },
  },
  {
    chave: 'N10-renata-autoclave', pessoa: 'renata', pagina: '/aurora-jardins/financeiro', inicio: '2026-11-10T10:31',
    async fazer(c) {
      const t1 = await c.pedido('Paguei a manutenção da autoclave agora, R$ 450 no pix', async t => {
        await t.volta(['lancar', { tipo: 'despesa', descricao: 'Manutenção preventiva da autoclave', valor: 450, categoria: 'Manutenção', pago: true, forma: 'pix' }])
        return CONFIRA
      })
      await c.decidir(t1.chamadas[0]!, 'confirmar', t1.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
      const t2 = await c.pedido('A dedetização também já foi paga, pix', async t => {
        const [r] = await t.volta(['lancamentos', { tipo: 'despesa', situacao: 'em_aberto' }])
        const l = r!.paraOModelo.lancamentos.find((x: any) => /Dedetiza/.test(x.descricao))
        if (!l) { if (ENSAIO) return '(ensaio: a dedetização só existe depois do Confirmar de 04/11)'; throw new Error('A dedetização não apareceu em aberto.') }
        await t.volta(['marcar_pago', { lancamento: l.id, forma: 'pix' }])
        return CONFIRA
      }, 25)
      await c.decidir(t2.chamadas[1]!, 'confirmar')
    },
  },
  {
    chave: 'N11-helena-aniversariantes', pessoa: 'helena', pagina: '/admin/clientes', inicio: '2026-11-11T16:40',
    async fazer(c) {
      await c.pedido('Quem faz aniversário este mês?', async t => {
        const [r] = await t.volta(['clientes', { filtro: 'aniversariantes', mes: 11 }])
        const l = r!.paraOModelo.clientes
        const depois = l.filter((x: any) => Number(x.detalhe.replace(/\D/g, '')) >= 11).length
        return `São ${plural(l.length, 'cliente', 'clientes')} fazendo aniversário em novembro, ${depois === 1 ? '1 ainda por vir' : `${depois} ainda por vir`} a partir de hoje. A lista com os links para as fichas está no cartão.`
      })
    },
  },
  {
    chave: 'N12-bruna-oportunidade-cliente', pessoa: 'bruna', pagina: '/aurora-jardins/oportunidades', inicio: '2026-11-12T11:47',
    async fazer(c) {
      const nome = S.oportunidadeN12.nome
      const t = await c.pedido(`${OA(S.oportunidadeN12.g)} ${nome} chamou no WhatsApp querendo pacote de depilação a laser das pernas, 5 sessões. Cria a oportunidade pra mim, uns R$ 2.100`, async t => {
        await t.volta(['criar_oportunidade', { cliente: nome, origem: 'WhatsApp', interesse: ['Depilação a laser (pernas inteiras)'], valor: 2100, observacao: 'Quer pacote de 5 sessões; perguntou se dá para parcelar em 3x.' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[0]!, 'confirmar', t.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'N13-paula-radiofrequencia', pessoa: 'paula', pagina: '/aurora-moema/financeiro', inicio: '2026-11-13T15:12',
    async fazer(c) {
      const t1 = await c.pedido('Lança a revisão do aparelho de radiofrequência, R$ 380, vencimento dia 20', async t => {
        await t.volta(['lancar', { tipo: 'despesa', descricao: 'Revisão do aparelho de radiofrequência', valor: 380, categoria: 'Manutenção', vencimento: '2026-11-20' }])
        return CONFIRA
      })
      await c.decidir(t1.chamadas[0]!, 'cancelar')
      const t2 = await c.pedido('Cancelei, o valor certo é R$ 360. Pode lançar de novo', async t => {
        await t.volta(['lancar', { tipo: 'despesa', descricao: 'Revisão do aparelho de radiofrequência', valor: 360, categoria: 'Manutenção', vencimento: '2026-11-20' }])
        return CONFIRA
      }, 20)
      await c.decidir(t2.chamadas[0]!, 'confirmar', t2.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'N16-renata-despesas-semana', pessoa: 'renata', pagina: '/aurora-jardins/financeiro', inicio: '2026-11-16T09:05',
    async fazer(c) {
      await c.pedido('Quais despesas foram pagas semana passada?', async t => {
        const [r] = await t.volta(['lancamentos', { tipo: 'despesa', situacao: 'pagos', de: '2026-11-09', ate: '2026-11-15' }])
        const d = r!.paraOModelo
        const maior = [...d.lancamentos].sort((a: any, b: any) => numero(b.valor) - numero(a.valor))[0]
        return `Na ${d.procurouEm}, de 09/11 a 15/11, foram ${d.quantidade} despesas pagas. A maior foi ${maior.descricao} (${maior.valor}, paga em ${dataBr(maior.pagoEm)}). Os detalhes de cada uma estão no Financeiro.`
      })
      await c.pedido('E quanto entrou na mesma semana?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'financeiro', periodo: 'custom', de: '2026-11-09', ate: '2026-11-15' }])
        const d = r!.paraOModelo
        const formas = d.receitaPorFormaDePagamento.map((x: any) => `${x.forma} ${x.valor}`)
        return `Entraram **${d.receita}** na semana (${e(formas)}). As despesas pagas somaram ${d.despesas}.`
      }, 50)
    },
  },
  {
    chave: 'N18-helena-mes-parcial', pessoa: 'helena', pagina: '/admin/dashboard', inicio: '2026-11-18T19:10',
    async fazer(c) {
      await c.pedido('Como está novembro até agora comparado com o mesmo período de outubro?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'overview', periodo: 'month' }])
        const d = r!.paraOModelo
        return `Até hoje, novembro soma **${d.faturamento}** de faturamento, contra ${d.faturamentoAnterior} no mesmo número de dias de outubro.\n\n` +
          `- Atendimentos concluídos: ${d.atendimentosConcluidos} (${d.atendimentosConcluidosAnterior} no período anterior)\n- Ticket médio: ${d.ticketMedio}\n- Clientes novos: ${d.novosClientes} (${d.novosClientesAnterior} antes)`
      })
    },
  },
  {
    chave: 'N19-larissa-criolipolise', pessoa: 'larissa', pagina: '/aurora-moema/agenda', inicio: '2026-11-19T10:44',
    async fazer(c) {
      await c.pedido('A gente faz criolipólise aqui na Moema?', async t => {
        const [r] = await t.volta(['procedimentos', { busca: 'criolipólise' }])
        const p = r!.paraOModelo.procedimentos[0]
        if (!p) return 'A Aurora Moema não oferece criolipólise no momento.'
        return `Faz, sim: ${p.nome}, ${p.preco}, com ${p.duracaoMin} minutos de sessão.`
      })
    },
  },
  {
    chave: 'N19-paula-contas-da-semana', pessoa: 'paula', pagina: '/aurora-moema/financeiro', inicio: '2026-11-19T17:20',
    async fazer(c) {
      const t = await c.pedido('Paga a revisão da radiofrequência que vence amanhã, foi no boleto', async t => {
        const [r] = await t.volta(['lancamentos', { tipo: 'despesa', situacao: 'em_aberto' }])
        const l = r!.paraOModelo.lancamentos.find((x: any) => /radiofrequ/i.test(x.descricao))
        if (!l) { if (ENSAIO) return '(ensaio: a revisão só existe depois do Confirmar de 13/11)'; throw new Error('A revisão não apareceu em aberto.') }
        await t.volta(['marcar_pago', { lancamento: l.id, forma: 'boleto' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[1]!, 'confirmar')
    },
  },
  {
    chave: 'N23-paula-comercial', pessoa: 'paula', pagina: '/aurora-moema/oportunidades', inicio: '2026-11-23T09:30',
    async fazer(c) {
      await c.pedido('Como foi o comercial na semana passada?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'comercial', periodo: 'custom', de: '2026-11-16', ate: '2026-11-22' }])
        const d = r!.paraOModelo
        const origens = d.conversaoPorOrigem.map((x: any) => `${x.origem} (${x.leads})`)
        const etapas = d.funil.etapas.filter((x: any) => x.oportunidades > 0).map((x: any) => `${x.oportunidades} em ${x.etapa}`)
        const emContato = d.funil.etapas.find((x: any) => x.etapa === 'Em contato')?.oportunidades ?? 0
        return `De 16/11 a 22/11 entraram **${plural(d.oportunidades, 'oportunidade', 'oportunidades')}** na ${d.unidade}; ${d.ganhas === 0 ? 'nenhuma foi ganha até agora' : `${d.ganhas} ${d.ganhas === 1 ? 'foi ganha' : 'foram ganhas'} (conversão de ${d.conversao})`}.\n\n` +
          `- Por origem: ${e(origens)}\n- Onde estão: ${e(etapas)}` +
          (d.ganhas === 0 && emContato ? `\n\n${emContato === 1 ? 'A que está' : `As ${emContato} que estão`} em contato ${emContato === 1 ? 'é a mais perto' : 'são as mais perto'} de avançar.` : '')
      })
    },
  },
  {
    chave: 'N24-bruna-agendar', pessoa: 'bruna', pagina: '/aurora-jardins/agenda', inicio: '2026-11-24T14:36',
    async fazer(c) {
      const nome = S.agendarN24.nome
      const t = await c.pedido(`Agenda uma limpeza de pele profunda pra ${nome} com a Camila, quinta dia 10/12 às 11h30`, async t => {
        await t.volta(['agendar', { cliente: nome, procedimento: 'Limpeza de pele profunda', profissional: 'Camila', data: '2026-12-10', hora: '11:30' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[0]!, 'confirmar', t.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'N25-renata-ontem', pessoa: 'renata', pagina: '/aurora-jardins/financeiro', inicio: '2026-11-25T08:50',
    async fazer(c) {
      await c.pedido('Quanto entrou ontem? Separa por forma de pagamento', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'financeiro', periodo: 'custom', de: '2026-11-24', ate: '2026-11-24' }])
        const d = r!.paraOModelo
        const formas = d.receitaPorFormaDePagamento.map((x: any) => `- ${x.forma}: ${x.valor}`).join('\n')
        return `Ontem (24/11) entraram **${d.receita}** na Aurora Jardins:\n\n${formas}`
      })
    },
  },
  {
    chave: 'N26-larissa-remarcar', pessoa: 'larissa', pagina: '/aurora-moema/agenda', inicio: '2026-11-26T15:02',
    async fazer(c) {
      const a = S.remarcar
      const t = await c.pedido(`${OA(a.g)} ${a.cliente} pediu pra passar a ${a.procedimento.toLowerCase()} de sexta (4/12) pra quinta dia 10 às 10h, mesma profissional`, async t => {
        const [r] = await t.volta(['agendamentos', { cliente: a.cliente, de: '2026-12-04', ate: '2026-12-04' }])
        const ag = r!.paraOModelo.agendamentos.find((x: any) => x.id === a.id)
        if (!ag) throw new Error('O agendamento a remarcar não apareceu.')
        await t.volta(['remarcar', { agendamento: a.id, data: '2026-12-10', hora: '10:00' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[1]!, 'confirmar')
    },
  },
  {
    chave: 'N27-helena-validade', pessoa: 'helena', pagina: '/admin/estoque', inicio: '2026-11-27T11:15',
    async fazer(c) {
      await c.pedido('Tem algum lote vencendo nos próximos 60 dias?', async t => {
        const [r] = await t.volta(['estoque', { filtro: 'vencendo', dias: 60 }])
        const d = r!.paraOModelo
        if (!d.itens?.length) return 'Nenhum lote vence nos próximos 60 dias, em nenhuma das unidades.'
        const l = d.itens.map((x: any) => `- ${x.produto} (${x.unidade})${x.lotes?.length ? `: ${x.lotes.map((y: any) => `lote ${y.lote} vence ${dataBr(y.vence)}`).join('; ')}` : ''}`).join('\n')
        return `Sim, ${d.itens.length === 1 ? 'um produto tem' : `${d.itens.length} produtos têm`} lote vencendo em até 60 dias:\n\n${l}`
      })
    },
  },
  {
    chave: 'N28-bruna-cancelar', pessoa: 'bruna', pagina: '/aurora-jardins/agenda', inicio: '2026-11-28T09:40',
    async fazer(c) {
      const a = S.cancelar
      const t = await c.pedido(`Cancela a ${a.procedimento.toLowerCase()} d${oa(a.g)} ${a.cliente} de quarta, dia 2. ${ela(a.g) === 'ele' ? 'Ele' : 'Ela'} vai viajar e remarca quando voltar`, async t => {
        const [r] = await t.volta(['agendamentos', { cliente: a.cliente, de: '2026-12-02', ate: '2026-12-02' }])
        if (!r!.paraOModelo.agendamentos.some((x: any) => x.id === a.id)) throw new Error('O agendamento a cancelar não apareceu.')
        await t.volta(['cancelar_agendamento', { agendamento: a.id, motivo: 'Cliente vai viajar; remarca quando voltar.' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[1]!, 'confirmar')
    },
  },
  {
    chave: 'N30-renata-semana', pessoa: 'renata', pagina: '/aurora-jardins/dashboard', inicio: '2026-11-30T08:10',
    async fazer(c) {
      await c.pedido('Resumo da semana passada da unidade', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'overview', periodo: 'custom', de: '2026-11-23', ate: '2026-11-29' }])
        const d = r!.paraOModelo
        return `Aurora Jardins, de 23/11 a 29/11:\n\n- Faturamento: **${d.faturamento}** (semana anterior: ${d.faturamentoAnterior})\n` +
          `- ${d.atendimentosConcluidos} atendimentos concluídos de ${d.agendamentos} agendamentos (${plural(d.cancelados, 'cancelado', 'cancelados')}, ${plural(d.faltas, 'falta', 'faltas')})\n` +
          `- Ticket médio: ${d.ticketMedio}\n- Comissões lançadas: ${d.comissoesLancadas}`
      })
    },
  },
  {
    chave: 'N30-paula-coffee', pessoa: 'paula', pagina: '/aurora-moema/financeiro', inicio: '2026-11-30T12:25',
    async fazer(c) {
      const t = await c.pedido('Lança o coffee break do workshop de skincare de sábado: R$ 236,80, paguei no débito. Categoria marketing', async t => {
        await t.volta(['lancar', { tipo: 'despesa', descricao: 'Coffee break do workshop de skincare', valor: 236.8, categoria: 'Marketing', categoriaDaPessoa: true, pago: true, forma: 'débito' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[0]!, 'confirmar')
    },
  },
  {
    chave: 'N30-helena-novos', pessoa: 'helena', pagina: '/admin/clientes', inicio: '2026-11-30T18:05',
    async fazer(c) {
      await c.pedido('Quantos clientes novos entraram nos últimos 30 dias?', async t => {
        const [r] = await t.volta(['clientes', { filtro: 'novos', dias: 30 }])
        const l = r!.paraOModelo.clientes
        const ultima = [...l].map((x: any) => x.detalhe.replace('desde ', '')).sort().pop()
        return `${plural(l.length, 'cliente novo', 'clientes novos')} nos últimos 30 dias; o cadastro mais recente é de ${dataBr(ultima)}. Os nomes e os links estão no cartão.`
      })
    },
  },
  {
    chave: 'D01-bruna-agenda-amanha', pessoa: 'bruna', pagina: '/aurora-jardins/agenda', inicio: '2026-12-01T11:02',
    async fazer(c) {
      const a = S.confirmar
      await c.pedido('Como tá a agenda de amanhã?', async t => {
        const [r] = await t.volta(['agendamentos', { de: '2026-12-02', ate: '2026-12-02' }])
        const d = r!.paraOModelo
        const porSituacao: Record<string, number> = {}
        for (const x of d.agendamentos) porSituacao[x.status] = (porSituacao[x.status] ?? 0) + 1
        const profs = [...new Set(d.agendamentos.map((x: any) => x.profissional))] as string[]
        return `Amanhã (quarta, 02/12) são **${d.total} agendamentos** na Aurora Jardins, com ${e(profs)}. ${e(Object.entries(porSituacao).map(([s, n]) => `${n} ${s}${n > 1 ? 's' : ''}`))}. O horário de cada um está no cartão.`
      })
      const t = await c.pedido(`${OA(a.g)} ${a.cliente} confirmou agora pelo telefone, marca como confirmado`, async t => {
        await t.volta(['confirmar_agendamento', { agendamento: a.id }])
        return CONFIRA
      }, 95)
      await c.decidir(t.chamadas[0]!, 'confirmar')
    },
  },
  {
    chave: 'D01-larissa-encaixe', pessoa: 'larissa', pagina: '/aurora-moema/agenda', inicio: '2026-12-01T11:10',
    async fazer(c) {
      const nome = S.agendarD01.nome
      await c.pedido(`${OA(S.agendarD01.g)} ${nome} quer fazer massagem modeladora quinta à tarde. Quem tem horário?`, async t => {
        const [ju, fe] = await t.volta(
          ['horarios_livres', { data: '2026-12-03', profissional: 'Juliana', procedimento: 'Massagem modeladora' }],
          ['horarios_livres', { data: '2026-12-03', profissional: 'Fernanda', procedimento: 'Massagem modeladora' }],
        )
        const tarde = (l: string[]) => l.filter(h => h >= '12:00')
        const j = tarde(ju!.paraOModelo.livres), f = tarde(fe!.paraOModelo.livres)
        if (!j.includes('17:00')) throw new Error(`A Juliana não tem 17:00 livre: ${j.join(', ')}`)
        return `Na quinta (03/12) à tarde, para massagem modeladora (60 min):\n\n- Juliana Prado: ${j.length ? e(j) : 'sem horário'}\n- Fernanda Alves: ${f.length ? e(f) : 'sem horário livre'}`
      })
      const t = await c.pedido('Marca com a Juliana às 17h', async t => {
        await t.volta(['agendar', { cliente: nome, procedimento: 'Massagem modeladora', profissional: 'Juliana', data: '2026-12-03', hora: '17:00' }])
        return CONFIRA
      }, 70)
      await c.decidir(t.chamadas[0]!, 'confirmar', t.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'D01-renata-estoque', pessoa: 'renata', pagina: '/aurora-jardins/estoque', inicio: '2026-12-01T11:20',
    async fazer(c) {
      await c.pedido('O que está abaixo do mínimo no estoque?', async t => {
        const [r] = await t.volta(['estoque', { filtro: 'abaixo_do_minimo' }])
        const itens = r!.paraOModelo.itens
        const l = itens.map((x: any) => `- ${x.produto}: ${x.saldo} (mínimo ${x.minimoNaTela.replace(' (do cadastro)', '')})`).join('\n')
        const abaixo = itens.filter((x: any) => numero(x.saldo) < Number(x.minimo)).map((x: any) => x.produto)
        return `Na ${r!.paraOModelo.procurouEm}, ${plural(itens.length, 'item está', 'itens estão')} no mínimo ou abaixo dele:\n\n${l}` +
          (abaixo.length ? `\n\nAbaixo do mínimo: ${e(abaixo)}.${itens.length - abaixo.length ? ` ${itens.length - abaixo.length === 1 ? 'O outro está' : 'Os outros estão'} no limite.` : ''}` : '')
      })
      const t = await c.pedido('Chegaram 10 ampolas capilares da BioEstética Insumos agora, R$ 38 cada, lote AC2611, validade 30/06/2027', async t => {
        await t.volta(['entrada_de_estoque', { produto: 'Ampola capilar', quantidade: 10, custoUnitario: 38, lote: 'AC2611', validade: '2027-06-30', fornecedor: 'BioEstética Insumos' }])
        return CONFIRA
      }, 120)
      await c.decidir(t.chamadas[0]!, 'confirmar')
    },
  },
  {
    chave: 'D01-paula-toxina', pessoa: 'paula', pagina: '/aurora-moema/estoque', inicio: '2026-12-01T11:35',
    async fazer(c) {
      await c.pedido('Quanto temos de toxina?', async t => {
        const [r] = await t.volta(['estoque', { filtro: 'produto', produto: 'Toxina' }])
        const x = r!.paraOModelo.itens[0]
        return `${x.produto} na Aurora Moema: ${x.saldo}. O mínimo é ${x.minimoNaTela.replace(' (do cadastro)', '')}.${x.lotes?.length === 1 ? ` Está tudo no lote ${x.lotes[0].lote}, que vence em ${x.lotes[0].vence.split('-').reverse().join('/')}.` : x.lotes?.length ? ` São ${x.lotes.length} lotes; o primeiro a vencer é o ${x.lotes[0].lote}, em ${x.lotes[0].vence.split('-').reverse().join('/')}.` : ''}`
      })
      const t = await c.pedido('Fiz a contagem do protetor solar: tem 5, não 7. Duas unidades foram para a vitrine de amostras. Ajusta', async t => {
        await t.volta(['ajuste_de_estoque', { produto: 'Protetor solar', novoSaldo: 5, motivo: 'Contagem de 01/12: 2 unidades foram para a vitrine de amostras.' }])
        return CONFIRA
      }, 60)
      await c.decidir(t.chamadas[0]!, 'confirmar')
    },
  },
  {
    chave: 'D01-helena-sem-visita', pessoa: 'helena', pagina: '/admin/clientes', inicio: '2026-12-01T11:50',
    async fazer(c) {
      let alvo: any
      await c.pedido('Quem está há mais de 90 dias sem vir?', async t => {
        const [r] = await t.volta(['clientes', { filtro: 'sem_visita', dias: 90 }])
        const l = r!.paraOModelo.clientes
        const abertas = await clientesComOportunidadeAberta()
        alvo = l.find((x: any) => !abertas.has(x.id))
        if (!alvo) throw new Error('Ninguém sem oportunidade aberta.')
        return `${l.length === 1 ? 'Uma cliente está' : `${l.length} clientes estão`} há mais de 90 dias sem visita em nenhuma unidade: ${e(l.map((x: any) => `${x.nome} (${x.detalhe.replace('última visita ', 'última em ').replace(/(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1')})`))}.`
      })
      const t = await c.pedido(`Cria uma oportunidade de retorno pra ${alvo.nome}, limpeza de pele, e deixa com a Bruna`, async t => {
        await t.volta(['criar_oportunidade', { cliente: alvo.nome, interesse: ['Limpeza de pele profunda'], responsavel: 'Bruna Lopes', observacao: 'Retorno: sem visita há mais de 90 dias.' }])
        return CONFIRA
      }, 80)
      await c.decidir(t.chamadas[0]!, 'confirmar', t.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'D01-larissa-caixa', pessoa: 'larissa', pagina: '/aurora-moema/agenda', inicio: '2026-12-01T12:05',
    async fazer(c) {
      await c.pedido('Quanto entrou hoje no caixa?', async () =>
        'Sua permissão não abre o Financeiro nem os Relatórios, então não consigo ver quanto entrou hoje. Quem tem o Financeiro em Ver vê isso no Financeiro da unidade.')
      await c.pedido('Tá. E a agenda da Fernanda na quinta?', async t => {
        const [r] = await t.volta(['agendamentos', { de: '2026-12-03', ate: '2026-12-03', profissional: 'Fernanda Alves' }])
        const d = r!.paraOModelo
        const l = d.agendamentos.map((x: any) => `${x.quando.split(' às ')[1]} ${x.procedimento.toLowerCase()}`)
        return `A Fernanda tem ${plural(d.total, 'atendimento', 'atendimentos')} na quinta (03/12): ${e(l)}. Os nomes e os links estão no cartão.`
      }, 45)
    },
  },
  {
    chave: 'D01-bruna-funil', pessoa: 'bruna', pagina: '/aurora-jardins/oportunidades', inicio: '2026-12-01T12:20',
    async fazer(c) {
      let alvo: any
      await c.pedido('Quais oportunidades minhas estão em contato?', async t => {
        const [r] = await t.volta(['oportunidades', { etapa: 'Em contato' }])
        const minhas = r!.paraOModelo.oportunidades.filter((x: any) => x.responsavel === 'Bruna Lopes')
        alvo = minhas[0]
        if (!alvo) throw new Error('Nenhuma da Bruna em contato.')
        const lead = await um(db.from('leads').select('client_id').eq('id', alvo.id).maybeSingle(), 'a oportunidade')
        alvo.g = await generoDaCliente(lead?.client_id)
        return `Em "Em contato", ${minhas.length === 1 ? 'uma é sua' : `${minhas.length} são suas`}: ${e(minhas.map((x: any) => `${x.nome} (${x.valor})`))}.`
      })
      const t = await c.pedido(`${OA(alvo.g)} ${primeiroNome(alvo.nome)} marcou avaliação, passa pra Avaliação`, async t => {
        await t.volta(['mover_etapa', { oportunidade: alvo.id, etapa: 'Avaliação' }])
        return CONFIRA
      }, 55)
      await c.decidir(t.chamadas[0]!, 'confirmar', t.chamadas[0]!.cartao?.resumo?.escolhas?.[0]?.chave)
    },
  },
  {
    chave: 'D01-renata-remarcar-desistiu', pessoa: 'renata', pagina: '/aurora-jardins/agenda', inicio: '2026-12-01T12:40',
    async fazer(c) {
      const a = S.naoRemarcar
      const t = await c.pedido(`Passa a ${a.procedimento.toLowerCase()} d${oa(a.g)} ${a.cliente} de quinta para quarta dia 9 às 18h`, async t => {
        const [r] = await t.volta(['agendamentos', { cliente: a.cliente, de: '2026-12-03', ate: '2026-12-03' }])
        if (!r!.paraOModelo.agendamentos.some((x: any) => x.id === a.id)) throw new Error('O agendamento não apareceu.')
        await t.volta(['remarcar', { agendamento: a.id, data: '2026-12-09', hora: '18:00' }])
        return CONFIRA
      })
      await c.decidir(t.chamadas[1]!, 'cancelar')
      await c.pedido(`Cancelei, ${ela(a.g)} ligou de novo e vai manter quinta`, async () =>
        `Certo, nada foi alterado: a ${a.procedimento.toLowerCase()} d${oa(a.g)} ${a.cliente} continua na quinta (03/12).`, 15)
    },
  },
  {
    chave: 'D01-paula-agenda-semana', pessoa: 'paula', pagina: '/aurora-moema/dashboard', inicio: '2026-12-01T13:05',
    async fazer(c) {
      await c.pedido('Como está a agenda desta semana na Moema?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'agenda', periodo: 'week', unidade: 'Moema' }])
        const d = r!.paraOModelo
        const st = d.porStatus.map((x: any) => `${x.n} ${x.status}${x.n > 1 ? 's' : ''}`)
        return `Nesta semana a ${d.unidade} tem ${plural(d.porUnidade[0].total, 'agendamento', 'agendamentos')} na agenda: ${e(st)}.\n\n- Taxa de conclusão: ${d.taxaDeConclusao.valor} (conta a semana inteira, inclusive o que ainda vai acontecer)\n- Aproveitamento até agora: ${d.aproveitamento.valor}`
      })
    },
  },
  {
    chave: 'D01-helena-novembro', pessoa: 'helena', pagina: '/admin/relatorios', inicio: '2026-12-01T13:20',
    async fazer(c) {
      await c.pedido('Fecha novembro pra mim: receita, despesas e lucro por unidade', async t => {
        const [ov, fi] = await t.volta(['indicadores', { aba: 'overview', periodo: 'last_month' }], ['indicadores', { aba: 'financeiro', periodo: 'last_month' }])
        const o = ov!.paraOModelo, f = fi!.paraOModelo
        const rec = f.receitaPorUnidade.map((u: any) => `- ${u.unidade}: receita ${u.atual}, despesas ${f.despesaPorUnidade.find((x: any) => x.unidade === u.unidade)?.valor ?? 'R$ 0,00'}`).join('\n')
        return `Novembro na rede: **${o.faturamento}** de receita (outubro: ${o.faturamentoAnterior}), ${o.despesas} de despesas pagas e lucro de ${o.lucro} (margem de ${o.margem}).\n\nPor unidade:\n\n${rec}`
      })
      await c.pedido('E as vendas, por tipo?', async t => {
        const [r] = await t.volta(['indicadores', { aba: 'vendas', periodo: 'last_month' }])
        const d = r!.paraOModelo
        const tipos = d.porTipo.filter((x: any) => x.vendas > 0).map((x: any) => `- ${x.tipo}: ${x.vendas} (${x.total})`).join('\n')
        return `Em novembro foram ${d.vendas} vendas, somando **${d.total}**:\n\n${tipos}`
      }, 60)
    },
  },
  {
    chave: 'D01-bruna-pacote', pessoa: 'bruna', pagina: '/aurora-jardins/clientes', inicio: '2026-12-01T13:35',
    async fazer(c) {
      const nome = S.pacote.cliente
      await c.pedido(`${OA(S.pacote.g)} ${nome} ainda tem sessão no pacote?`, async t => {
        const [r] = await t.volta(['cliente', { cliente: nome }])
        return texteDoPacote(nome, r!.paraOModelo)
      })
    },
  },
]

/** A resposta sobre o pacote, do que a ferramenta `cliente` devolveu. */
function texteDoPacote(nome: string, d: any): string {
  const pacotes = d.pacotesEPrePagos ?? []
  if (!Array.isArray(pacotes) || !pacotes.length) throw new Error(`A ficha não trouxe pacote: ${JSON.stringify(d).slice(0, 800)}`)
  const linhas = pacotes.map((p: any) => `- ${p.procedimento}: ${plural(p.sessoesRestantes, 'sessão restante', 'sessões restantes')} (${p.origem}${p.venceEm ? `, válido até ${p.venceEm.split('-').reverse().join('/')}` : ''})`).join('\n')
  const proxima = (d.proximosAtendimentos ?? []).find((a: any) => pacotes.some((p: any) => p.procedimento === a.procedimento))
  return `Tem, sim. ${nome}:\n\n${linhas}` + (proxima ? `\n\nA próxima sessão já está marcada: ${proxima.quando}, com ${proxima.profissional}.` : '')
}

async function fazerAsConversas() {
  for (const r of ROTEIROS) {
    if (estado.conversas[r.chave]) { console.log(`· ${r.chave} (já feita)`); continue }
    const c = new Conversa(r.chave, r.pessoa, r.pagina, r.inicio)
    await c.abrir()
    await r.fazer(c)
    if (!ENSAIO) { estado.conversas[r.chave] = c.id!; salvar() }
    console.log(`✔ ${r.chave}`)
  }
}

async function usoDeNovembro() {
  const ja = await um(db.from('copilot_uso_mensal').select('tokens').eq('tenant_id', T).eq('mes', '2026-11-01').maybeSingle(), 'o uso de novembro')
  if (ja) throw new Error('A rede já tem uso em novembro: nada foi gravado.')
  const nov = estado.pedidos.filter(p => p.mes === '2026-11')
  const tokens = nov.reduce((s, p) => s + p.tokens, 0)
  const custo = Math.round(nov.reduce((s, p) => s + p.custo, 0) * 1e6) / 1e6
  await um(db.from('copilot_uso_mensal').insert({ tenant_id: T, mes: '2026-11-01', tokens, pedidos: nov.length, custo_usd: custo }).select('tenant_id'), 'gravar o uso de novembro')
  console.log(`Novembro: ${nov.length} pedidos, ${tokens} tokens, US$ ${custo}.`)
}

async function main() {
  await carregar()
  if (SONDA) { await sonda(); return }
  const cota = cotaDoCopilot(R.rede?.recursos ?? null)
  console.log(`Cota do Copilot no plano: ${cota === null ? 'sem limite' : `${cota} tokens/mês`}.`)
  await selecionar()
  if (ENSAIO) { await fazerAsConversas(); return }
  if (!estado.inicio) { estado.inicio = new RealDate().toISOString(); salvar() }
  for (const [nome, fazer] of [['conversas', fazerAsConversas], ['uso', usoDeNovembro]] as const) {
    if (SO_FASE && SO_FASE !== nome) continue
    if (estado.fases[nome]) { console.log(`· ${nome} já foi feita (${estado.fases[nome]})`); continue }
    await fazer()
    feita(nome)
  }
  const dez = estado.pedidos.filter(p => p.mes === '2026-12')
  console.log(`Dezembro: ${dez.length} pedidos, ${dez.reduce((s, p) => s + p.tokens, 0)} tokens.`)
}

main().then(() => {
  const descartados = (globalThis as any).__depoisDescartados ?? 0
  console.log(`\nO que o app faria depois da resposta (after) e não rodou: ${descartados}. Pedidos para fora recusados: ${bloqueados.length ? [...new Set(bloqueados)].join(', ') : 'nenhum'}.`)
  process.exit(0)
}).catch(e => { console.error(e); process.exit(1) })

#!/usr/bin/env tsx
// @ts-nocheck -- script avulso da rede de demonstração (roda pelo tsx); fica fora do typecheck do app.
/**
 * O QUE FALTAVA NA REDE DE DEMONSTRAÇÃO (2026-12-01).
 *
 * O Heitor, 01/12: "Cria umas conversas ficticias também, documentos e planos
 * de tratamento". Completa a "Clínica Aurora" que `rede-de-demonstracao.mjs`
 * montou, em fases que se recusam a rodar duas vezes:
 *
 *  - modelos:   três termos de consentimento (toxina, preenchimento, peeling
 *               químico) pelo `documento_modelo_salvar`, ligados aos procedimentos;
 *  - termos:    os termos dos atendimentos (os passados assinados na data do
 *               atendimento, os futuros pendentes);
 *  - contratos: os contratos dos pacotes já vendidos, montados com o pagamento da
 *               venda; a maior parte assinada, o resto pendente;
 *  - planos:    planos de tratamento em todos os estados, pelas funções do banco
 *               (aceitar, documentos, checkout, concluir, cancelar);
 *  - conversas: conversas de WhatsApp SEM número de WhatsApp (nenhuma linha em
 *               `whatsapp_numbers`, nenhuma credencial): aparecem no inbox e não
 *               saem para lugar nenhum. Responder por elas é recusado pelo app
 *               ("Canal whatsapp não está conectado").
 *  - comandas:  (2026-12-14, para o tour) três atendimentos de HOJE em Aurora
 *               Jardins que ficam por receber: a comanda nasce pelo gatilho do
 *               início, dois concluídos esperando o pagamento e um em atendimento;
 *  - notificacoes: (2026-12-14, para o tour) cinco campanhas de notificação, nas
 *               regras do app; nenhuma é disparada (ver a fase);
 *  - campanhas-whatsapp: (2026-12-23, para o tour) o WhatsApp em três das
 *    campanhas, uma já enviada, pelo número falso da fase templates. Só `--local`.
 *  - templates: (2026-12-15, para o tour) um número oficial FALSO e seis modelos
 *               de mensagem. Só com `--local`: sem credencial, e com a Graph
 *               apontada para uma porta fechada desta máquina (ver a fase);
 *  - fatos:     os fatos (`domain_events`) que as funções gravaram ficam datados
 *               e marcados como despachados.
 *
 * Nada sai: nenhuma mensagem, e-mail, push ou chamada ao Asaas, à Meta ou à
 * uazapi. O que o app faria DEPOIS de gravar (o aviso à cliente do plano
 * proposto, o push, o evento de termo assinado) não é chamado.
 *
 * A assinatura (`document_signatures`) é imutável por gatilho: ela fica com a
 * hora real em que o script assinou. O resto do documento (emitido, montado,
 * assinado, a trilha) é levado para o dia do atendimento, como o primeiro script
 * faz com o financeiro. A auditoria não é tocada.
 *
 * Uso (de apps/web):
 *   node_modules/.bin/tsx scripts/rede-de-demonstracao-extras.mts --rede <uuid> --estado <arquivo.json fora do repo> [--fase <nome>]
 * Sem `--fase`, roda as que faltam, na ordem.
 * Com `--local` (e por `scripts/com-banco-local.mjs`), no banco de testes da máquina.
 */
import { registerHooks } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
process.loadEnvFile(path.resolve(aqui, '..', '.env.local'))

// As libs do app importam `server-only` e `next/cache`: fora do Next, um vazio.
const STUB: Record<string, string> = {
  'server-only': 'module.exports = {}',
  'next/cache': 'module.exports = { unstable_cache: (fn) => fn, revalidateTag() {}, revalidatePath() {}, updateTag() {} }',
}
const dirStubs = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-stubs-'))
const urlsStub: Record<string, string> = {}
for (const [k, src] of Object.entries(STUB)) {
  const f = path.join(dirStubs, k.replace(/[^a-z]/gi, '_') + '.cjs')
  fs.writeFileSync(f, src)
  urlsStub[k] = pathToFileURL(f).href
}
registerHooks({ resolve(spec, ctx, next) { return spec in urlsStub ? { url: urlsStub[spec], shortCircuit: true, format: 'commonjs' } : next(spec, ctx) } })

// ─── Argumentos e o banco ───────────────────────────────────────────────────
const args = process.argv.slice(2)
const arg = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] ?? null : null }
const REDE = arg('--rede')
const ARQ_ESTADO = arg('--estado') ? path.resolve(arg('--estado')!) : null
const SO_FASE = arg('--fase')
if (!REDE || !ARQ_ESTADO) {
  console.error('Uso: tsx scripts/rede-de-demonstracao-extras.mts --rede <uuid> --estado <arquivo.json> [--fase modelos|termos|contratos|planos|conversas|comandas|notificacoes|templates|campanhas-whatsapp|respostas-da-campanha|fatos]')
  process.exit(1)
}
const RAIZ = path.resolve(aqui, '..', '..', '..')
if (ARQ_ESTADO.toLowerCase().startsWith(RAIZ.toLowerCase())) {
  console.error('O arquivo de estado fica FORA do repositório.')
  process.exit(1)
}
const PROJETO = 'tagetlgivjbwhfscofjs'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
// `--local`: o banco de testes da máquina (scripts/com-banco-local.mjs), e só ele.
// Sem a opção, só a produção, como sempre.
const LOCAL = args.includes('--local')
if (LOCAL) {
  if (!url || !chave || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
    console.error('--local: o Supabase do ambiente não é local (127.0.0.1 ou localhost). Nada foi gravado.')
    process.exit(1)
  }
} else if (!url || !chave || !new RegExp(`^https://${PROJETO}\\.supabase\\.co/?$`).test(url)) {
  console.error(`O .env.local não aponta para o projeto ${PROJETO}. Nada foi gravado.`)
  process.exit(1)
}
const { createClient } = await import('@supabase/supabase-js')
const db = createClient(url, chave, { auth: { persistSession: false } })

const { garantirRenderizado } = await import('../lib/documentos/renderizar')
const { gerarPdfAssinado } = await import('../lib/documentos/pdf')
const { prepararDocumentosDoPlano } = await import('../lib/documentos/plano')
const { precosDoPlano, precosComDesconto } = await import('../lib/checkout/desconto-do-plano')
const { dividirEmParcelas, rotuloDaParcela } = await import('../lib/checkout/parcelas')
const { linhasDoAtendimento } = await import('../lib/comissoes/leitura')
const { marcacaoParaEditor } = await import('../lib/documentos/editor/da-marcacao')
const { normalizarListasDoEditor } = await import('../lib/documentos/editor/converter')
const { validarDocumentoDoEditor } = await import('../lib/documentos/variaveis')
const { textoDoAceite } = await import('../lib/documentos/aceite')

// ─── Utilitários (os mesmos do primeiro script) ─────────────────────────────
type Q = PromiseLike<{ data: any; error: any }>
function falhou(oQue: string, error: any): never {
  throw new Error(`${oQue}: ${error?.message ?? JSON.stringify(error)}${error?.details ? ` (${error.details})` : ''}`)
}
const travou = (e: any) => e && (e.code === '40P01' || /deadlock detected|could not serialize/i.test(e.message ?? ''))
const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
async function um(consulta: Q, oQue: string, refazer?: () => Q): Promise<any> {
  for (let t = 0; ; t++) {
    const { data, error } = await (t === 0 ? consulta : (refazer ?? (() => consulta))())
    if (!error) return data
    if (travou(error) && t < 6) { await espera(150 * (t + 1) + Math.random() * 200); continue }
    falhou(oQue, error)
  }
}
const rpc = (nome: string, p: Record<string, unknown>) => um(db.rpc(nome, p), nome, () => db.rpc(nome, p))

function mulberry32(a: number) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
let rnd = mulberry32(20261202)
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]
const chance = (p: number) => rnd() < p
const r2 = (v: number) => Math.round(v * 100) / 100

// ─── Datas (Brasília, -03:00) ───────────────────────────────────────────────
const RealDate = Date
const AGORA = new RealDate()
const ymdSP = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const HOJE = ymdSP(AGORA)
function somaDias(ymd: string, n: number) { const [y, m, d] = ymd.split('-').map(Number); return new RealDate(RealDate.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
function diaDaSemana(ymd: string) { const [y, m, d] = ymd.split('-').map(Number); return new RealDate(RealDate.UTC(y, m - 1, d)).getUTCDay() }
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const iso = (ymd: string, min: number) => new RealDate(`${ymd}T${hhmm(min)}:00-03:00`).toISOString()
const maisMin = (s: string, n: number) => new RealDate(new RealDate(s).getTime() + n * 60_000).toISOString()
const maisDias = (s: string, n: number) => new RealDate(new RealDate(s).getTime() + n * 86_400_000).toISOString()
const mesRef = (s: string) => ymdSP(new RealDate(s)).slice(0, 7)
const FIM_AGENDA = '2026-12-15'
const FERIADOS = ['2026-11-02', '2026-11-20', '2026-12-25']
const AGORA_ISO = AGORA.toISOString()
const antesDeAgora = (s: string) => s < maisMin(AGORA_ISO, -5)

/**
 * O relógio do app parado num dia do passado, enquanto `fn` roda: o texto do
 * documento ("{{data.hoje}}") e o PDF saem com o dia do atendimento. O banco
 * continua com o `now()` dele (datado depois, como no primeiro script).
 */
async function comRelogio<T>(quando: string, fn: () => Promise<T>): Promise<T> {
  const alvo = new RealDate(quando).getTime()
  const base = RealDate.now()
  class Parado extends RealDate {
    constructor(...a: any[]) { if (a.length === 0) super(alvo + (RealDate.now() - base)); else super(...(a as [any])) }
    static now() { return alvo + (RealDate.now() - base) }
  }
  ;(globalThis as any).Date = Parado
  try { return await fn() } finally { (globalThis as any).Date = RealDate }
}

// ─── O estado ───────────────────────────────────────────────────────────────
type Estado = { rede: string; fases: Record<string, string>; inicio: string | null; [k: string]: any }
let estado: Estado = fs.existsSync(ARQ_ESTADO) ? JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8')) : { rede: REDE, fases: {}, inicio: null }
if (estado.rede !== REDE) { console.error('O estado é de outra rede.'); process.exit(1) }
const salvar = () => fs.writeFileSync(ARQ_ESTADO, JSON.stringify(estado, null, 1))
function feita(nome: string) { estado.fases[nome] = new RealDate().toISOString(); salvar(); console.log(`✔ ${nome}`) }

// ─── O que a rede tem (lido do banco) ───────────────────────────────────────
const T = REDE
const PROC_DEF: Record<string, { nome: string; dur: number; preco: number; insumos: Record<string, number> }> = {
  avaliacao: { nome: 'Avaliação estética', dur: 30, preco: 0, insumos: {} },
  toxina: { nome: 'Toxina botulínica (3 regiões)', dur: 45, preco: 1290, insumos: { toxina: 50 } },
  toxinaFull: { nome: 'Toxina botulínica (full face)', dur: 60, preco: 1790, insumos: { toxina: 80 } },
  labial: { nome: 'Preenchimento labial', dur: 60, preco: 1590, insumos: { ah: 1 } },
  olheiras: { nome: 'Preenchimento de olheiras', dur: 60, preco: 1690, insumos: { ah: 1 } },
  rino: { nome: 'Rinomodelação', dur: 60, preco: 1890, insumos: { ah: 1 } },
  bioestimulador: { nome: 'Bioestimulador de colágeno', dur: 60, preco: 2290, insumos: { bio: 1 } },
  skinbooster: { nome: 'Skinbooster', dur: 45, preco: 1150, insumos: { skin: 1 } },
  fios: { nome: 'Fios de PDO (sustentação)', dur: 90, preco: 2590, insumos: { fios: 8 } },
  limpeza: { nome: 'Limpeza de pele profunda', dur: 90, preco: 230, insumos: { mascara: 20, esfoliante: 10 } },
  hidratacao: { nome: 'Hidratação facial', dur: 50, preco: 190, insumos: { mascara: 25 } },
  peelingDiamante: { nome: 'Peeling de diamante', dur: 40, preco: 180, insumos: {} },
  peelingQuim: { nome: 'Peeling químico', dur: 45, preco: 390, insumos: { acido: 3 } },
  microagulhamento: { nome: 'Microagulhamento com drug delivery', dur: 60, preco: 690, insumos: { ponteira: 1 } },
  laserFrac: { nome: 'Laser fracionado (rejuvenescimento)', dur: 45, preco: 980, insumos: { gel: 20 } },
  depAxila: { nome: 'Depilação a laser (axilas)', dur: 20, preco: 150, insumos: { gel: 15 } },
  depPernas: { nome: 'Depilação a laser (pernas inteiras)', dur: 50, preco: 420, insumos: { gel: 60 } },
  drenagem: { nome: 'Drenagem linfática', dur: 60, preco: 180, insumos: { oleo: 30 } },
  massagem: { nome: 'Massagem modeladora', dur: 60, preco: 210, insumos: { creme: 40 } },
  radioCorp: { nome: 'Radiofrequência corporal', dur: 50, preco: 290, insumos: { gel: 50 } },
  radioFacial: { nome: 'Radiofrequência facial', dur: 40, preco: 260, insumos: { gel: 20 } },
  crio: { nome: 'Criolipólise', dur: 60, preco: 890, insumos: { manta: 1 } },
  capilar: { nome: 'Intradermoterapia capilar', dur: 40, preco: 450, insumos: { ampola: 1 } },
}
const PRODUTO_NOME: Record<string, string> = {
  toxina: 'Toxina botulínica 100 U', ah: 'Ácido hialurônico 1 ml', skin: 'Skinbooster 1 ml', bio: 'Bioestimulador de colágeno',
  fios: 'Fios de PDO (caixa com 10)', mascara: 'Máscara calmante 500 g', esfoliante: 'Esfoliante enzimático 200 ml', acido: 'Solução para peeling 30 ml',
  ponteira: 'Ponteira de microagulhamento', oleo: 'Óleo de massagem 1 L', creme: 'Creme redutor 1 kg', gel: 'Gel condutor 1 L', manta: 'Manta anticongelante', ampola: 'Ampola capilar',
}
const EQUIPE_NOME: Record<string, string> = {
  helena: 'Helena Duarte', renata: 'Renata Moraes', paula: 'Paula Vasconcelos', bruna: 'Bruna Lopes', larissa: 'Larissa Teixeira', marcos: 'Marcos Albuquerque',
  ana: 'Dra. Ana Lima', bianca: 'Dra. Bianca Rocha', camila: 'Camila Souza', juliana: 'Juliana Prado', fernanda: 'Fernanda Alves',
}
// Os turnos de quem atende (os mesmos do primeiro script): dia da semana → [unidade, de, até].
const TURNOS: Record<string, Record<number, [string, number, number]>> = {
  ana: { 2: ['J', 840, 1140], 3: ['M', 840, 1140], 4: ['J', 840, 1140], 6: ['J', 540, 780] },
  bianca: { 1: ['J', 600, 1020], 3: ['J', 600, 1020], 5: ['J', 600, 1020] },
  camila: { 1: ['J', 540, 900], 2: ['J', 540, 900], 3: ['J', 720, 1140], 4: ['J', 540, 900], 5: ['J', 720, 1140], 6: ['J', 540, 840] },
  juliana: { 2: ['M', 540, 900], 3: ['M', 540, 780], 4: ['M', 720, 1080], 5: ['M', 540, 900], 6: ['M', 540, 840] },
  fernanda: { 1: ['M', 600, 960], 2: ['M', 780, 1140], 4: ['M', 600, 960], 5: ['M', 780, 1140] },
}
const AUSENTE: Record<string, string[]> = { bianca: ['2026-12-11'] }
const SALA: Record<string, Record<string, string>> = {
  ana: { J: 'Sala Injetáveis', M: 'Sala 1' }, bianca: { J: 'Sala Injetáveis' }, camila: { J: 'Sala Facial' }, juliana: { M: 'Sala 2' }, fernanda: { M: 'Sala 3' },
}
const SALA_DA_CATEGORIA_CAMILA: Record<string, string> = { drenagem: 'Sala Corporal', massagem: 'Sala Corporal', radioCorp: 'Sala Corporal', depAxila: 'Sala Laser', depPernas: 'Sala Laser' }
const recepcao = (u: string) => (u === 'J' ? 'bruna' : 'larissa')

const ctx: any = {}
async function carregar() {
  const rede = await um(db.from('tenants').select('id, name').eq('id', T).maybeSingle(), 'a rede')
  if (!rede || rede.name !== 'Clínica Aurora') throw new Error('A rede do --rede não é a Clínica Aurora de demonstração. Nada foi gravado.')
  const unidades = await um(db.from('branches').select('id, slug').eq('tenant_id', T), 'unidades')
  ctx.U = {
    J: unidades.find((u: any) => u.slug === 'aurora-jardins')?.id,
    M: unidades.find((u: any) => u.slug === 'aurora-moema')?.id,
  }
  if (!ctx.U.J || !ctx.U.M) throw new Error('Unidades da demonstração não encontradas.')
  ctx.unidadeDe = (id: string) => (id === ctx.U.J ? 'J' : 'M')
  const users = await um(db.from('users').select('id, name').eq('tenant_id', T), 'equipe')
  ctx.eq = {} as Record<string, { id: string; nome: string }>
  for (const [k, nome] of Object.entries(EQUIPE_NOME)) {
    const u = users.find((x: any) => x.name === nome)
    if (!u) throw new Error(`Membro ${nome} não encontrado.`)
    ctx.eq[k] = { id: u.id, nome }
  }
  const salas = await um(db.from('rooms').select('id, name, branch_id').in('branch_id', [ctx.U.J, ctx.U.M]), 'salas')
  ctx.sala = (u: string, nome: string) => salas.find((s: any) => s.branch_id === ctx.U[u] && s.name === nome)?.id ?? null
  const procs = await um(db.from('procedures').select('id, name, consent_template_id').eq('tenant_id', T), 'procedimentos')
  ctx.proc = {} as Record<string, string>
  ctx.procKey = {} as Record<string, string>
  for (const [k, p] of Object.entries(PROC_DEF)) {
    const linha = procs.find((x: any) => x.name === p.nome)
    if (!linha) throw new Error(`Procedimento ${p.nome} não encontrado.`)
    ctx.proc[k] = linha.id
    ctx.procKey[linha.id] = k
  }
  ctx.procsRaw = procs
  const produtos = await um(db.from('products').select('id, name, units_per_package, consumption_unit').eq('tenant_id', T), 'produtos')
  ctx.produto = {} as Record<string, { id: string; upp: number | null }>
  for (const [k, nome] of Object.entries(PRODUTO_NOME)) {
    const p = produtos.find((x: any) => x.name === nome)
    if (p) ctx.produto[k] = { id: p.id, upp: p.units_per_package && p.consumption_unit ? Number(p.units_per_package) : null }
  }
  const maq = await um(db.from('maquininhas').select('id').eq('tenant_id', T).is('arquivada_em', null).order('ordem').limit(1), 'maquininha')
  ctx.maquininha = maq?.[0]?.id ?? null
}

// ─── Documentos: assinatura, datas, PDF ─────────────────────────────────────
function crc32(buf: Buffer) {
  let crc = 0xffffffff
  for (const b of buf) { let c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c }
  return (crc ^ 0xffffffff) >>> 0
}
function blocoPng(tipo: string, dados: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length)
  const td = Buffer.concat([Buffer.from(tipo, 'ascii'), dados])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
/** Um rabisco de assinatura (PNG transparente), diferente para cada semente. */
function assinaturaPng(semente: number): string {
  const r = mulberry32(semente)
  const W = 360, H = 120
  const px = new Uint8Array(W * H * 4)
  const ponto = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = Math.round(x + dx), yy = Math.round(y + dy)
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue
      const i = (yy * W + xx) * 4
      px[i] = 28; px[i + 1] = 30; px[i + 2] = 64; px[i + 3] = 255
    }
  }
  const voltas = 3 + Math.floor(r() * 4), amp = 18 + r() * 22, fase = r() * Math.PI, inclina = (r() - 0.5) * 30
  for (let t = 0; t <= 1; t += 0.0008) {
    const x = 24 + t * 300 + 14 * Math.sin(t * voltas * 2 * Math.PI * 1.7 + fase)
    const y = 62 + inclina * (t - 0.5) - amp * Math.sin(t * voltas * 2 * Math.PI + fase) * (0.6 + 0.4 * Math.cos(t * 5))
    ponto(x, y)
  }
  for (let t = 0; t <= 1; t += 0.002) ponto(40 + t * 270, 96 + 3 * Math.sin(t * 9))
  const linhas = Buffer.alloc((W * 4 + 1) * H)
  for (let y = 0; y < H; y++) { linhas[y * (W * 4 + 1)] = 0; Buffer.from(px.buffer, y * W * 4, W * 4).copy(linhas, y * (W * 4 + 1) + 1) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), blocoPng('IHDR', ihdr), blocoPng('IDAT', zlib.deflateSync(linhas)), blocoPng('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const UA_TABLET = 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

const cacheCliente = new Map<string, { nome: string; documento: string | null }>()
async function assinante(clientId: string) {
  if (cacheCliente.has(clientId)) return cacheCliente.get(clientId)!
  const c = await um(db.from('clients').select('name, document').eq('id', clientId).single(), 'cliente do documento')
  const v = { nome: c.name as string, documento: ((c.document as string | null) ?? '').replace(/\D/g, '') || null }
  cacheCliente.set(clientId, v)
  return v
}

let sementeDaAssinatura = 1000
/** Assina pela MESMA função da tela (`documento_assinar`): na clínica (tablet) ou em papel. */
async function assinar(docId: string, canal: 'CLINICA' | 'PAPEL', conduzidoPor: string) {
  const d = await um(db.from('issued_documents').select('id, client_id, content_sha256, status, title').eq('id', docId).single(), 'documento')
  if (d.status !== 'PENDENTE') return false
  const quem = await assinante(d.client_id)
  const png = canal === 'CLINICA' ? assinaturaPng(sementeDaAssinatura++) : null
  await rpc('documento_assinar', {
    p_doc: d.id, p_tenant: T, p_canal: canal, p_identidade: 'PRESENCIAL', p_hash_exibido: d.content_sha256,
    p_png: png, p_png_sha256: png ? sha256(png) : null, p_nome: quem.nome, p_documento: quem.documento,
    p_ip: null, p_ua: canal === 'CLINICA' ? UA_TABLET : null, p_conduzido_por: conduzidoPor, p_link: null,
    p_scan_path: null, p_scan_sha256: null,
    p_aceite: canal === 'CLINICA' ? textoDoAceite(quem.nome, [d.title]) : 'Assinado no documento impresso',
  })
  return true
}

/** Leva o documento e a trilha dele para o dia em que aconteceram (a assinatura em si é imutável). */
async function datarDocumento(docId: string, t: { emitido: string; montado: string; assinado?: string | null }) {
  await um(db.from('issued_documents').update({ created_at: t.emitido, ...(await temColuna('rendered_at') ? { rendered_at: t.montado } : {}), ...(t.assinado ? { signed_at: t.assinado } : {}) }).eq('id', docId), 'datar o documento')
  const evs = await um(db.from('issued_document_events').select('id, kind').eq('issued_document_id', docId), 'trilha')
  for (const e of evs) {
    const quando = e.kind === 'EMITIDO' ? t.emitido : e.kind === 'ASSINADO' && t.assinado ? t.assinado : (t.assinado && /ASSIN|PDF/.test(e.kind) ? t.assinado : t.montado)
    await um(db.from('issued_document_events').update({ created_at: quando }).eq('id', e.id), 'datar a trilha')
  }
  const fatos = await um(db.from('domain_events').select('id, nome').eq('tenant_id', T).eq('entidade_id', docId), 'fatos do documento')
  for (const f of fatos) {
    const quando = f.nome === 'termo.emitido' ? t.emitido : (t.assinado ?? t.montado)
    await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('id', f.id), 'datar o fato do documento')
  }
}
const colunas = new Map<string, boolean>()
async function temColuna(c: string) {
  if (!colunas.has(c)) { const { error } = await db.from('issued_documents').select(c).limit(1); colunas.set(c, !error) }
  return colunas.get(c)!
}
async function pdf(docId: string, quando: string) {
  try { await comRelogio(maisMin(quando, 1), () => gerarPdfAssinado(T, docId)) } catch (e: any) { console.error(`  PDF de ${docId}: ${e.message}`); return }
  await um(db.from('issued_document_events').update({ created_at: maisMin(quando, 1) }).eq('issued_document_id', docId).eq('kind', 'PDF_GERADO'), 'datar o PDF')
}

// ─── Fase 1: os termos de consentimento ─────────────────────────────────────
const MODELOS = [
  {
    chave: 'toxina', nome: 'Termo de consentimento: toxina botulínica', procs: ['toxina', 'toxinaFull'],
    marcacao: `# Termo de consentimento: toxina botulínica

**Cliente:** {{cliente.nome}}
**CPF:** {{cliente.cpf}}
**Procedimento:** {{procedimento.nome}}
**Profissional:** {{profissional.nome}}
**Unidade:** {{unidade.nome}} ({{rede.nome}})
**Data:** {{data.hoje}}

Declaro ter recebido explicação sobre a aplicação de toxina botulínica: o objetivo, o resultado esperado e os limites do procedimento.

## Efeitos possíveis
- Dor leve, vermelhidão ou pequenos hematomas no local das aplicações.
- Dor de cabeça passageira nas primeiras 48 horas.
- Assimetria ou queda temporária da pálpebra, raras e reversíveis.

## Cuidados depois da aplicação
- Não deitar nem abaixar a cabeça por 4 horas.
- Não massagear a região e evitar exercício intenso por 24 horas.
- O efeito começa entre 3 e 7 dias; o retorno para avaliação é em 15 dias.

Declaro não estar em gestação nem amamentando, ter informado medicamentos de uso contínuo e alergias, e ter tido minhas dúvidas respondidas.

Autorizo fotografias para acompanhamento clínico, guardadas em sigilo no meu prontuário.

[[assinatura]]`,
  },
  {
    chave: 'preenchimento', nome: 'Termo de consentimento: preenchimento com ácido hialurônico', procs: ['labial', 'olheiras', 'rino'],
    marcacao: `# Termo de consentimento: preenchimento com ácido hialurônico

**Cliente:** {{cliente.nome}}
**CPF:** {{cliente.cpf}}
**Procedimento:** {{procedimento.nome}}
**Profissional:** {{profissional.nome}}
**Unidade:** {{unidade.nome}} ({{rede.nome}})
**Data:** {{data.hoje}}

Declaro ter recebido explicação sobre o preenchimento com ácido hialurônico: a técnica, o produto usado, o resultado esperado e a duração média de 12 a 18 meses.

## Efeitos possíveis
- Inchaço, sensibilidade e pequenos hematomas nos primeiros dias.
- Nódulos ou irregularidades, que podem ser corrigidos com massagem ou hialuronidase.
- Complicações vasculares, raras, que pedem contato imediato com a clínica.

## Cuidados depois do procedimento
- Compressa fria nas primeiras 24 horas.
- Evitar calor intenso, sauna e exercício físico por 48 horas.
- Não massagear a região, salvo orientação da profissional.

Declaro ter informado alergias, medicamentos e procedimentos anteriores na região, e ter tido minhas dúvidas respondidas.

[[assinatura]]`,
  },
  {
    chave: 'peeling', nome: 'Termo de consentimento: peeling químico', procs: ['peelingQuim'],
    marcacao: `# Termo de consentimento: peeling químico

**Cliente:** {{cliente.nome}}
**CPF:** {{cliente.cpf}}
**Procedimento:** {{procedimento.nome}}
**Profissional:** {{profissional.nome}}
**Unidade:** {{unidade.nome}} ({{rede.nome}})
**Data:** {{data.hoje}}

Declaro ter recebido explicação sobre o peeling químico: o ácido usado, o objetivo do tratamento e o número de sessões indicado.

## Efeitos esperados
- Ardência durante a aplicação.
- Vermelhidão e descamação entre o 2º e o 7º dia.
- Manchas, se a pele for exposta ao sol sem proteção.

## Cuidados depois do procedimento
- Protetor solar FPS 50 a cada 3 horas, mesmo em casa.
- Não arrancar as peles e não usar ácidos ou esfoliantes por 7 dias.
- Hidratante indicado pela profissional, duas vezes ao dia.

Declaro ter informado uso de isotretinoína, ácidos ou medicamentos fotossensibilizantes, e ter tido minhas dúvidas respondidas.

[[assinatura]]`,
  },
]
const MODELOS_EM = '2026-08-28T10:20:00-03:00'

async function faseModelos() {
  // Retoma a rodada que parou no meio: o modelo que ESTE script criou (no estado) não se cria de novo.
  estado.modelos = estado.modelos ?? {}
  const ja = await um(db.from('document_templates').select('id, name').eq('tenant_id', T).in('name', MODELOS.map(m => m.nome)), 'modelos')
  const meus = new Set(Object.values(estado.modelos))
  if (ja.some((x: any) => !meus.has(x.id))) throw new Error('Os termos já existem nesta rede: a fase "modelos" não roda de novo.')
  const ocupados = ctx.procsRaw.filter((p: any) => p.consent_template_id && !meus.has(p.consent_template_id) && MODELOS.some(m => m.procs.some(k => ctx.proc[k] === p.id)))
  if (ocupados.length) throw new Error('Algum procedimento já tem termo ligado: nada foi gravado.')
  for (const m of MODELOS) {
    if (estado.modelos[m.chave]) continue
    const bruto = marcacaoParaEditor(m.marcacao)
    const documento = normalizarListasDoEditor({ corpo: bruto.corpo })
    const v = validarDocumentoDoEditor(documento, 'TERMO', T) as any
    if (v.erro) throw new Error(`Modelo ${m.nome}: ${v.erro}`)
    const r = await rpc('documento_modelo_salvar', {
      p_tenant: T, p_modelo: null, p_nome: m.nome, p_tipo: 'TERMO', p_origem: 'EDITOR', p_momento: null, p_exigencia: 'AVISA',
      p_texto: null, p_documento: documento, p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null,
      p_arquivo_tamanho: null, p_arquivo_paginas: null, p_variaveis: v.variaveis, p_usa_pagamento: v.usaPagamento, p_ator: ctx.eq.helena.id,
    })
    estado.modelos[m.chave] = r.id
    salvar()
    for (const k of m.procs) await um(db.from('procedures').update({ consent_template_id: r.id }).eq('id', ctx.proc[k]).eq('tenant_id', T), 'ligar o termo ao procedimento')
    await um(db.from('document_templates').update({ created_at: MODELOS_EM, updated_at: MODELOS_EM }).eq('id', r.id), 'datar o modelo')
    // A versão do modelo é imutável (gatilho): fica com a data real.
    await um(db.from('domain_events').update({ ocorrido_em: MODELOS_EM, created_at: MODELOS_EM, despachado_em: MODELOS_EM }).eq('tenant_id', T).eq('entidade_id', r.id), 'datar os fatos do modelo')
  }
  feita('modelos')
}

// ─── Fase 2: os termos dos atendimentos ─────────────────────────────────────
const PROCS_COM_TERMO = ['toxina', 'toxinaFull', 'labial', 'olheiras', 'rino', 'peelingQuim']

async function faseTermos() {
  if (!estado.fases.modelos) throw new Error('Rode a fase "modelos" antes.')
  rnd = mulberry32(3131)
  const ids = PROCS_COM_TERMO.map(k => ctx.proc[k])
  if (!estado.termosEscolhidos) {
    const ja = await um(db.from('issued_documents').select('id').eq('tenant_id', T).eq('kind', 'TERMO').limit(1), 'termos')
    if (ja.length) throw new Error('A rede já tem termos emitidos: a fase "termos" não roda de novo.')
    const passados = await um(db.from('appointments').select('id')
      .in('branch_id', [ctx.U.J, ctx.U.M]).in('procedure_id', ids).eq('status', 'COMPLETED')
      .gte('scheduled_at', '2026-09-01T00:00:00-03:00').lt('scheduled_at', AGORA_ISO).is('treatment_plan_id', null).order('scheduled_at'), 'atendimentos com termo')
    const futuros = await um(db.from('appointments').select('id')
      .in('branch_id', [ctx.U.J, ctx.U.M]).in('procedure_id', ids).in('status', ['SCHEDULED', 'CONFIRMED'])
      .gt('scheduled_at', AGORA_ISO).is('treatment_plan_id', null).order('scheduled_at'), 'agendamentos com termo')
    const QUANTOS = 28
    const passo = passados.length / QUANTOS
    const escolhidos = passados.length <= QUANTOS ? passados : Array.from({ length: QUANTOS }, (_, i) => passados[Math.floor(i * passo + rnd() * passo * 0.8)])
    estado.termosEscolhidos = { passados: [...new Set(escolhidos.map((a: any) => a.id))], futuros: futuros.slice(0, 14).map((a: any) => a.id), feitos: [] }
    salvar()
  }
  const esc = estado.termosEscolhidos
  for (const [n, apId] of [...esc.passados, ...esc.futuros].entries()) {
    if (esc.feitos.includes(apId)) continue
    const passado = n < esc.passados.length
    rnd = mulberry32(7000 + n)
    const a = await um(db.from('appointments').select('id, branch_id, scheduled_at, created_at').eq('id', apId).single(), 'agendamento')
    await rpc('documentos_emitir_do_atendimento', { p_agendamento: a.id })
    const docs = await um(db.from('issued_documents').select('id, status').eq('appointment_id', a.id).eq('kind', 'TERMO'), 'termo emitido')
    const u = ctx.unidadeDe(a.branch_id)
    for (const d of docs) {
      if (passado) {
        const montado = maisMin(a.scheduled_at, -int(12, 25))
        const assinadoEm = maisMin(montado, int(2, 6))
        if (d.status === 'A_GERAR' || d.status === 'INCOMPLETO') await comRelogio(montado, () => garantirRenderizado(T, d.id))
        await assinar(d.id, chance(0.8) ? 'CLINICA' : 'PAPEL', ctx.eq[recepcao(u)].id)
        await datarDocumento(d.id, { emitido: a.created_at, montado, assinado: assinadoEm })
        await pdf(d.id, assinadoEm)
      } else {
        await garantirRenderizado(T, d.id)
        await datarDocumento(d.id, { emitido: a.created_at, montado: a.created_at })
      }
    }
    esc.feitos.push(apId)
    salvar()
  }
  const st = await um(db.from('issued_documents').select('status').eq('tenant_id', T).eq('kind', 'TERMO'), 'termos')
  const porStatus: Record<string, number> = {}
  for (const d of st) porStatus[d.status] = (porStatus[d.status] ?? 0) + 1
  console.log('  termos:', porStatus)
  feita('termos')
}

// ─── Fase 3: os contratos dos pacotes vendidos ──────────────────────────────
async function faseContratos() {
  const docs = await um(db.from('issued_documents').select('id, status, branch_id, client_package_id, client_packages(purchased_at)')
    .eq('tenant_id', T).eq('kind', 'CONTRATO_PACOTE'), 'contratos de pacote')
  estado.contratosFeitos = estado.contratosFeitos ?? []
  if (docs.some((d: any) => d.status !== 'A_GERAR' && !estado.contratosFeitos.includes(d.id))) throw new Error('Algum contrato de pacote já foi montado: a fase "contratos" não roda de novo.')
  rnd = mulberry32(4141)
  const txs = await um(db.from('financial_transactions').select('client_package_id, amount, payment_method, is_paid, cartao_vezes, cartao_bandeira, maquininha_id, parcela_numero, parcela_total, due_date')
    .in('client_package_id', docs.map((d: any) => d.client_package_id)).eq('type', 'INCOME'), 'pagamentos dos pacotes')
  const ordem = [...docs].sort((a: any, b: any) => a.client_packages.purchased_at.localeCompare(b.client_packages.purchased_at))
  let assinados = 0, pendentes = 0
  for (const [i, d] of ordem.entries()) {
    rnd = mulberry32(9000 + i)
    if (estado.contratosFeitos.includes(d.id)) continue
    const t = txs.filter((x: any) => x.client_package_id === d.client_package_id)
    const parcelas = t.filter((x: any) => x.parcela_numero).sort((a: any, b: any) => a.parcela_numero - b.parcela_numero)
    const entrada = t.find((x: any) => !x.parcela_numero)
    let pagamento: any
    if (parcelas.length) {
      pagamento = { forma: 'PARCELADO', metodo: entrada?.payment_method ?? 'PIX', entrada: Number(entrada?.amount ?? 0), parcelas: parcelas.length, primeiroVencimento: parcelas[0].due_date }
    } else if (entrada?.payment_method === 'CREDIT_CARD' || entrada?.payment_method === 'DEBIT_CARD') {
      pagamento = { forma: 'AVISTA', metodo: entrada.payment_method, ...(entrada.cartao_vezes > 1 ? { vezes: entrada.cartao_vezes } : {}), ...(entrada.cartao_bandeira ? { bandeira: entrada.cartao_bandeira } : {}), ...(entrada.maquininha_id ? { maquininha: entrada.maquininha_id } : {}) }
    } else {
      pagamento = { forma: 'AVISTA', metodo: entrada?.payment_method ?? 'PIX' }
    }
    const vendido = d.client_packages.purchased_at
    const montado = maisMin(vendido, 3)
    // Os mais recentes ficam pendentes (a cliente leva para ler); os outros, assinados na venda.
    const assina = i < ordem.length - 15 || chance(0.25)
    await comRelogio(montado, () => garantirRenderizado(T, d.id, { forcar: true, pagamento: { valor: pagamento, desconto: 0 } }))
    if (assina) {
      const assinadoEm = maisMin(montado, int(3, 9))
      const u = ctx.unidadeDe(d.branch_id)
      if (await assinar(d.id, chance(0.85) ? 'CLINICA' : 'PAPEL', ctx.eq[recepcao(u)].id)) assinados++
      await datarDocumento(d.id, { emitido: vendido, montado, assinado: assinadoEm })
      await pdf(d.id, assinadoEm)
    } else {
      await datarDocumento(d.id, { emitido: vendido, montado })
      pendentes++
    }
    estado.contratosFeitos.push(d.id)
    salvar()
  }
  estado.contratos = { assinados, pendentes }
  console.log(`  contratos assinados: ${assinados}; pendentes: ${pendentes}`)
  feita('contratos')
}

// ─── Fase 4: os planos de tratamento ────────────────────────────────────────
type Pg = { tipo: 'PIX' } | { tipo: 'CARTAO'; vezes: number; bandeira: string } | { tipo: 'DEBITO'; bandeira: string } | { tipo: 'CREDIARIO'; entrada: number; parcelas: number }
type Plano = {
  chave: string; unidade: 'J' | 'M'; prof: string; nome: string; notas: string
  sessoes: { procs: string[]; dia?: string }[]
  estado: 'RASCUNHO' | 'PROPOSTO' | 'PROPOSTO_CANCELADO' | 'ACEITO' | 'ACEITO_CANCELADO'
  criado: string; aceito?: string; pagamento?: Pg; descontoPct?: number; cancelado?: string; motivo?: string
}
const PLANOS: Plano[] = [
  // Concluídos (todas as sessões feitas em novembro).
  { chave: 'c1', unidade: 'J', prof: 'bianca', nome: 'Rejuvenescimento com microagulhamento', notas: 'Poros dilatados e cicatrizes leves de acne na região malar. Três sessões com intervalo de 15 a 20 dias.',
    sessoes: [{ procs: ['microagulhamento'], dia: '2026-11-04' }, { procs: ['microagulhamento'], dia: '2026-11-16' }, { procs: ['microagulhamento'], dia: '2026-11-27' }],
    estado: 'ACEITO', criado: '2026-11-02T15:10', aceito: '2026-11-04T10:05', pagamento: { tipo: 'PIX' } },
  { chave: 'c2', unidade: 'M', prof: 'fernanda', nome: 'Protocolo corporal: radiofrequência e drenagem', notas: 'Flacidez leve e retenção de líquido em abdômen e flancos. Radiofrequência seguida de drenagem, uma vez por semana.',
    sessoes: [{ procs: ['radioCorp', 'drenagem'], dia: '2026-11-05' }, { procs: ['radioCorp', 'drenagem'], dia: '2026-11-12' }, { procs: ['radioCorp', 'drenagem'], dia: '2026-11-19' }, { procs: ['radioCorp', 'drenagem'], dia: '2026-11-26' }],
    estado: 'ACEITO', criado: '2026-11-03T14:20', aceito: '2026-11-05T10:00', pagamento: { tipo: 'CARTAO', vezes: 4, bandeira: 'MASTERCARD' } },
  { chave: 'c3', unidade: 'J', prof: 'ana', nome: 'Harmonização: toxina e lábios', notas: 'Linhas de expressão na testa e glabela; lábios finos com assimetria leve. Toxina primeiro, preenchimento depois de 15 dias.',
    sessoes: [{ procs: ['toxina'], dia: '2026-11-03' }, { procs: ['labial'], dia: '2026-11-17' }],
    estado: 'ACEITO', criado: '2026-10-29T16:00', aceito: '2026-11-03T14:10', pagamento: { tipo: 'CREDIARIO', entrada: 0.3, parcelas: 3 } },
  { chave: 'c4', unidade: 'M', prof: 'juliana', nome: 'Manchas: peeling químico', notas: 'Melasma leve e manchas pós-inflamatórias. Três sessões de peeling com intervalo de 15 dias e fotoproteção rigorosa.',
    sessoes: [{ procs: ['peelingQuim'], dia: '2026-11-06' }, { procs: ['peelingQuim'], dia: '2026-11-20' }, { procs: ['peelingQuim'], dia: '2026-11-27' }],
    estado: 'ACEITO', criado: '2026-11-04T09:40', aceito: '2026-11-06T09:15', pagamento: { tipo: 'PIX' }, descontoPct: 10 },
  // Em andamento: sessões feitas, sessões na agenda e sessões ainda sem data.
  { chave: 'a1', unidade: 'J', prof: 'ana', nome: 'Bioestimulador de colágeno', notas: 'Perda de firmeza no terço inferior. Três sessões com intervalo de 30 a 45 dias.',
    sessoes: [{ procs: ['bioestimulador'], dia: '2026-11-10' }, { procs: ['bioestimulador'], dia: '2026-12-08' }, { procs: ['bioestimulador'] }],
    estado: 'ACEITO', criado: '2026-11-05T15:30', aceito: '2026-11-10T14:00', pagamento: { tipo: 'CARTAO', vezes: 10, bandeira: 'VISA' } },
  { chave: 'a2', unidade: 'J', prof: 'bianca', nome: 'Laser fracionado: textura e poros', notas: 'Textura irregular e poros dilatados. Quatro sessões a cada 15 dias; suspender ácidos 5 dias antes.',
    sessoes: [{ procs: ['laserFrac'], dia: '2026-11-09' }, { procs: ['laserFrac'], dia: '2026-11-23' }, { procs: ['laserFrac'], dia: '2026-12-07' }, { procs: ['laserFrac'], dia: '2026-12-14' }],
    estado: 'ACEITO', criado: '2026-11-06T11:00', aceito: '2026-11-09T10:10', pagamento: { tipo: 'CREDIARIO', entrada: 0.3, parcelas: 3 } },
  { chave: 'a3', unidade: 'J', prof: 'camila', nome: 'Pele saudável: limpeza e hidratação', notas: 'Pele mista com comedões na zona T e desidratação nas maçãs. Alternar limpeza profunda e hidratação.',
    sessoes: [{ procs: ['limpeza'], dia: '2026-11-13' }, { procs: ['hidratacao'], dia: '2026-11-27' }, { procs: ['limpeza'], dia: '2026-12-11' }, { procs: ['hidratacao'] }],
    estado: 'ACEITO', criado: '2026-11-11T13:00', aceito: '2026-11-13T12:10', pagamento: { tipo: 'PIX' } },
  { chave: 'a4', unidade: 'J', prof: 'camila', nome: 'Depilação a laser: pernas inteiras', notas: 'Fototipo III, pelos grossos. Seis sessões com intervalo de 30 dias.',
    sessoes: [{ procs: ['depPernas'], dia: '2026-11-03' }, { procs: ['depPernas'], dia: '2026-12-03' }, { procs: ['depPernas'] }, { procs: ['depPernas'] }, { procs: ['depPernas'] }, { procs: ['depPernas'] }],
    estado: 'ACEITO', criado: '2026-10-30T10:30', aceito: '2026-11-03T09:20', pagamento: { tipo: 'CARTAO', vezes: 6, bandeira: 'ELO' } },
  { chave: 'a5', unidade: 'M', prof: 'fernanda', nome: 'Criolipólise de abdômen com drenagem', notas: 'Gordura localizada em abdômen inferior. Criolipólise e drenagem nas semanas seguintes para potencializar o resultado.',
    sessoes: [{ procs: ['crio'], dia: '2026-11-09' }, { procs: ['drenagem'], dia: '2026-11-16' }, { procs: ['drenagem'], dia: '2026-11-23' }, { procs: ['crio'], dia: '2026-12-07' }],
    estado: 'ACEITO', criado: '2026-11-06T16:40', aceito: '2026-11-09T10:15', pagamento: { tipo: 'PIX' }, descontoPct: 5 },
  { chave: 'a6', unidade: 'M', prof: 'juliana', nome: 'Depilação a laser: axilas', notas: 'Seis sessões com intervalo de 30 dias. Evitar sol na região 48 horas antes.',
    sessoes: [{ procs: ['depAxila'], dia: '2026-11-07' }, { procs: ['depAxila'], dia: '2026-12-05' }, { procs: ['depAxila'] }, { procs: ['depAxila'] }, { procs: ['depAxila'] }, { procs: ['depAxila'] }],
    estado: 'ACEITO', criado: '2026-11-07T09:05', aceito: '2026-11-07T09:30', pagamento: { tipo: 'DEBITO', bandeira: 'VISA' } },
  { chave: 'a7', unidade: 'M', prof: 'ana', nome: 'Toxina e skinbooster', notas: 'Rugas dinâmicas no terço superior e pele desidratada. Toxina e duas sessões de skinbooster com 30 dias de intervalo.',
    sessoes: [{ procs: ['toxina'], dia: '2026-11-11' }, { procs: ['skinbooster'], dia: '2026-12-09' }, { procs: ['skinbooster'] }],
    estado: 'ACEITO', criado: '2026-11-04T15:00', aceito: '2026-11-11T14:20', pagamento: { tipo: 'CREDIARIO', entrada: 0.4, parcelas: 2 } },
  { chave: 'a8', unidade: 'J', prof: 'bianca', nome: 'Tratamento capilar', notas: 'Queda difusa há 6 meses, sem falhas definidas. Intradermoterapia semanal por seis semanas e reavaliação.',
    sessoes: [{ procs: ['capilar'], dia: '2026-11-13' }, { procs: ['capilar'], dia: '2026-11-18' }, { procs: ['capilar'], dia: '2026-11-25' }, { procs: ['capilar'], dia: '2026-12-02' }, { procs: ['capilar'], dia: '2026-12-09' }, { procs: ['capilar'] }],
    estado: 'ACEITO', criado: '2026-11-11T11:30', aceito: '2026-11-13T10:20', pagamento: { tipo: 'CARTAO', vezes: 6, bandeira: 'VISA' } },
  { chave: 'a9', unidade: 'M', prof: 'fernanda', nome: 'Radiofrequência facial', notas: 'Flacidez leve em contorno mandibular. Cinco sessões semanais.',
    sessoes: [{ procs: ['radioFacial'], dia: '2026-11-24' }, { procs: ['radioFacial'], dia: '2026-12-04' }, { procs: ['radioFacial'], dia: '2026-12-11' }, { procs: ['radioFacial'] }, { procs: ['radioFacial'] }],
    estado: 'ACEITO', criado: '2026-11-23T10:00', aceito: '2026-11-24T13:10', pagamento: { tipo: 'PIX' } },
  // Cancelado depois de aceito, com a devolução do que não foi usado.
  { chave: 'x1', unidade: 'J', prof: 'camila', nome: 'Massagem modeladora', notas: 'Oito sessões de massagem modeladora, duas por semana.',
    sessoes: [{ procs: ['massagem'], dia: '2026-11-05' }, { procs: ['massagem'], dia: '2026-11-12' }, { procs: ['massagem'], dia: '2026-12-03' }, { procs: ['massagem'] }, { procs: ['massagem'] }, { procs: ['massagem'] }],
    estado: 'ACEITO_CANCELADO', criado: '2026-11-04T17:00', aceito: '2026-11-05T09:10', pagamento: { tipo: 'PIX' }, cancelado: '2026-11-26T11:30', motivo: 'Cliente vai se mudar de cidade' },
  // Propostos, rascunho e um proposto cancelado.
  { chave: 'p1', unidade: 'J', prof: 'ana', nome: 'Harmonização: nariz e toxina full face', notas: 'Dorso nasal com giba discreta e linhas no terço superior e pescoço. Rinomodelação e toxina full face no mesmo dia.',
    sessoes: [{ procs: ['rino', 'toxinaFull'] }], estado: 'PROPOSTO', criado: '2026-11-27T15:40' },
  { chave: 'p2', unidade: 'M', prof: 'juliana', nome: 'Cuidado facial mensal', notas: 'Pele oleosa com acne leve. Limpeza profunda alternada com peeling de diamante, uma vez por mês.',
    sessoes: [{ procs: ['limpeza'] }, { procs: ['peelingDiamante'] }, { procs: ['limpeza'] }, { procs: ['peelingDiamante'] }, { procs: ['limpeza'] }, { procs: ['peelingDiamante'] }], estado: 'PROPOSTO', criado: '2026-11-30T10:20' },
  { chave: 'r1', unidade: 'J', prof: 'bianca', nome: 'Skinbooster', notas: 'Desidratação e linhas finas. Três sessões com 30 dias de intervalo.',
    sessoes: [{ procs: ['skinbooster'] }, { procs: ['skinbooster'] }, { procs: ['skinbooster'] }], estado: 'RASCUNHO', criado: '2026-11-30T16:05' },
  { chave: 'k1', unidade: 'M', prof: 'fernanda', nome: 'Criolipólise de flancos', notas: 'Gordura localizada nos flancos. Três aplicações.',
    sessoes: [{ procs: ['crio'] }, { procs: ['crio'] }, { procs: ['crio'] }], estado: 'PROPOSTO_CANCELADO', criado: '2026-11-12T14:00', cancelado: '2026-11-19T10:30', motivo: 'Cliente preferiu deixar para depois das festas' },
]
const brt = (s: string) => new RealDate(`${s}:00-03:00`).toISOString()

/** Um horário livre do profissional na unidade, no dia pedido ou nos seguintes. */
async function horarioLivre(profK: string, unidade: string, desejado: string, dur: number, salaNome: string | null, passado: boolean, depois?: string, jaEscolhidos: { scheduled_at: string; duration_min: number }[] = []) {
  for (let k = 0; k < 10; k++) {
    const dia = somaDias(desejado, k)
    if (FERIADOS.includes(dia) || AUSENTE[profK]?.includes(dia)) continue
    if (passado ? dia >= HOJE : dia <= HOJE || dia > FIM_AGENDA) continue
    const turno = TURNOS[profK][diaDaSemana(dia)]
    if (!turno || turno[0] !== unidade) continue
    const doDia = await um(db.from('appointments').select('scheduled_at, duration_min, professional_id, room_id, status')
      .eq('branch_id', ctx.U[unidade]).gte('scheduled_at', iso(dia, 0)).lt('scheduled_at', iso(somaDias(dia, 1), 0)).not('status', 'in', '(CANCELLED,NO_SHOW)'), 'agenda do dia')
    const salaId = salaNome ? ctx.sala(unidade, salaNome) : null
    const choca = (ini: number, fim: number, a: any) => { const ai = new RealDate(a.scheduled_at).getTime(); const af = ai + a.duration_min * 60_000; return ini < af && ai < fim }
    const inicios: number[] = []
    for (let m = turno[1]; m + dur <= turno[2]; m += 15) inicios.push(m)
    const desloca = int(0, Math.max(0, inicios.length - 1))
    for (let j = 0; j < inicios.length; j++) {
      const m = inicios[(j + desloca) % inicios.length]
      const ini = new RealDate(iso(dia, m)).getTime(), fim = ini + dur * 60_000
      if (depois && ini < new RealDate(depois).getTime()) continue
      if (passado && fim > AGORA.getTime() - 3_600_000) continue
      // As sessões já escolhidas para este plano ainda não estão no banco (o checkout grava todas juntas).
      if (jaEscolhidos.some(a => choca(ini, fim, a))) continue
      if (doDia.some((a: any) => a.professional_id === ctx.eq[profK].id && choca(ini, fim, a))) continue
      const salaLivre = salaId && !doDia.some((a: any) => a.room_id === salaId && choca(ini, fim, a))
      return { quando: iso(dia, m), sala: salaLivre ? salaId : null }
    }
  }
  return null
}

async function clientesParaPlanos(n: number) {
  const fichas = await um(db.from('medical_records').select('client_id, general_anamnesis, clients!inner(id, name, document, branch_id, tenant_id, birth_date)')
    .eq('clients.tenant_id', T).not('general_anamnesis', 'is', null), 'clientes com ficha de saúde')
  const usados = new Set<string>((await um(db.from('treatment_plans').select('client_id').in('branch_id', [ctx.U.J, ctx.U.M]), 'planos')).map((p: any) => p.client_id))
  const lista = fichas.map((f: any) => f.clients).filter((c: any) => c.document && !usados.has(c.id))
    .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR'))
  const porUnidade: Record<string, any[]> = { J: lista.filter((c: any) => c.branch_id === ctx.U.J), M: lista.filter((c: any) => c.branch_id === ctx.U.M) }
  void n
  return porUnidade
}

async function insumosDaBaixa(unidadeId: string, procK: string) {
  const insumos: any[] = []
  for (const [k, q] of Object.entries(PROC_DEF[procK].insumos)) {
    const produto = ctx.produto[k]
    if (!produto) continue
    const bps = await um(db.from('branch_product_stock').select('current_stock, min_stock, current_rendimento').eq('product_id', produto.id).eq('branch_id', unidadeId).maybeSingle(), 'saldo')
    const atual = Number(bps?.current_stock ?? 0)
    const rendAtual = bps?.current_rendimento != null ? Number(bps.current_rendimento) : null
    const upp = produto.upp
    let embalagens: number, rendimento: number | null, saldoApos: number
    if (upp) {
      rendimento = (rendAtual ?? atual * upp) - q
      embalagens = rendimento >= 0 ? Math.ceil(rendimento / upp) : Math.floor(rendimento / upp)
      saldoApos = rendimento
    } else { embalagens = atual - q; rendimento = null; saldoApos = embalagens }
    insumos.push({ produto: produto.id, quantidade: -q, saldo_apos: saldoApos, embalagens, rendimento, minimo: Number(bps?.min_stock ?? 0), antes_embalagens: atual, antes_rendimento: rendAtual })
  }
  return insumos
}

function pagamentoDoPlano(pg: Pg, total: number, aceito: string): { pagamento: any; lancamentos: any[] } {
  const descricao = 'Plano de tratamento'
  const maq = ctx.maquininha
  if (pg.tipo === 'PIX') return { pagamento: { forma: 'AVISTA', metodo: 'PIX' }, lancamentos: [{ description: descricao, amount: total, payment_method: 'PIX', is_paid: true, cartao_bandeira: null, maquininha_id: null }] }
  if (pg.tipo === 'DEBITO') return {
    pagamento: { forma: 'AVISTA', metodo: 'DEBIT_CARD', bandeira: pg.bandeira, maquininha: maq },
    lancamentos: [{ description: descricao, amount: total, payment_method: 'DEBIT_CARD', is_paid: true, cartao_bandeira: pg.bandeira, maquininha_id: maq }],
  }
  if (pg.tipo === 'CARTAO') return {
    pagamento: { forma: 'AVISTA', metodo: 'CREDIT_CARD', vezes: pg.vezes, bandeira: pg.bandeira, maquininha: maq },
    lancamentos: [{ description: descricao, amount: total, payment_method: 'CREDIT_CARD', is_paid: true, ...(pg.vezes > 1 ? { cartao_vezes: pg.vezes } : {}), cartao_bandeira: pg.bandeira, maquininha_id: maq }],
  }
  const entrada = r2(Math.round(total * pg.entrada))
  const saldo = r2(total - entrada)
  const primeiro = `${somaDias(aceito.slice(0, 10), 30)}T15:00:00.000Z`
  const lancamentos: any[] = [{ description: `${descricao} — entrada`, notes: 'Entrada do plano de tratamento', amount: entrada, payment_method: 'PIX', is_paid: true, cartao_bandeira: null, maquininha_id: null }]
  const grupo = randomUUID()
  for (const p of dividirEmParcelas(saldo, pg.parcelas, primeiro)) {
    lancamentos.push({ description: `${descricao} — ${rotuloDaParcela(p)}`, notes: `Saldo do plano em ${pg.parcelas}x`, amount: p.amount, is_paid: false, due_date: p.due_date, parcela_numero: p.numero, parcela_total: p.total, parcela_grupo: grupo })
  }
  return { pagamento: { forma: 'PARCELADO', metodo: 'PIX', entrada, parcelas: pg.parcelas, primeiroVencimento: primeiro }, lancamentos }
}

async function datarFatos(ids: string[], quando: string) {
  if (!ids.length) return
  await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('tenant_id', T).in('entidade_id', ids), 'datar os fatos')
}
async function datarLancamentos(ids: string[], quando: string) {
  if (!ids.length) return
  await um(db.from('financial_transactions').update({ created_at: quando, updated_at: quando }).in('id', ids), 'datar os lançamentos')
  await um(db.from('financial_transactions').update({ paid_at: quando }).in('id', ids).eq('is_paid', true), 'datar o pagamento')
  const rec = await um(db.from('recebiveis_do_cartao').select('id, parcela_numero').in('transaction_id', ids), 'recebíveis')
  for (const r of rec) await um(db.from('recebiveis_do_cartao').update({ created_at: quando, vencimento: maisDias(quando, 30 * r.parcela_numero) }).eq('id', r.id), 'datar o recebível')
  await um(db.from('loyalty_transactions').update({ created_at: quando, expires_at: maisDias(quando, 365) }).in('transaction_id', ids), 'datar os pontos')
  await um(db.from('commissions').update({ released_at: quando, period_ref: mesRef(quando) }).in('transaction_id', ids), 'datar a comissão liberada')
  await datarFatos(ids, quando)
  await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('tenant_id', T).in('dados->>pagamentoId', ids), 'datar os pontos ganhos')
}

/** Assina os documentos abertos de um plano (o contrato e os termos), na data dada. */
async function assinarDocumentosDoPlano(planoId: string, montado: string, assinadoEm: string, unidade: string, emitido: string) {
  const docs = await um(db.from('issued_documents').select('id, status, kind').eq('treatment_plan_id', planoId).is('appointment_id', null), 'documentos do plano')
  for (const d of docs) {
    if (d.status === 'A_GERAR' || d.status === 'INCOMPLETO') await comRelogio(montado, () => garantirRenderizado(T, d.id, { forcar: true }))
    if (await assinar(d.id, 'CLINICA', ctx.eq[recepcao(unidade)].id)) {
      await datarDocumento(d.id, { emitido, montado, assinado: assinadoEm })
      await pdf(d.id, assinadoEm)
    } else await datarDocumento(d.id, { emitido, montado })
  }
}

async function faseUmPlano(p: Plano, cliente: any) {
  const U = ctx.U[p.unidade]
  const prof = ctx.eq[p.prof]
  const rec = ctx.eq[recepcao(p.unidade)]
  const criado = brt(p.criado)
  const linha = await um(db.from('treatment_plans').insert({
    client_id: cliente.id, branch_id: U, professional_id: prof.id, name: p.nome, status: 'DRAFT', professional_notes: p.notas,
  }).select('id').single(), 'criar o plano')
  const id = linha.id as string
  estado.planos[p.chave] = { id }
  salvar()
  await rpc('plano_gravar_sessoes', {
    p_tenant: T, p_plano: id, p_cabecalho: {},
    p_sessoes: p.sessoes.map(s => ({ procedimentos: s.procs.map((k, j) => ({ procedure_id: ctx.proc[k], price: PROC_DEF[k].preco, sort_order: j, products: [] })) })),
  })
  // Salvar o plano emite os termos dos procedimentos (DC4), como o app.
  await rpc('documentos_emitir_do_plano', { p_plano: id, p_com_contrato: false })
  const propostoEm = maisMin(criado, int(20, 90))

  if (p.estado === 'RASCUNHO') {
    await um(db.from('treatment_plans').update({ created_at: criado, updated_at: criado }).eq('id', id), 'datar o plano')
    await datarDocsDoPlanoAbertos(id, criado)
    await datarFatos([id], criado)
    return
  }
  await um(db.from('treatment_plans').update({ status: 'PROPOSED', updated_at: new RealDate().toISOString() }).eq('id', id), 'propor o plano')
  if (p.estado === 'PROPOSTO') {
    await um(db.from('treatment_plans').update({ created_at: criado, updated_at: propostoEm }).eq('id', id), 'datar o plano')
    await datarDocsDoPlanoAbertos(id, criado)
    await datarFatos([id], propostoEm)
    return
  }
  if (p.estado === 'PROPOSTO_CANCELADO') {
    await rpc('plano_cancelar_proposto', { p_tenant: T, p_plano: id, p_ator: prof.id, p_ator_nome: prof.nome, p_motivo: p.motivo })
    const quando = brt(p.cancelado!)
    await um(db.from('treatment_plans').update({ created_at: criado, updated_at: quando, cancelado_em: quando }).eq('id', id), 'datar o plano cancelado')
    await datarDocsDoPlanoAbertos(id, criado, quando)
    await datarFatos([id], quando)
    return
  }

  // Aceito: aceitar → documentos com o pagamento → assinar → receber e agendar.
  const aceito = brt(p.aceito!)
  await rpc('plano_aceitar', { p_tenant: T, p_plano: id })
  const precos = await precosDoPlano(id)
  const desconto = p.descontoPct ? r2(Math.round(precos.subtotal * p.descontoPct) / 100) : 0
  const total = r2(precos.subtotal - desconto)
  const { pagamento, lancamentos } = pagamentoDoPlano(p.pagamento!, total, aceito)
  if (desconto) lancamentos[0].desconto_motivo = `Desconto de ${p.descontoPct}% no plano fechado`
  const montado = maisMin(aceito, 4)
  const assinadoEm = maisMin(aceito, int(8, 14))
  await comRelogio(montado, () => prepararDocumentosDoPlano(T, id, pagamento, rec.id, desconto))
  await assinarDocumentosDoPlano(id, montado, assinadoEm, p.unidade, criado)

  // Os horários das sessões com data.
  const sessoes = await um(db.from('treatment_plan_sessions').select('id, sort_order').eq('plan_id', id).order('sort_order'), 'sessões')
  const agendamentos: any[] = []
  const marcadas: { sessao: string; quando: string; passado: boolean; procs: string[]; dur: number }[] = []
  for (const [i, s] of p.sessoes.entries()) {
    if (!s.dia) continue
    const dur = s.procs.reduce((n, k) => n + PROC_DEF[k].dur, 0)
    const salaNome = p.prof === 'camila' ? (SALA_DA_CATEGORIA_CAMILA[s.procs[0]] ?? SALA.camila.J) : SALA[p.prof][p.unidade]
    const passado = s.dia < HOJE
    const h = await horarioLivre(p.prof, p.unidade, s.dia, dur, salaNome, passado, maisMin(aceito, 20), agendamentos)
    if (!h) { console.log(`  ${p.chave}: sem horário livre perto de ${s.dia}; a sessão ${i + 1} fica sem data.`); continue }
    if (passado && h.quando < aceito) continue
    agendamentos.push({ sessao: sessoes[i].id, branch_id: U, procedure_id: ctx.proc[s.procs[0]], professional_id: prof.id, scheduled_at: h.quando, duration_min: dur, room_id: h.sala })
    marcadas.push({ sessao: sessoes[i].id, quando: h.quando, passado, procs: s.procs, dur })
  }
  const antes = new Set<string>((await um(db.from('financial_transactions').select('id').eq('treatment_plan_id', id), 'lançamentos')).map((x: any) => x.id))
  await rpc('plano_checkout', {
    p_tenant: T, p_plano: id, p_ator: rec.id, p_desconto: desconto, p_precos: precosComDesconto(precos, desconto),
    p_lancamentos: lancamentos, p_agendamentos: agendamentos, p_com_comissao: true, p_vendedor: rec.id,
  })
  const txs = (await um(db.from('financial_transactions').select('id').eq('treatment_plan_id', id), 'lançamentos')).map((x: any) => x.id).filter((x: string) => !antes.has(x))
  await um(db.from('treatment_plans').update({ created_at: criado, updated_at: aceito, aceito_em: aceito }).eq('id', id), 'datar o plano')
  await um(db.from('comandas').update({ aberta_em: aceito }).eq('treatment_plan_id', id), 'datar a comanda')
  const pagoEm = maisMin(aceito, 15)
  await datarLancamentos(txs, pagoEm)
  await um(db.from('commission_lines').update({ created_at: pagoEm }).eq('treatment_plan_id', id).is('appointment_id', null), 'datar a comissão de venda').catch(() => null)
  await datarFatos([id], aceito)
  estado.planos[p.chave].lancamentos = txs.length

  // Os agendamentos que o checkout criou: quem marcou, quando, a trilha.
  const appts = await um(db.from('treatment_plan_sessions').select('id, appointment_id').eq('plan_id', id).not('appointment_id', 'is', null), 'sessões agendadas')
  for (const m of marcadas) {
    const ap = appts.find((x: any) => x.id === m.sessao)?.appointment_id
    if (!ap) continue
    const marcadoEm = maisMin(aceito, int(16, 19))
    // O checkout grava o agendamento sem autor (como o app): só a data muda.
    await um(db.from('appointments').update({ created_at: marcadoEm, updated_at: marcadoEm }).eq('id', ap), 'datar o agendamento')
    await um(db.from('appointment_history').update({ created_at: marcadoEm }).eq('appointment_id', ap), 'datar o histórico')
    await datarFatos([ap], marcadoEm)
    // Os termos que o agendamento puxou (os do atendimento).
    const docs = await um(db.from('issued_documents').select('id, status').eq('appointment_id', ap), 'termos da sessão')
    for (const d of docs) {
      if (m.passado) {
        const montadoS = maisMin(m.quando, -15)
        await comRelogio(montadoS, () => garantirRenderizado(T, d.id))
        const em = maisMin(montadoS, 4)
        if (await assinar(d.id, 'CLINICA', rec.id)) { await datarDocumento(d.id, { emitido: marcadoEm, montado: montadoS, assinado: em }); await pdf(d.id, em) }
        else await datarDocumento(d.id, { emitido: marcadoEm, montado: montadoS })
      } else {
        await garantirRenderizado(T, d.id)
        await datarDocumento(d.id, { emitido: marcadoEm, montado: marcadoEm })
      }
    }
    if (m.passado) await concluirSessao(ap, m, p, cliente)
    else if ((new RealDate(m.quando).getTime() - AGORA.getTime()) < 3 * 86_400_000 && chance(0.6)) {
      await um(db.from('appointments').update({ status: 'CONFIRMED', confirmed_at: maisMin(AGORA_ISO, -int(60, 600)) }).eq('id', ap), 'confirmar')
    }
  }

  if (p.estado === 'ACEITO_CANCELADO') await cancelarComDevolucao(p, id)
}

async function datarDocsDoPlanoAbertos(id: string, emitido: string, ate?: string) {
  const docs = await um(db.from('issued_documents').select('id').eq('treatment_plan_id', id), 'documentos do plano')
  for (const d of docs) await datarDocumento(d.id, { emitido, montado: emitido, ...(ate ? { assinado: null } : {}) })
  if (ate) await um(db.from('issued_documents').update({ closed_at: ate }).eq('treatment_plan_id', id).not('closed_at', 'is', null), 'datar o fechamento').catch(() => null)
}

async function concluirSessao(ap: string, m: { quando: string; procs: string[]; dur: number }, p: Plano, cliente: any) {
  const prof = ctx.eq[p.prof]
  const U = ctx.U[p.unidade]
  const chegou = maisMin(m.quando, -int(3, 12))
  await um(db.from('appointments').update({ status: 'IN_PROGRESS', arrived_at: chegou, started_at: m.quando, confirmed_at: maisDias(m.quando, -1) }).eq('id', ap), 'iniciar')
  const appt = await um(db.from('appointments').select('id, procedure_id, professional_id, price, treatment_plan_id').eq('id', ap).single(), 'agendamento')
  const comissoes = await linhasDoAtendimento(T, { id: ap, procedure_id: appt.procedure_id, professional_id: appt.professional_id, price: Number(appt.price), treatment_plan_id: appt.treatment_plan_id })
  const insumos: any[] = []
  for (const k of m.procs) insumos.push(...await insumosDaBaixa(U, k))
  const NOTAS: Record<string, string> = {
    microagulhamento: 'Microagulhamento 1,5 mm com drug delivery de vitamina C. Eritema esperado; orientada fotoproteção.',
    radioCorp: 'Radiofrequência em abdômen e flancos, 42 °C. Seguida de drenagem.', toxina: 'Aplicação em testa, glabela e pés de galinha. Retorno em 15 dias.',
    labial: 'Preenchimento labial com 1 ml de ácido hialurônico, técnica com cânula. Edema leve.', peelingQuim: 'Peeling de ácido mandélico 30%. Orientada sobre descamação e fotoproteção.',
    bioestimulador: 'Bioestimulador em terço inferior com cânula. Orientada massagem 5x5x5.', laserFrac: 'Laser fracionado em face total, parâmetros conservadores. Eritema esperado.',
    limpeza: 'Limpeza profunda com extração e máscara calmante.', hidratacao: 'Hidratação com máscara calmante e ativos hidratantes.',
    depPernas: 'Laser em pernas inteiras, fluência ajustada ao fototipo.', crio: 'Criolipólise em abdômen inferior, 60 minutos, aplicador curvo.',
    drenagem: 'Drenagem linfática manual em membros inferiores e abdômen.', depAxila: 'Laser em axilas, sem intercorrências.',
    capilar: 'Intradermoterapia capilar com blend de ativos em couro cabeludo.', radioFacial: 'Radiofrequência facial em contorno mandibular.',
    massagem: 'Massagem modeladora em abdômen e culote.', skinbooster: 'Skinbooster em face total, pápulas esperadas por 24 horas.',
  }
  const t0 = new RealDate().toISOString()
  await rpc('concluir_atendimento', {
    p_agendamento: ap, p_tenant: T, p_ator: prof.id, p_ator_nome: prof.nome,
    p_dados: { notas: NOTAS[m.procs[0]] ?? 'Sessão realizada sem intercorrências.', intercorrencias: null, comissoes, insumos, sem_injetaveis: true },
  })
  const fim = maisMin(m.quando, m.dur + int(-5, 8))
  await um(db.from('appointments').update({ completed_at: fim, updated_at: fim }).eq('id', ap), 'datar o atendimento')
  await um(db.from('appointment_history').update({ created_at: fim }).eq('appointment_id', ap).neq('action', 'CREATED'), 'datar o histórico')
  await um(db.from('medical_record_entries').update({ created_at: fim }).eq('appointment_id', ap), 'datar a evolução')
  await um(db.from('medical_records').update({ updated_at: fim }).eq('client_id', cliente.id), 'datar o prontuário')
  await um(db.from('stock_movements').update({ created_at: fim }).eq('appointment_id', ap), 'datar os insumos')
  await um(db.from('commission_lines').update({ created_at: fim }).eq('appointment_id', ap), 'datar a linha da comissão')
  await um(db.from('commissions').update({ released_at: fim, period_ref: mesRef(fim) }).eq('appointment_id', ap), 'datar a comissão')
  await um(db.from('comandas').update({ aberta_em: m.quando }).eq('appointment_id', ap), 'datar a comanda')
  await datarFatos([ap], fim)
  // Os fatos que a conclusão gravou para outras entidades (a baixa do estoque).
  await um(db.from('domain_events').update({ ocorrido_em: fim, created_at: fim, despachado_em: fim }).eq('tenant_id', T).gte('created_at', t0).is('despachado_em', null), 'datar os fatos da conclusão')
}

async function cancelarComDevolucao(p: Plano, id: string) {
  const rec = ctx.eq[recepcao(p.unidade)]
  const quando = brt(p.cancelado!)
  const antes = new Set<string>((await um(db.from('financial_transactions').select('id').eq('treatment_plan_id', id), 'lançamentos')).map((x: any) => x.id))
  const sim = await rpc('plano_cancelar_devolvendo', {
    p_tenant: T, p_plano: id, p_ator: rec.id, p_ator_nome: rec.nome, p_motivo: p.motivo, p_destino: null, p_agendamentos: null,
    p_esperado: null, p_simular: true, p_estorno: null, p_novo: null,
  })
  const agendadas = (sim.agendamentos ?? []).map((a: any) => a.id)
  await rpc('plano_cancelar_devolvendo', {
    p_tenant: T, p_plano: id, p_ator: rec.id, p_ator_nome: rec.nome, p_motivo: p.motivo, p_destino: Number(sim.devolver) > 0 ? 'ESTORNO' : null,
    p_agendamentos: agendadas.length ? 'CANCELAR' : null, p_esperado: Number(sim.devolver), p_simular: false, p_estorno: null, p_novo: null,
  })
  // Tudo o que o cancelamento gravou (o estorno, a devolução) vai para o dia do cancelamento.
  const doPlano = await um(db.from('financial_transactions').select('id').eq('treatment_plan_id', id), 'lançamentos')
  const novos = doPlano.map((x: any) => x.id).filter((x: string) => !antes.has(x))
  const estornos = await um(db.from('financial_transactions').select('id').in('estorno_de', [...antes]), 'estornos').catch(() => [])
  const todos = [...new Set([...novos, ...estornos.map((x: any) => x.id)])]
  await datarLancamentos(todos, quando)
  await um(db.from('financial_transactions').update({ updated_at: quando }).in('id', [...antes]), 'datar o lançamento estornado')
  await um(db.from('treatment_plans').update({ cancelado_em: quando, updated_at: quando }).eq('id', id), 'datar o cancelamento')
  await um(db.from('comandas').update({ cancelada_em: quando }).eq('treatment_plan_id', id).not('cancelada_em', 'is', null), 'datar a comanda cancelada')
  if (agendadas.length) {
    await um(db.from('appointments').update({ cancelled_at: quando, updated_at: quando }).in('id', agendadas), 'datar os agendamentos cancelados')
    await um(db.from('appointment_history').update({ created_at: quando }).in('appointment_id', agendadas).eq('action', 'CANCELLED'), 'datar o histórico')
    await um(db.from('issued_documents').update({ closed_at: quando }).in('appointment_id', agendadas).not('closed_at', 'is', null), 'datar os termos cancelados').catch(() => null)
  }
  await datarFatos([id, ...agendadas], quando)
  estado.planos[p.chave].devolvido = Number(sim.devolver)
}

async function fasePlanos() {
  if (!estado.fases.modelos) throw new Error('Rode a fase "modelos" antes.')
  estado.planos = estado.planos ?? {}
  const existentes = await um(db.from('treatment_plans').select('id').in('branch_id', [ctx.U.J, ctx.U.M]), 'planos')
  const meus = new Set(Object.values(estado.planos).map((x: any) => x.id))
  if (existentes.some((x: any) => !meus.has(x.id))) throw new Error('A rede já tem planos que este script não criou: nada foi gravado.')
  const parados = Object.entries(estado.planos).filter(([, v]: any) => !v.ok).map(([k]) => k)
  if (parados.length) throw new Error(`Os planos ${parados.join(', ')} pararam no meio numa rodada anterior: confira-os no banco antes de continuar.`)
  const limite = Number(arg('--limite') ?? PLANOS.length)
  for (const [n, p] of PLANOS.slice(0, limite).entries()) {
    if (estado.planos[p.chave]?.ok) continue
    rnd = mulberry32(5252 + n)
    const clientes = await clientesParaPlanos(PLANOS.length)
    const c = clientes[p.unidade].splice(int(0, Math.min(6, clientes[p.unidade].length - 1)), 1)[0]
    if (!c) throw new Error(`Sem cliente com ficha de saúde em ${p.unidade}.`)
    console.log(`  plano ${p.chave} (${p.estado})`)
    await faseUmPlano(p, c)
    estado.planos[p.chave].ok = true
    salvar()
  }
  if (limite >= PLANOS.length) feita('planos')
}

// ─── Fase 5: as conversas ───────────────────────────────────────────────────
// '>' é a cliente; '<' é a clínica. {nome} e {primeiro} são de quem conversa.
type Conversa = {
  tipo: 'CLIENTE' | 'OPORTUNIDADE' | 'NOVA_OPORTUNIDADE' | 'CONTATO'; unidade: 'J' | 'M'; inicio: string
  etapa?: string; etapaNova?: string; origem?: string; interesse?: string; semDono?: boolean
  naoLidas?: number; fechada?: boolean; quem?: string; ajuda?: string; msgs: string[]
}
const CONVERSAS: Conversa[] = [
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-11-04T13:12', msgs: [
    '> Oi, boa tarde! Quanto está a toxina botulínica?',
    '< Oi, {primeiro}! Tudo bem? A toxina de 3 regiões (testa, glabela e pés de galinha) está R$ 1.290, e a full face R$ 1.790.',
    '< Dá para parcelar em até 6x no cartão.',
    '> E tem horário com a Dra. Ana ainda este mês?',
    '< Tem sim! Ela atende aqui nos Jardins às terças e quintas à tarde. Quinta às 15h serve?',
    '> Serve, pode marcar',
    '< Prontinho, agendado para quinta às 15h com a Dra. Ana. Mandamos a confirmação um dia antes.',
    '> Obrigada!!'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-10T08:40', msgs: [
    '> Oi, aqui é a {primeiro}. Não vou conseguir ir amanhã na drenagem, surgiu uma reunião',
    '< Oi, {primeiro}! Sem problema. Quer remarcar para quando?',
    '> Pode ser quinta no fim da tarde?',
    '< Quinta temos 16h ou 17h com a Fernanda. Qual prefere?',
    '> 17h',
    '< Remarcado para quinta às 17h. Até lá!',
    '> Valeu!'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-11-18T09:25', msgs: [
    '> Oi! Fiz o preenchimento labial ontem e está um pouco inchado ainda, é normal?',
    '< Oi, {primeiro}! É normal sim, o inchaço costuma durar de 2 a 3 dias.',
    '< Faça compressa fria por 10 minutos algumas vezes ao dia e evite calor e exercício intenso até amanhã.',
    '> E esse roxinho no canto?',
    '< Pode aparecer um pequeno hematoma, que some em até uma semana. Se aumentar ou doer muito, manda foto aqui que a Dra. Ana avalia.',
    '> Tá bom, obrigada pelo cuidado',
    '< Imagina! Qualquer coisa estamos aqui.'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-30T16:10', msgs: [
    '< Olá, {primeiro}! Passando para confirmar sua limpeza de pele amanhã às 10h com a Juliana, na Aurora Moema. Podemos confirmar?',
    '> Confirmado!',
    '< Obrigada! Se puder, venha sem maquiagem.',
    '> Pode deixar'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-11-21T17:35', quem: 'renata', msgs: [
    '> Boa tarde. Fiquei bem chateada hoje: cheguei no horário e esperei 40 minutos para ser atendida na depilação.',
    '< Boa tarde, {primeiro}. Peço desculpas, de verdade. Tivemos um atraso no atendimento anterior e deveríamos ter avisado você.',
    '> Pois é, eu tinha compromisso depois e saí correndo',
    '< Entendo. Aqui é a Renata, gerente da unidade. Na sua próxima sessão, a hidratação facial é por nossa conta.',
    '< E a partir de agora avisamos por aqui sempre que houver atraso de mais de 10 minutos.',
    '> Agradeço o retorno. Vou marcar a próxima então',
    '< Combinado! Tenho quinta às 11h ou sábado às 10h com a Camila.',
    '> Sábado às 10h',
    '< Agendado. Obrigada pela paciência, {primeiro}.',
    '> Obrigada vocês'] },
  { tipo: 'NOVA_OPORTUNIDADE', unidade: 'J', inicio: '2026-11-24T19:02', etapaNova: 'Agendado', origem: 'Instagram', interesse: 'bioestimulador', quem: 'bruna', msgs: [
    '> Oi, vi o anúncio de vocês no Instagram sobre bioestimulador. Como funciona?',
    '< Oi! Que bom que você chegou até a gente. O bioestimulador estimula a produção de colágeno e melhora a firmeza e a qualidade da pele.',
    '< O resultado aparece aos poucos, a partir de 30 dias, e o protocolo costuma ter de 2 a 3 sessões.',
    '> E o valor?',
    '< Cada sessão é R$ 2.290. Antes, indicamos uma avaliação gratuita com a Dra. Ana para montar o plano certo para você.',
    '> Gratuita? Quero sim',
    '< Ótimo! Me passa seu nome completo?',
    '> {nome}',
    '< Obrigada, {primeiro}! Tenho terça às 16h ou quinta às 14h30.',
    '> Terça 16h',
    '< Agendado! Te esperamos na Alameda Lorena, 1480.'] },
  { tipo: 'NOVA_OPORTUNIDADE', unidade: 'M', inicio: '2026-11-27T20:15', etapaNova: 'Em contato', origem: 'WhatsApp', interesse: 'crio', quem: 'larissa', naoLidas: 1, msgs: [
    '> Boa noite, vocês fazem criolipólise?',
    '< Boa noite! Fazemos sim, na unidade de Moema, com a Fernanda.',
    '> Quanto custa? É para abdômen',
    '< A criolipólise é R$ 890 por área. Para abdômen costumamos indicar 2 áreas (superior e inferior).',
    '> Entendi. Vou ver com meu marido',
    '< Claro! Se quiser, fazemos uma avaliação sem compromisso para ver quantas aplicações seriam. Segunda às 11h ou quinta às 14h?',
    '> Vou confirmar e te aviso amanhã'] },
  { tipo: 'NOVA_OPORTUNIDADE', unidade: 'J', inicio: '2026-12-01T08:02', etapaNova: 'Novo', origem: 'WhatsApp', interesse: 'depPernas', semDono: true, naoLidas: 2, msgs: [
    '> Bom dia! Queria saber o valor da depilação a laser de pernas inteiras',
    '> E se tem pacote'] },
  { tipo: 'CONTATO', unidade: 'J', inicio: '2026-11-14T10:05', fechada: true, msgs: [
    '> Oi, vocês têm estacionamento?',
    '< Oi! Temos convênio com o estacionamento ao lado, na Alameda Lorena. A primeira hora sai por R$ 12.',
    '> Perfeito, obrigada'] },
  { tipo: 'CONTATO', unidade: 'M', inicio: '2026-11-30T19:48', naoLidas: 1, msgs: [
    '> Olá, vocês atendem homem? Queria fazer limpeza de pele'] },
  { tipo: 'OPORTUNIDADE', unidade: 'J', inicio: '2026-11-16T11:30', etapa: 'Em contato', msgs: [
    '> Oi, a Bruna me passou o valor do preenchimento de olheiras, queria tirar uma dúvida',
    '< Oi, {primeiro}! Claro, pode perguntar.',
    '> Dói muito?',
    '< Usamos anestésico tópico e cânula, o que deixa o procedimento bem mais confortável. A maioria das clientes sente só um desconforto leve.',
    '> E quanto tempo dura o resultado?',
    '< Em média de 12 a 18 meses, varia de pessoa para pessoa.',
    '> Ok, vou pensar mais um pouquinho',
    '< Fique à vontade! Se quiser, agendo uma avaliação sem custo com a Dra. Ana.'] },
  { tipo: 'OPORTUNIDADE', unidade: 'M', inicio: '2026-11-19T14:20', etapa: 'Avaliação', msgs: [
    '> Oi, quero marcar a avaliação que conversamos',
    '< Oi, {primeiro}! Tenho quarta às 15h com a Dra. Ana aqui em Moema.',
    '> Pode ser',
    '< Marcado! Quarta, às 15h. Chegue uns 10 minutos antes para preencher a ficha.',
    '> Ok, até lá'] },
  { tipo: 'OPORTUNIDADE', unidade: 'J', inicio: '2026-11-26T12:40', etapa: 'Em negociação', msgs: [
    '> Oi! Recebi o plano que a Dra. Bianca montou. Ficou um pouco acima do que eu esperava',
    '< Oi, {primeiro}! Entendo. Podemos parcelar em até 10x no cartão.',
    '< Ou, à vista no Pix, conseguimos 5% de desconto no plano todo.',
    '> No Pix com desconto quanto fica?',
    '< Te mando o valor certinho com o desconto daqui a pouco, já com as sessões que a Dra. Bianca indicou.',
    '> Ok. Posso passar aí sábado para fechar?',
    '< Pode sim! Sábado abrimos das 9h às 15h.',
    '> Combinado'] },
  { tipo: 'OPORTUNIDADE', unidade: 'M', inicio: '2026-12-01T07:51', etapa: 'Novo', naoLidas: 2, msgs: [
    '> Oi, fiz lipo há 10 dias e meu médico indicou drenagem. Vocês fazem pós-operatório?',
    '> Tenho o pedido médico'] },
  { tipo: 'OPORTUNIDADE', unidade: 'J', inicio: '2026-11-29T10:15', etapa: 'Agendado', msgs: [
    '< Oi, {primeiro}! Sua avaliação com a Dra. Bianca está confirmada para quarta às 11h.',
    '> Confirmadíssimo. Preciso levar algum exame?',
    '< Não precisa. Se usar algum medicamento de uso contínuo, traga o nome anotado.',
    '> Ok!'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-13T18:22', msgs: [
    '> Oi, minha pele está descamando bastante depois do peeling, posso passar hidratante?',
    '< Oi, {primeiro}! Pode e deve. Use o hidratante que indicamos e o protetor solar FPS 50 a cada 3 horas.',
    '< Não arranque as peles, deixe saírem sozinhas. Em 5 a 7 dias melhora.',
    '> Posso usar maquiagem?',
    '< Melhor esperar mais 2 dias.',
    '> Ok, obrigada!'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-11-23T10:02', msgs: [
    '> Oi, consegue me mandar o recibo do pagamento de sábado? É para reembolso',
    '< Oi, {primeiro}! Consigo sim. O recibo também fica no app da Aurora, em Financeiro. Quer que eu te mostre como acessar?',
    '> Ah, não sabia. Vou olhar lá',
    '> Achei, obrigada!',
    '< Que bom! Qualquer coisa estamos aqui.'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-25T15:30', msgs: [
    '> Oi! Vi que tenho pontos no app. Dá para usar na próxima drenagem?',
    '< Oi, {primeiro}! Dá sim. Com seus pontos você resgata um voucher de desconto direto no app, em Fidelidade.',
    '> Que legal. Já resgatei',
    '< Perfeito, é só apresentar na recepção no dia.'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-12-01T08:30', msgs: [
    '< Bom dia, {primeiro}! Confirmando seu horário hoje às 14h com a Dra. Ana.',
    '> Bom dia! Confirmado. Posso chegar 10 minutinhos atrasada?',
    '< Pode sim, sem problema. Avisamos a Dra. Ana.',
    '> Obrigada!'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-16T07:58', msgs: [
    '> Oi, estou gripada, posso remarcar minha sessão de radiofrequência de amanhã?',
    '< Melhoras, {primeiro}! Remarco sim. Que tal na próxima segunda, no mesmo horário?',
    '> Perfeito',
    '< Feito! Segunda, mesmo horário, com a Fernanda.'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-11-08T11:45', msgs: [
    '> Gente, amei o resultado da limpeza de ontem! A pele está outra',
    '< Que alegria ler isso, {primeiro}! Vamos contar para a Camila.',
    '< Se puder, deixa uma avaliação no app, ajuda muito a gente.',
    '> Já deixei 5 estrelas!',
    '< Obrigada!'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-18T12:10', msgs: [
    '> Vocês abrem no feriado de sexta (20)?',
    '< Oi, {primeiro}! No dia 20 a unidade fica fechada. Voltamos no sábado, das 9h às 14h.',
    '> Ok, obrigada'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-10-30T16:20', msgs: [
    '> Oi! Queria fazer toxina e preenchimento labial juntos. Dá desconto?',
    '< Oi, {primeiro}! Para quem faz os dois, a Dra. Ana monta um plano de tratamento com condição especial.',
    '< Posso agendar uma avaliação com ela?',
    '> Pode, terça à tarde',
    '< Agendado para terça às 14h30.',
    '> Obrigada'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-28T09:12', naoLidas: 1, msgs: [
    '> Oi, fiz a criolipólise há 3 semanas. Quando começo a ver o resultado?'] },
  { tipo: 'CONTATO', unidade: 'M', inicio: '2026-11-11T09:30', fechada: true, quem: 'paula', msgs: [
    '> Bom dia! Sou representante da DermaSul Suprimentos e gostaria de apresentar nossa nova linha de ácidos. Com quem falo?',
    '< Bom dia! Pode mandar o catálogo por e-mail, que a Paula, nossa gerente, avalia.',
    '> Combinado, obrigado'] },
  { tipo: 'CLIENTE', unidade: 'J', inicio: '2026-11-17T13:05', msgs: [
    '> Oi, preciso cancelar a sessão de laser de quarta, vou viajar a trabalho',
    '< Tudo bem, {primeiro}. Cancelado. Quando voltar, me chama que reagendamos.',
    '> Combinado, obrigada'] },
  { tipo: 'CLIENTE', unidade: 'M', inicio: '2026-11-27T11:40', msgs: [
    '> Oi, minha parcela vence semana que vem. Posso pagar no Pix?',
    '< Pode sim, {primeiro}! Na recepção ou pelo Pix da unidade, como preferir.',
    '> Passo aí na sexta e pago junto com a sessão',
    '< Perfeito!'] },
  { tipo: 'NOVA_OPORTUNIDADE', unidade: 'M', inicio: '2026-11-21T10:33', etapaNova: 'Em contato', origem: 'Google Ads', interesse: 'microagulhamento', quem: 'larissa', msgs: [
    '> Olá! Encontrei vocês no Google. Quanto custa o microagulhamento?',
    '< Olá! O microagulhamento com drug delivery é R$ 690 a sessão. Para manchas e cicatriz de acne costumamos indicar 3 sessões.',
    '> Vocês fazem em Moema?',
    '< Hoje esse procedimento é feito na unidade Jardins, com a Dra. Bianca. Fica a uns 20 minutos de Moema.',
    '> Ah, ok. Vou pensar',
    '< Combinado! Se decidir, é só chamar aqui.'] },
]
const NOMES_F = ['Mariana', 'Beatriz', 'Gabriela', 'Juliana', 'Fernanda', 'Larissa', 'Camila', 'Amanda', 'Letícia', 'Patrícia', 'Aline', 'Vanessa', 'Carolina', 'Tatiane', 'Priscila', 'Natália', 'Isabela', 'Luíza', 'Rafaela', 'Débora']
const SOBRENOMES = ['Almeida', 'Andrade', 'Barbosa', 'Barros', 'Batista', 'Borges', 'Campos', 'Cardoso', 'Carvalho', 'Castro', 'Correia', 'Cunha', 'Dias', 'Farias', 'Freitas', 'Gomes', 'Lima', 'Lopes', 'Macedo', 'Machado']
/** Celular fictício e fora de uso: 11 9 0000-xxxx. */
const telefoneNovo = (n: number) => `551190000${String(1200 + n).padStart(4, '0')}`

async function faseConversas() {
  const ja = await um(db.from('conversations').select('id').eq('tenant_id', T).limit(1), 'conversas')
  if (ja.length) throw new Error('A rede já tem conversas: a fase "conversas" não roda de novo.')
  const numeros = await um(db.from('whatsapp_numbers').select('id').eq('tenant_id', T).limit(1), 'números')
  if (numeros.length) throw new Error('A rede tem número de WhatsApp: as conversas de demonstração não são criadas.')
  rnd = mulberry32(6363)
  const clientes = await um(db.from('clients').select('id, name, phone, branch_id').eq('tenant_id', T).not('phone', 'is', null).order('name'), 'clientes')
  const leads = await um(db.from('leads').select('id, name, phone, owner_id, client_id, conversation_id, crm_stage_id, crm_stages(name)').eq('tenant_id', T).order('created_at'), 'oportunidades')
  const etapas = await um(db.from('crm_stages').select('id, name').eq('tenant_id', T), 'etapas')
  const usados = new Set<string>()
  const nomesUsados = new Set<string>([...clientes.map((c: any) => c.name), ...leads.map((l: any) => l.name)])
  const limite = maisMin(AGORA_ISO, -4)
  let novos = 0
  estado.conversas = []
  for (const [i, c] of CONVERSAS.entries()) {
    let nome: string, fone: string, clientId: string | null = null, lead: any = null
    if (c.tipo === 'CLIENTE') {
      const opcoes = clientes.filter((x: any) => x.branch_id === ctx.U[c.unidade] && !usados.has(x.phone))
      const cli = opcoes[int(0, opcoes.length - 1)]
      nome = cli.name; fone = cli.phone; clientId = cli.id
    } else if (c.tipo === 'OPORTUNIDADE') {
      const opcoes = leads.filter((l: any) => l.crm_stages?.name === c.etapa && !l.client_id && !l.conversation_id && l.phone && !usados.has(l.phone))
      lead = opcoes[int(0, opcoes.length - 1)]
      if (!lead) throw new Error(`Sem oportunidade na etapa ${c.etapa}.`)
      nome = lead.name; fone = lead.phone
    } else {
      do { nome = `${pick(NOMES_F)} ${pick(SOBRENOMES)}` } while (nomesUsados.has(nome))
      nomesUsados.add(nome)
      fone = telefoneNovo(novos++)
    }
    usados.add(fone)
    const primeiro = nome.replace(/^(Dra?\.)\s+/, '').split(' ')[0]
    const conhecido = c.tipo !== 'CONTATO' && c.tipo !== 'NOVA_OPORTUNIDADE'
    const dono = lead?.owner_id ? Object.values(ctx.eq).find((e: any) => e.id === lead.owner_id) as any : null
    const quemResponde = (k: number, total: number) => {
      if (c.quem && (c.quem !== 'renata' || (k > 0 && k < total - 2))) return ctx.eq[c.quem]
      return dono ?? ctx.eq[recepcao(c.unidade)]
    }
    // Os horários das mensagens: a cliente demora mais que a recepção.
    let t = brt(c.inicio)
    const linhas: any[] = []
    let anterior = ''
    for (const [k, bruto] of c.msgs.entries()) {
      const dir = bruto[0] === '>' ? 'inbound' : 'outbound'
      if (k > 0) t = maisMin(t, dir === anterior ? int(0, 2) + 0.3 : dir === 'inbound' ? int(2, 25) : int(1, 9))
      if (t > limite) t = limite
      anterior = dir
      const texto = bruto.slice(2).replaceAll('{nome}', nome).replaceAll('{primeiro}', primeiro)
      linhas.push({ dir, texto, quando: t, k })
    }
    const naoLidas = c.naoLidas ?? 0
    const conversa = await um(db.from('conversations').insert({
      tenant_id: T, branch_id: ctx.U[c.unidade], channel: 'whatsapp', status: c.fechada ? 'closed' : 'open',
      contact_name: conhecido || c.tipo === 'NOVA_OPORTUNIDADE' ? nome : null, contact_phone: fone, client_id: clientId,
      created_at: linhas[0].quando,
    }).select('id, contato_id').single(), 'conversa')
    for (const l of linhas) {
      const quem = l.dir === 'outbound' ? quemResponde(l.k, c.msgs.length) : null
      const ultimaSaida = l.dir === 'outbound' && !linhas.slice(l.k + 1).some(x => x.dir === 'inbound')
      await um(db.from('messages').insert({
        conversation_id: conversa.id, tenant_id: T, direction: l.dir, content: l.texto, channel: 'whatsapp',
        status: l.dir === 'outbound' ? (ultimaSaida && l.k === linhas.length - 1 && chance(0.4) ? 'delivered' : 'read') : 'delivered',
        external_id: `demo-${randomUUID()}`, sent_by_id: quem?.id ?? null, sent_by_name: quem?.nome ?? null,
        is_read: l.dir === 'outbound' || l.k < linhas.length - naoLidas, created_at: l.quando,
      }), 'mensagem')
    }
    const ultima = linhas[linhas.length - 1].quando
    await um(db.from('conversations').update({ unread_count: naoLidas, updated_at: ultima }).eq('id', conversa.id), 'não lidas')

    // A oportunidade: a que já existia ganha a conversa; a nova nasce dela.
    if (lead) {
      await um(db.from('leads').update({ conversation_id: conversa.id }).eq('id', lead.id), 'ligar a oportunidade')
      await um(db.from('conversations').update({ lead_id: lead.id }).eq('id', conversa.id), 'ligar a conversa')
    } else if (c.tipo === 'NOVA_OPORTUNIDADE') {
      const dono2 = c.semDono ? null : ctx.eq[c.quem ?? recepcao(c.unidade)]
      const etapa = etapas.find((e: any) => e.name === c.etapaNova)
      const novo = etapas.find((e: any) => e.name === 'Novo')
      const criado = maisMin(linhas[0].quando, 6)
      const lnovo = await um(db.from('leads').insert({
        tenant_id: T, branch_id: null, name: nome, phone: fone, source: c.origem, notes: `Interesse em ${PROC_DEF[c.interesse!].nome.toLowerCase()}.`,
        value: PROC_DEF[c.interesse!].preco || 300, crm_stage_id: etapa.id, owner_id: dono2?.id ?? null, conversation_id: conversa.id,
        created_at: criado, updated_at: ultima,
      }).select('id').single(), 'oportunidade nova')
      await um(db.from('lead_procedures').insert({ lead_id: lnovo.id, procedure_id: ctx.proc[c.interesse!] }), 'procedimento de interesse').catch(() => null)
      const evs: any[] = [{ tenant_id: T, lead_id: lnovo.id, type: 'CREATED', to_stage_id: novo.id, to_stage_name: 'Novo', actor_user_id: dono2?.id ?? null, actor_name: dono2?.nome ?? 'Sistema', created_at: criado }]
      if (etapa.id !== novo.id) evs.push({ tenant_id: T, lead_id: lnovo.id, type: 'STAGE_CHANGED', from_stage_id: novo.id, from_stage_name: 'Novo', to_stage_id: etapa.id, to_stage_name: etapa.name, actor_user_id: dono2?.id ?? null, actor_name: dono2?.nome ?? 'Sistema', created_at: ultima })
      await um(db.from('lead_events').insert(evs), 'linha do tempo da oportunidade')
      await um(db.from('conversations').update({ lead_id: lnovo.id }).eq('id', conversa.id), 'ligar a conversa')
    }
    // O contato que o gatilho criou para o telefone novo nasce no dia da conversa.
    if (conversa.contato_id) {
      await um(db.from('contacts').update({ created_at: linhas[0].quando, updated_at: ultima }).eq('id', conversa.contato_id).gte('created_at', estado.inicio), 'datar o contato')
    }
    estado.conversas.push({ i, id: conversa.id, tipo: c.tipo, naoLidas })
    salvar()
  }
  console.log(`  conversas: ${CONVERSAS.length}`)
  feita('conversas')
}

// ─── Fase 6: as comandas abertas de hoje (2026-12-14) ───────────────────────
// O tour do sistema (o Heitor, 14/12) fotografava o PDV com "Nenhuma comanda
// aberta": o primeiro script recebe todo atendimento. Aqui, em Aurora Jardins,
// atendimentos de HOJE que ficam por receber, nos horários livres do turno. A
// comanda nasce como no app: o gatilho `comanda_do_atendimento` a abre quando o
// agendamento passa a IN_PROGRESS (com cliente e preço). Dois são concluídos
// pela mesma função do app (`concluir_atendimento`) e esperam o pagamento; um
// segue em atendimento. Procedimentos sem termo, para a trava dos documentos
// não barrar.
const COMANDAS: { prof: string; proc: string; sala: string; desfecho: 'COMPLETED' | 'IN_PROGRESS' }[] = [
  { prof: 'bianca', proc: 'microagulhamento', sala: 'Sala Injetáveis', desfecho: 'COMPLETED' },
  { prof: 'camila', proc: 'peelingDiamante', sala: 'Sala Facial', desfecho: 'COMPLETED' },
  { prof: 'bianca', proc: 'skinbooster', sala: 'Sala Injetáveis', desfecho: 'IN_PROGRESS' },
]
const NOTA_DA_COMANDA: Record<string, string> = {
  peelingDiamante: 'Peeling de diamante em face total, duas passadas. Pele levemente avermelhada; orientada fotoproteção.',
  microagulhamento: 'Microagulhamento 1,0 mm com drug delivery de vitamina C. Eritema esperado; orientada fotoproteção.',
}

/** O horário de hoje no turno da profissional, do fim para o começo, sem choque com a agenda dela nem com a sala. */
async function horarioDeHoje(profK: string, dur: number, salaId: string | null, terminaAntesDeAgora: boolean, escolhidos: { ini: number; fim: number; prof: string; sala: string | null }[]) {
  const turno = TURNOS[profK][diaDaSemana(HOJE)]
  if (!turno || turno[0] !== 'J') return null
  const doDia = await um(db.from('appointments').select('scheduled_at, duration_min, professional_id, room_id')
    .eq('branch_id', ctx.U.J).gte('scheduled_at', iso(HOJE, 0)).lt('scheduled_at', iso(somaDias(HOJE, 1), 0)).not('status', 'in', '(CANCELLED,NO_SHOW)'), 'agenda de hoje')
  const choca = (ini: number, fim: number, ai: number, af: number) => ini < af && ai < fim
  for (let m = turno[2] - dur; m >= turno[1]; m -= 15) {
    const ini = new RealDate(iso(HOJE, m)).getTime(), fim = ini + dur * 60_000
    if (terminaAntesDeAgora && fim > AGORA.getTime() - 20 * 60_000) continue
    if (!terminaAntesDeAgora && ini > AGORA.getTime()) continue
    const ocupada = doDia.some((a: any) => {
      const ai = new RealDate(a.scheduled_at).getTime(), af = ai + a.duration_min * 60_000
      return (a.professional_id === ctx.eq[profK].id || (salaId && a.room_id === salaId)) && choca(ini, fim, ai, af)
    }) || escolhidos.some(e => (e.prof === profK || (salaId && e.sala === salaId)) && choca(ini, fim, e.ini, e.fim))
    if (!ocupada) return { ini, fim, quando: iso(HOJE, m) }
  }
  return null
}

async function faseComandas() {
  rnd = mulberry32(141226)
  estado.comandas = estado.comandas ?? []
  // Retoma a rodada que parou no meio: o atendimento que ESTE script criou (no estado) não se cria de novo.
  if (estado.comandas.filter(Boolean).length >= COMANDAS.length && estado.comandas.every((c: any) => c?.comanda)) throw new Error('As comandas de hoje já foram criadas: a fase "comandas" não roda de novo.')
  // As clientes: com ficha de saúde (a conclusão pede), da rede, sem agendamento hoje nem plano.
  const hoje = await um(db.from('appointments').select('client_id').in('branch_id', [ctx.U.J, ctx.U.M])
    .gte('scheduled_at', iso(HOJE, 0)).lt('scheduled_at', iso(somaDias(HOJE, 1), 0)), 'clientes de hoje')
  const ocupadas = new Set(hoje.map((a: any) => a.client_id))
  const fichas = await um(db.from('medical_records').select('client_id, clients!inner(id, name, tenant_id, is_active)')
    .eq('clients.tenant_id', T).not('general_anamnesis', 'is', null), 'clientes com ficha')
  const livres = fichas.map((f: any) => f.clients).filter((c: any) => c.is_active !== false && !ocupadas.has(c.id))
    .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR'))
  const escolhidos: { ini: number; fim: number; prof: string; sala: string | null }[] = []
  for (const [n, c] of COMANDAS.entries()) {
    if (estado.comandas[n]) continue
    const def = PROC_DEF[c.proc]
    const salaId = ctx.sala('J', c.sala)
    const h = await horarioDeHoje(c.prof, def.dur, salaId, c.desfecho === 'COMPLETED', escolhidos)
    if (!h) throw new Error(`Sem horário hoje para ${EQUIPE_NOME[c.prof]} (${def.nome}).`)
    escolhidos.push({ ini: h.ini, fim: h.fim, prof: c.prof, sala: salaId })
    const cliente = livres.splice(int(0, Math.min(8, livres.length - 1)), 1)[0]
    if (!cliente) throw new Error('Sem cliente com ficha de saúde livre hoje.')
    const prof = ctx.eq[c.prof]
    const rec = ctx.eq[recepcao('J')]
    const marcadoEm = maisDias(h.quando, -int(2, 9))
    const ap = await um(db.from('appointments').insert({
      branch_id: ctx.U.J, client_id: cliente.id, procedure_id: ctx.proc[c.proc], professional_id: prof.id, room_id: salaId,
      scheduled_at: h.quando, duration_min: def.dur, price: def.preco, notes: null, source: 'INTERNAL',
      created_by_id: rec.id, sem_preferencia: false, status: 'SCHEDULED',
    }).select('id').single(), 'agendar')
    estado.comandas[n] = { agendamento: ap.id, cliente: cliente.name, desfecho: c.desfecho }
    salvar()
    await um(db.from('appointment_history').insert({
      appointment_id: ap.id, changed_by_id: rec.id, changed_by_name: rec.nome, action: 'CREATED', description: 'Agendamento criado', created_at: marcadoEm,
    }), 'histórico')
    // Confirmada na véspera, chegou e iniciou: o gatilho abre a comanda nesta passagem.
    const chegou = maisMin(h.quando, -int(3, 12))
    await um(db.from('appointments').update({ status: 'CONFIRMED', confirmed_at: maisDias(h.quando, -1) }).eq('id', ap.id), 'confirmar')
    await um(db.from('appointments').update({ status: 'IN_PROGRESS', arrived_at: chegou, started_at: h.quando }).eq('id', ap.id), 'iniciar')
    await um(db.from('appointment_history').insert({
      appointment_id: ap.id, changed_by_id: prof.id, changed_by_name: prof.nome, action: 'STARTED', description: 'Atendimento iniciado', created_at: h.quando,
    }), 'histórico do início')
    await um(db.from('appointments').update({ created_at: marcadoEm, updated_at: h.quando }).eq('id', ap.id), 'datar o agendamento')
    if (c.desfecho === 'COMPLETED') {
      const comissoes = await linhasDoAtendimento(T, { id: ap.id, procedure_id: ctx.proc[c.proc], professional_id: prof.id, price: def.preco, treatment_plan_id: null })
      const t0 = new RealDate().toISOString()
      await rpc('concluir_atendimento', {
        p_agendamento: ap.id, p_tenant: T, p_ator: prof.id, p_ator_nome: prof.nome,
        p_dados: { notas: NOTA_DA_COMANDA[c.proc] ?? 'Procedimento realizado sem intercorrências.', intercorrencias: null, comissoes, insumos: await insumosDaBaixa(ctx.U.J, c.proc), sem_injetaveis: true },
      })
      const fim = maisMin(h.quando, def.dur + int(-5, 6))
      await um(db.from('appointments').update({ completed_at: fim, updated_at: fim }).eq('id', ap.id), 'datar o atendimento')
      await um(db.from('appointment_history').update({ created_at: fim }).eq('appointment_id', ap.id).not('action', 'in', '(CREATED,STARTED)'), 'datar o histórico')
      await um(db.from('medical_record_entries').update({ created_at: fim }).eq('appointment_id', ap.id), 'datar a evolução')
      await um(db.from('stock_movements').update({ created_at: fim }).eq('appointment_id', ap.id), 'datar os insumos')
      await um(db.from('commission_lines').update({ created_at: fim }).eq('appointment_id', ap.id), 'datar a linha da comissão')
      await datarFatos([ap.id], fim)
      await um(db.from('domain_events').update({ ocorrido_em: fim, created_at: fim, despachado_em: fim }).eq('tenant_id', T).gte('created_at', t0).is('despachado_em', null), 'datar os fatos da conclusão')
    } else {
      await datarFatos([ap.id], h.quando)
    }
    const comanda = await um(db.from('comandas').select('id, numero').eq('appointment_id', ap.id).maybeSingle(), 'a comanda do atendimento')
    if (!comanda) throw new Error(`O atendimento ${ap.id} não abriu comanda.`)
    await um(db.from('comandas').update({ aberta_em: h.quando }).eq('id', comanda.id), 'datar a comanda')
    estado.comandas[n].comanda = comanda.numero
    salvar()
    console.log(`  comanda ${comanda.numero}: ${cliente.name}, ${def.nome} (${c.desfecho === 'COMPLETED' ? 'concluído, a receber' : 'em atendimento'})`)
  }
  feita('comandas')
}

// ─── Fase 7: as campanhas de notificação (2026-12-14) ───────────────────────
// A tela de Notificações saía vazia no tour. As campanhas passam pelas regras
// do app (`recusaDoTipoDaCampanha`, a hora no relógio da rede por
// `instanteDaCampanha`) e nascem como `createCampaign` as grava (rascunho).
//
// Nada sai: nenhuma é disparada por `dispatchCampaignInline`. As concluídas
// ganham o rastro que o envio (`enviarCampanha`) deixa (o disparo por cliente e
// o aviso no sino), datado no dia em que teriam saído, sem chamar o push.
// Situações: concluídas, rascunho, pausada, e UMA ativa de todo ano (Dia das
// Mães, 10/05): o cron só a dispara nesse dia, e o disparo vai ao sino e aos
// aparelhos das clientes (push), sem WhatsApp; a rede de demonstração não tem
// aparelho nenhum registrado (a fase confere e se recusa se tiver).
type Campanha = {
  nome: string; descricao: string; tipo: 'IMMEDIATE' | 'SCHEDULED'; titulo: string; corpo: string; notif: string
  agendada?: string; anual?: { month: number; day: number }; publico: Record<string, unknown>; nomeDoPublico?: string
  situacao: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED'; criada: string; saiu?: string; comAparelho?: number; lidas?: number
}
const CAMPANHAS: Campanha[] = [
  { nome: 'Black Friday Aurora', descricao: 'Condição especial em pacotes faciais e corporais na semana da Black Friday.', tipo: 'IMMEDIATE',
    titulo: 'Black Friday na Aurora 🖤', corpo: 'Oi, {{first_name}}! Até domingo, pacotes faciais e corporais com condição especial. Agende pelo app.',
    notif: 'promotion', publico: {}, situacao: 'COMPLETED', criada: '2026-11-24T16:20', saiu: '2026-11-27T10:05', comAparelho: 0.46, lidas: 0.58 },
  { nome: 'Semana da pele', descricao: 'Convite para quem já fez limpeza ou hidratação voltar no mês.', tipo: 'SCHEDULED',
    titulo: 'Sua pele pede cuidado', corpo: '{{first_name}}, já faz um tempo desde a sua última limpeza. Que tal reservar um horário esta semana?',
    notif: 'general', agendada: '2026-11-10T09:00', publico: { procedure_ids: ['limpeza', 'hidratacao'] }, nomeDoPublico: 'Já fez limpeza ou hidratação', situacao: 'COMPLETED',
    criada: '2026-11-06T11:40', saiu: '2026-11-10T09:00', comAparelho: 0.5, lidas: 0.64 },
  { nome: 'Dia das Mães', descricao: 'Aviso de todo ano com o vale-presente do Dia das Mães.', tipo: 'SCHEDULED',
    titulo: 'Presente para quem cuida de você', corpo: 'O vale-presente Aurora chegou para o Dia das Mães. Escolha o tratamento e a gente embrulha.',
    notif: 'promotion', anual: { month: 5, day: 10 }, publico: { genders: ['F'] }, nomeDoPublico: 'Mulheres', situacao: 'ACTIVE', criada: '2026-12-02T15:10' },
  { nome: 'Agenda de fim de ano', descricao: 'Lembrete dos horários especiais entre o Natal e o Ano-Novo.', tipo: 'SCHEDULED',
    titulo: 'Horários de fim de ano', corpo: '{{first_name}}, de 24/12 a 01/01 a Aurora atende em horário reduzido. Garanta o seu antes das festas.',
    notif: 'appointment_reminder', agendada: '2026-12-18T09:00', publico: {}, situacao: 'PAUSED', criada: '2026-12-09T10:30' },
  { nome: 'Verão sem pelos', descricao: 'Depilação a laser: começar agora para chegar ao verão com as sessões em dia.', tipo: 'IMMEDIATE',
    titulo: 'Comece hoje a depilação a laser', corpo: 'Quem começa agora chega ao verão com as sessões em dia. Fale com a gente pelo app.',
    notif: 'promotion', publico: { procedure_ids: ['depAxila', 'depPernas'], genders: ['F'] }, nomeDoPublico: 'Mulheres que já fizeram depilação', situacao: 'DRAFT', criada: '2026-12-11T17:45' },
]

async function faseNotificacoes() {
  const { recusaDoTipoDaCampanha } = await import('../lib/notifications/tipo-da-campanha')
  const { instanteDaCampanha } = await import('../lib/notifications/hora-da-campanha')
  const { lerClientesDoPublico, publicoDaCampanha } = await import('../lib/publicos/ler')
  const { aplicarNome } = await import('../lib/campanhas/nome')
  const { fusoDaRede } = await import('../lib/unidades/fuso-da-unidade')
  rnd = mulberry32(51226)
  estado.campanhas = estado.campanhas ?? {}
  const ja = await um(db.from('notification_campaigns').select('id').eq('tenant_id', T), 'campanhas')
  const minhas = new Set(Object.values(estado.campanhas))
  if (ja.some((x: any) => !minhas.has(x.id))) throw new Error('A rede já tem campanhas que este script não criou: a fase "notificacoes" não roda.')
  // A ativa só fica de pé se o disparo não alcança ninguém: nenhum aparelho nas clientes da rede.
  const clientes = await um(db.from('clients').select('id').eq('tenant_id', T), 'clientes')
  const aparelhos = await rpc('aparelhos_das_clientes', { p_clientes: clientes.map((c: any) => c.id) })
  if ((aparelhos ?? []).length) throw new Error('A rede tem aparelho registrado: a campanha ativa poderia mandar push. Nada foi gravado.')
  const helena = await um(db.from('users').select('auth_id').eq('id', ctx.eq.helena.id).single(), 'a Admin da rede')
  const fuso = await fusoDaRede(T)
  for (const c of CAMPANHAS) {
    if (estado.campanhas[c.nome]) continue
    const publico: any = { ...c.publico }
    if (publico.procedure_ids) publico.procedure_ids = publico.procedure_ids.map((k: string) => ctx.proc[k])
    const entrada = { type: c.tipo, scheduled_at: c.agendada ?? null, trigger_type: c.anual ? 'ANNUAL_DATE' : null, trigger_config: c.anual ?? null }
    const recusa = recusaDoTipoDaCampanha(entrada)
    if (recusa) throw new Error(`Campanha ${c.nome}: ${recusa}`)
    const agendada = c.agendada ? instanteDaCampanha(c.agendada, fuso) : null
    if (c.agendada && !agendada) throw new Error(`Campanha ${c.nome}: data e hora inválidas.`)
    const criada = brt(c.criada)
    // As regras viram um público com nome, e a campanha aponta para ele (18/12).
    let publicoId: string | null = null
    if (Object.keys(publico).length) {
      const { publico: regras } = await publicoDaCampanha({ tenant_id: T, audience_rules: publico })
      publicoId = (await um(db.from('publicos').insert({ tenant_id: T, nome: c.nomeDoPublico, criado_por: ctx.eq.helena.id, created_at: criada, ...regras }).select('id').single(), 'criar o público')).id
    }
    const linha = await um(db.from('notification_campaigns').insert({
      tenant_id: T, created_by: helena.auth_id, status: 'DRAFT', channels: ['in_app'], name: c.nome, description: c.descricao,
      type: c.tipo, title: c.titulo, body: c.corpo, notification_type: c.notif, scheduled_at: agendada,
      trigger_type: entrada.trigger_type, trigger_config: entrada.trigger_config, publico_id: publicoId,
    }).select('id').single(), 'criar a campanha')
    estado.campanhas[c.nome] = linha.id
    salvar()
    let enviadas = 0, lidas = 0
    if (c.situacao === 'COMPLETED') {
      // O rastro do envio, como `enviarCampanha` grava: o disparo reivindicado e o aviso no sino.
      const saiu = brt(c.saiu!)
      const doEnvio = await publicoDaCampanha({ tenant_id: T, publico_id: publicoId })
      const alvo = await lerClientesDoPublico(T, doEnvio.publico, new RealDate(saiu))
      const dia = ymdSP(new RealDate(saiu))
      for (let i = 0; i < alvo.length; i += 100) {
        const lote = alvo.slice(i, i + 100)
        const pegas = await um(db.from('campaign_dispatches').insert(lote.map((x: any) => ({ campaign_id: linha.id, client_id: x.id, status: 'SENT', dia, sent_at: saiu })))
          .select('id, client_id'), 'os disparos')
        const deCada = new Map(pegas.map((p: any) => [p.client_id, p.id]))
        const avisos = await um(db.from('client_notifications').insert(lote.map((x: any) => ({
          client_id: x.id, title: aplicarNome(c.titulo, x.name), body: aplicarNome(c.corpo, x.name), type: c.notif,
          data: { campaign_id: linha.id }, is_read: false, created_at: saiu,
        }))).select('id, client_id'), 'os avisos no sino')
        for (const a of avisos) {
          const disparo = deCada.get(a.client_id)
          await um(db.from('campaign_dispatches').update({ notification_id: a.id }).eq('id', disparo), 'ligar o disparo ao aviso')
          // A parte que tinha o app no celular conta como enviada; o resto fica guardado no sino (D9 da 28ª).
          if (chance(c.comAparelho!)) {
            enviadas++
            if (chance(c.lidas!)) { await rpc('mark_notification_read', { p_notification_id: a.id }); lidas++ }
          } else await um(db.from('campaign_dispatches').update({ status: 'GUARDADA' }).eq('id', disparo), 'guardar no sino')
        }
      }
      const atual = await um(db.from('notification_campaigns').select('total_read').eq('id', linha.id).single(), 'lidas')
      await um(db.from('notification_campaigns').update({ status: 'COMPLETED', last_run_at: saiu, total_sent: enviadas, total_read: Number(atual.total_read ?? lidas), publico_enviado: { nome: doEnvio.nome, ...doEnvio.publico, enviado_em: saiu } }).eq('id', linha.id), 'concluir a campanha')
    } else if (c.situacao !== 'DRAFT') {
      await um(db.from('notification_campaigns').update({ status: c.situacao }).eq('id', linha.id), 'a situação da campanha')
    }
    await um(db.from('notification_campaigns').update({ created_at: criada, updated_at: c.saiu ? brt(c.saiu) : criada }).eq('id', linha.id), 'datar a campanha')
    console.log(`  campanha ${c.nome}: ${c.situacao}${c.situacao === 'COMPLETED' ? ` (${enviadas} enviadas, ${lidas} lidas)` : ''}`)
  }
  feita('notificacoes')
}

// ─── Fase 8: os modelos de mensagem (2026-12-15) ────────────────────────────
// A tela de Templates só lista modelo com um número OFICIAL ligado, e saía só
// com o aviso de conectar no tour. O número daqui é falso, e por isso a fase só
// roda no banco da máquina: não tem telefone nem token, e a Graph dele
// (`graphBase`, a costura do E2E) é uma porta fechada em 127.0.0.1. Enviar ou
// sincronizar por ele falha aqui mesmo, sem chegar à Meta.
const CONTA_FALSA = 'demo-conta-aurora'
type Modelo = {
  nome: string; categoria: 'UTILITY' | 'MARKETING'; cabecalho?: string; corpo: string; rodape?: string
  botoes?: { type: 'QUICK_REPLY' | 'URL'; text: string; url?: string }[]; exemplos: Record<string, string>
  situacao: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED'; recusa?: string; criado: string
}
const MODELOS_DE_MENSAGEM: Modelo[] = [
  { nome: 'lembrete_consulta', categoria: 'UTILITY', cabecalho: 'Seu horário na Aurora',
    corpo: 'Oi, {{nome}}! Passando para lembrar do seu horário em {{data}}, às {{horario}}. Podemos confirmar?',
    rodape: 'Clínica Aurora', botoes: [{ type: 'QUICK_REPLY', text: 'Confirmar' }, { type: 'QUICK_REPLY', text: 'Quero remarcar' }],
    exemplos: { nome: 'Mariana', data: '18/12', horario: '14:30' }, situacao: 'APPROVED', criado: '2026-12-10T09:20' },
  { nome: 'boas_vindas', categoria: 'UTILITY',
    corpo: 'Oi, {{nome}}! Seu cadastro na Aurora está pronto. Por aqui você fala com a gente sobre horários e cuidados.',
    exemplos: { nome: 'Mariana' }, situacao: 'APPROVED', criado: '2026-12-08T11:05' },
  { nome: 'retorno_toxina', categoria: 'MARKETING',
    corpo: 'Oi, {{nome}}! Já faz quatro meses da sua última aplicação. Quer ver os horários desta semana?',
    botoes: [{ type: 'QUICK_REPLY', text: 'Ver horários' }], exemplos: { nome: 'Mariana' }, situacao: 'APPROVED', criado: '2026-12-04T15:40' },
  { nome: 'cuidados_pos_peeling', categoria: 'UTILITY',
    corpo: 'Oi, {{nome}}! Nos próximos dias, use protetor solar e evite o sol direto. Qualquer dúvida, responda esta mensagem.',
    exemplos: { nome: 'Mariana' }, situacao: 'PENDING', criado: '2026-12-03T10:15' },
  { nome: 'promo_fim_de_ano', categoria: 'MARKETING',
    corpo: 'Oi, {{nome}}! Em dezembro, os pacotes faciais da Aurora estão com condição especial.',
    exemplos: { nome: 'Mariana' }, situacao: 'REJECTED', recusa: 'o texto não diz qual é a condição.', criado: '2026-12-02T17:30' },
  { nome: 'aniversario', categoria: 'MARKETING',
    corpo: 'Feliz aniversário, {{nome}}! Tem um presente esperando por você na Aurora este mês.',
    exemplos: { nome: 'Mariana' }, situacao: 'DRAFT', criado: '2026-12-01T16:00' },
]

async function faseTemplates() {
  if (!LOCAL) throw new Error('A fase "templates" cria um número de WhatsApp falso: só roda com --local.')
  const { validarTemplate } = await import('../lib/templates/core')
  const oficiais = await um(db.from('whatsapp_numbers').select('id').eq('tenant_id', T).eq('provider', 'official').is('removido_em', null), 'números oficiais')
  if (oficiais.some((n: { id: string }) => n.id !== estado.numeroFalso)) throw new Error('A rede já tem um número oficial que este script não criou: a fase "templates" não roda.')
  const linhas = MODELOS_DE_MENSAGEM.map(m => {
    const modelo = {
      name: m.nome, category: m.categoria, language: 'pt_BR', header_text: m.cabecalho ?? null, body_text: m.corpo,
      footer_text: m.rodape ?? null, buttons: m.botoes ?? [], example_values: m.exemplos,
    }
    const erros = validarTemplate(modelo)
    if (erros.length) throw new Error(`Modelo ${m.nome}: ${erros.join(' ')}`)
    const naMeta = m.situacao !== 'DRAFT'
    return {
      ...modelo, tenant_id: T, waba_id: CONTA_FALSA, status: m.situacao, rejection_reason: m.recusa ?? null, created_by: ctx.eq.helena.id,
      meta_template_id: naMeta ? `demo-${m.nome}` : null, submitted_at: naMeta ? brt(m.criado) : null,
      created_at: brt(m.criado), updated_at: brt(m.criado),
    }
  })
  if (!estado.numeroFalso) {
    const numero = await um(db.from('whatsapp_numbers').insert({
      tenant_id: T, provider: 'official', label: 'Recepção Aurora', phone_number_id: 'demo-numero-aurora', waba_id: CONTA_FALSA,
      config: { phoneNumberId: 'demo-numero-aurora', wabaId: CONTA_FALSA, graphBase: 'http://127.0.0.1:9' }, is_active: true, is_default: false,
    }).select('id').single(), 'o número oficial falso')
    estado.numeroFalso = numero.id
    salvar()
  }
  await um(db.from('message_templates').upsert(linhas, { onConflict: 'tenant_id,waba_id,name,language' }), 'os modelos de mensagem')
  console.log(`  ${linhas.length} modelos no número falso "Recepção Aurora"`)
  feita('templates')
}

// ─── Fase 9: o WhatsApp nas campanhas (2026-12-23) ──────────────────────────
// A tela de Notificações mostra as enviadas e as lidas por canal; no tour só
// havia aviso no celular. Usa o número falso da fase "templates", e por isso só
// roda no banco da máquina. Nada sai: a única rodada nasce CONCLUIDA, com o
// rastro que o envio deixa (o destinatário, a conversa e a mensagem lida ou não).
const NO_WHATSAPP: { nome: string; canais: string[]; texto: string; lidas?: number }[] = [
  { nome: 'Black Friday Aurora', canais: ['in_app', 'whatsapp'], lidas: 0.81,
    texto: 'Oi, {{first_name}}! Até domingo, os pacotes faciais e corporais da Aurora estão com condição especial. Quer que eu reserve um horário?' },
  { nome: 'Agenda de fim de ano', canais: ['in_app', 'whatsapp'],
    texto: '{{first_name}}, de 24/12 a 01/01 a Aurora atende em horário reduzido. Quer garantir o seu horário?' },
  { nome: 'Verão sem pelos', canais: ['whatsapp'],
    texto: 'Oi, {{first_name}}! Quem começa a depilação a laser agora chega ao verão com as sessões em dia. Vamos marcar?' },
]

async function faseCampanhasWhatsapp() {
  if (!LOCAL) throw new Error('A fase "campanhas-whatsapp" usa o número de WhatsApp falso: só roda com --local.')
  if (!estado.numeroFalso) throw new Error('Rode antes a fase "templates": é ela que cria o número falso.')
  const { aplicarNome } = await import('../lib/campanhas/nome')
  rnd = mulberry32(231226)
  const clientes = await um(db.from('clients').select('id, name').eq('tenant_id', T).order('created_at').order('id'), 'clientes')
  const nomeDe = new Map<string, string>(clientes.map((c: any) => [c.id, c.name]))
  for (const c of NO_WHATSAPP) {
    const id = estado.campanhas?.[c.nome]
    if (!id) throw new Error(`A campanha ${c.nome} não existe: rode antes a fase "notificacoes".`)
    const config = {
      numeroId: estado.numeroFalso, mensagem: { tipo: 'texto', texto: c.texto, imagem: null, foraDaJanela: null },
      intervaloMin: 30, intervaloMax: 60, horaInicio: '09:00', horaFim: '18:00', maxPorDia: null, quemRecebe: 'nao_saiu',
    }
    const camp = await um(db.from('notification_campaigns').update({ channels: c.canais, whatsapp: config }).eq('id', id).eq('tenant_id', T).select('last_run_at, updated_at').single(), 'pôr o WhatsApp na campanha')
    if (c.lidas === undefined) { console.log(`  ${c.nome}: WhatsApp`); continue }
    const saiu = new RealDate(camp.last_run_at)
    const alvo = (await rpc('campanha_classificar', { p_tenant: T, p_numero: estado.numeroFalso, p_clientes: clientes.map((x: any) => x.id), p_quem: 'nao_saiu' }) as any[]).filter(a => !a.motivo)
    const rodada = await um(db.from('campanha_rodadas').insert({
      tenant_id: T, campanha_id: id, numero_id: estado.numeroFalso, dia: ymdSP(saiu), situacao: 'CONCLUIDA', config,
      criada_em: camp.last_run_at, terminada_em: new RealDate(saiu.getTime() + alvo.length * 45_000).toISOString(),
    }).select('id').single(), 'a rodada')
    let lidas = 0
    for (const [i, a] of alvo.entries()) {
      const quando = new RealDate(saiu.getTime() + i * 45_000).toISOString()
      const nome = nomeDe.get(a.client_id)!, texto = aplicarNome(c.texto, nome)
      const conversa = await um(db.from('conversations').insert({
        tenant_id: T, client_id: a.client_id, channel: 'whatsapp', provider: 'official', whatsapp_number_id: estado.numeroFalso,
        contact_name: nome, contact_phone: a.telefone, contact_external_id: a.telefone, created_at: quando,
      }).select('id').single(), 'a conversa')
      const dest = await um(db.from('campanha_destinatarios').insert({
        tenant_id: T, rodada_id: rodada.id, client_id: a.client_id, ordem: i, telefone: a.telefone, telefone_chave: a.chave,
        situacao: 'ENVIADA', conversa_id: conversa.id, enviada_em: quando, concluida_em: quando,
      }).select('id').single(), 'quem recebeu')
      const lida = chance(c.lidas)
      if (lida) lidas++
      await um(db.from('messages').insert({
        conversation_id: conversa.id, tenant_id: T, direction: 'outbound', content: texto, channel: 'whatsapp', provider: 'official',
        status: lida ? 'read' : 'delivered', external_id: `demo-campanha-${dest.id}`, whatsapp_number_id: estado.numeroFalso,
        is_read: true, created_at: quando, de_campanha: true, campanha_destinatario_id: dest.id,
      }), 'a mensagem')
    }
    await um(db.from('notification_campaigns').update({ updated_at: camp.updated_at }).eq('id', id), 'datar a campanha')
    console.log(`  ${c.nome}: ${alvo.length} por WhatsApp, ${lidas} lidas`)
  }
  feita('campanhas-whatsapp')
}

// Uma em cada quatro que leram respondeu, minutos depois: a mensagem recebida e
// a marca que `campanha_resposta` deixaria. Repetir não duplica.
const RESPOSTAS = ['Oi! Quero sim, tem horário na quinta?', 'Que ótimo! Como funciona?', 'Pode reservar para mim, por favor?', 'Adorei! Me passa os valores?']
async function faseRespostasDaCampanha() {
  if (!LOCAL) throw new Error('A fase "respostas-da-campanha" é da campanha com o número falso: só roda com --local.')
  const id = estado.campanhas?.['Black Friday Aurora']
  const rodada = await um(db.from('campanha_rodadas').select('id').eq('tenant_id', T).eq('campanha_id', id).single(), 'a rodada')
  const linhas = await um(db.from('campanha_destinatarios').select('id, conversa_id, enviada_em, respondida_em')
    .eq('tenant_id', T).eq('rodada_id', rodada.id).order('ordem'), 'quem recebeu') as any[]
  if (linhas.some(l => l.respondida_em)) { console.log('  as respostas já estão lá'); return }
  const lidas = await um(db.from('messages').select('campanha_destinatario_id').eq('tenant_id', T).eq('status', 'read').in('campanha_destinatario_id', linhas.map(l => l.id)), 'as lidas') as any[]
  const leram = linhas.filter(l => lidas.some(m => m.campanha_destinatario_id === l.id))
  let n = 0
  for (const [i, l] of leram.entries()) {
    if (i % 4 !== 1) continue
    const em = new RealDate(new RealDate(l.enviada_em).getTime() + (6 + i) * 60_000).toISOString()
    await um(db.from('messages').insert({
      conversation_id: l.conversa_id, tenant_id: T, direction: 'inbound', content: RESPOSTAS[n % RESPOSTAS.length], channel: 'whatsapp', provider: 'official',
      status: 'delivered', external_id: `demo-resposta-${l.id}`, whatsapp_number_id: estado.numeroFalso, is_read: true, created_at: em,
    }), 'a resposta')
    await um(db.from('campanha_destinatarios').update({ respondida_em: em }).eq('id', l.id), 'marcar respondida')
    n++
  }
  console.log(`  Black Friday Aurora: ${n} responderam`)
  feita('respostas-da-campanha')
}

// ─── Fase 9: os fatos que sobraram ──────────────────────────────────────────
async function faseFatos() {
  if (!estado.inicio) throw new Error('Nada rodou ainda.')
  let total = 0
  for (let volta = 0; volta < 40; volta++) {
    const lote = await um(db.from('domain_events').select('id, nome, created_at').eq('tenant_id', T).gte('created_at', estado.inicio).is('despachado_em', null).limit(500), 'fatos que sobraram')
    if (!lote.length) break
    for (const f of lote) await um(db.from('domain_events').update({ despachado_em: f.created_at }).eq('id', f.id), 'marcar o fato')
    total += lote.length
  }
  const restantes = await um(db.from('domain_events').select('nome').eq('tenant_id', T).gte('created_at', estado.inicio), 'fatos com a data da rodada')
  const porNome: Record<string, number> = {}
  for (const f of restantes) porNome[f.nome] = (porNome[f.nome] ?? 0) + 1
  console.log(`  fatos marcados como despachados: ${total}; ainda com a data de hoje:`, porNome)
  feita('fatos')
}

// ─── Principal ──────────────────────────────────────────────────────────────
const FASES: [string, () => Promise<void>][] = [
  ['modelos', faseModelos], ['termos', faseTermos], ['contratos', faseContratos], ['planos', fasePlanos], ['conversas', faseConversas],
  ['comandas', faseComandas], ['notificacoes', faseNotificacoes], ['templates', faseTemplates], ['campanhas-whatsapp', faseCampanhasWhatsapp], ['respostas-da-campanha', faseRespostasDaCampanha], ['fatos', faseFatos],
]
async function main() {
  await carregar()
  if (!estado.inicio) { estado.inicio = maisMin(AGORA_ISO, -2); salvar() }
  console.log(`Rede ${T}; hoje ${HOJE}.`)
  for (const [nome, fn] of FASES) {
    if (SO_FASE && SO_FASE !== nome) continue
    if ((nome === 'templates' || nome === 'campanhas-whatsapp' || nome === 'respostas-da-campanha') && !LOCAL && !SO_FASE) continue // o número falso é só do banco da máquina
    if (estado.fases[nome]) { if (SO_FASE) throw new Error(`A fase "${nome}" já rodou em ${estado.fases[nome]}.`); continue }
    console.log(`→ ${nome}`)
    await fn()
  }
}
main().then(() => process.exit(0)).catch(e => { console.error('✖', e.message); salvar(); process.exit(1) })

#!/usr/bin/env node
/**
 * A REDE DE REVISÃO das lojas de aplicativo (2026-12-03).
 *
 * O Heitor, 03/12: "Ta então cria ai uma rede de revisão". O revisor da Google
 * Play (e, depois, o da App Store) entra no app para conferir o que a ficha
 * promete: precisa de um login da equipe e de um da cliente, numa rede só
 * dele, com dados fictícios. A rede tem de continuar de pé a cada atualização
 * do app, porque a loja volta a entrar em cada revisão.
 *
 * Os passos são os do script da Clínica Aurora (`rede-de-demonstracao.mjs`),
 * em versão pequena:
 *  - a rede nasce como no `semearRede` (cargos pelos gatilhos, a Admin da rede,
 *    as claims e o contrato padrão), com o plano mais completo e a mensalidade
 *    em CORTESIA pelo `assinatura_condicao_definir` (nada no Asaas). Sem teste
 *    que vença e sem cobrança, nada a suspende;
 *  - uma unidade com o horário e duas salas, a configuração inicial dada por
 *    feita (sem isso o login cai no /setup);
 *  - a Admin da rede atende na unidade, com o horário dela, para a agenda e o
 *    agendar do app da cliente terem horários;
 *  - procedimentos (a maior parte liberada no app), clientes e a agenda dos
 *    próximos dias;
 *  - a cliente do app com acesso.
 *
 * Os dois logins têm senha forte e aleatória, sem a marca de senha provisória
 * (o revisor cairia na tela de troca), e vão SÓ para o arquivo de
 * `--credenciais`, fora do repositório. O script confere que os dois entram.
 *
 * Uso (de apps/web):
 *   node scripts/rede-de-revisao.mjs --credenciais <arquivo.md>
 * Recusa rodar se a rede já existe.
 */
import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(aqui, '..', '.env.local'), quiet: true })

const args = process.argv.slice(2)
const iCred = args.indexOf('--credenciais')
const ARQ_CREDENCIAIS = iCred >= 0 ? path.resolve(args[iCred + 1] ?? '') : null
if (!ARQ_CREDENCIAIS) {
  console.error('Diga onde gravar os logins: --credenciais <arquivo.md> (fora do repositório).')
  process.exit(1)
}
if (ARQ_CREDENCIAIS.startsWith(path.resolve(aqui, '..', '..', '..'))) {
  console.error('O arquivo de logins não pode ficar dentro do repositório.')
  process.exit(1)
}

// O banco: só o projeto de produção (é ele que app.bellarisos.com usa).
const PROJETO = 'tagetlgivjbwhfscofjs'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!url || !chave || !anon) {
  console.error('Faltam NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY em apps/web/.env.local.')
  process.exit(1)
}
if (!new RegExp(`^https://${PROJETO}\\.supabase\\.co/?$`).test(url)) {
  console.error(`O .env.local não aponta para o projeto ${PROJETO}. Nada foi gravado.`)
  process.exit(1)
}
const db = createClient(url, chave, { auth: { persistSession: false } })

// ─── Utilitários ────────────────────────────────────────────────────────────
function falhou(oQue, error) {
  throw new Error(`${oQue}: ${error?.message ?? JSON.stringify(error)}${error?.details ? ` (${error.details})` : ''}`)
}
async function um(consulta, oQue) {
  const { data, error } = await consulta
  if (error) falhou(oQue, error)
  return data
}
const rpc = (nome, p) => um(db.rpc(nome, p), nome)

function senhaForte() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const b = randomBytes(16)
  let s = ''
  for (let i = 0; i < 16; i++) s += letras[b[i] % letras.length]
  return `${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 16)}#${(b[0] % 9) + 1}`
}
function cpf(base9) {
  const d = String(base9).padStart(9, '0').split('').map(Number)
  const dv = n => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  d.push(dv(9)); d.push(dv(10))
  return d.join('')
}
function cnpj(base12) {
  const d = String(base12).padStart(12, '0').split('').map(Number)
  const calc = pesos => { const s = d.reduce((a, x, i) => a + x * pesos[i], 0); const r = s % 11; return r < 2 ? 0 : 11 - r }
  d.push(calc([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  d.push(calc([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  return d.join('')
}
/** Celular fora de uso: 11 9 0xxx-xxxx (a faixa "90" não é distribuída). */
const telefone = n => `5511990${String(n).padStart(6, '0')}`

// Datas em Brasília (-03:00, sem horário de verão).
const ymdSP = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const HOJE = ymdSP(new Date())
function somaDias(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
function diaDaSemana(ymd) { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() }
const iso = (ymd, hhmm) => new Date(`${ymd}T${hhmm}:00-03:00`).toISOString()

// ─── O conteúdo (tudo inventado) ────────────────────────────────────────────
const DOMINIO = 'demo.bellarisos.com'
const REDE = { nome: 'Clínica Demonstração', documento: cnpj(731452980001), telefone: telefone(3000) }
const UNIDADE = {
  nome: 'Demonstração Centro', base: 'demonstracao-centro', documento: cnpj(731452980002), email: `centro@${DOMINIO}`,
  telefone: telefone(3001), endereco: 'Rua das Acácias, 120, sala 4', cidade: 'São Paulo', uf: 'SP', cep: '01310-000',
  salas: ['Sala 1', 'Sala 2'],
}
// Segunda a sexta 9h–19h, sábado 9h–13h.
const dias = de => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), de(d)]))
const HORARIO_DA_UNIDADE = { dias: dias(d => d === 0 ? [] : d === 6 ? [{ de: '09:00', ate: '13:00' }] : [{ de: '09:00', ate: '19:00' }]) }
const HORARIO_DA_ADMIN = HORARIO_DA_UNIDADE

const ADMIN = { nome: 'Marina Alves', email: `revisao.equipe@${DOMINIO}` }
const CLIENTE_DO_APP = { nome: 'Carla Mendes', email: `revisao.cliente@${DOMINIO}`, documento: cpf(731452981), nascimento: '1990-08-21T12:00:00Z' }

const PROCEDIMENTOS = [
  { k: 'avaliacao', nome: 'Avaliação', cat: 'Facial', dur: 30, preco: 0, app: true },
  { k: 'limpeza', nome: 'Limpeza de pele', cat: 'Facial', dur: 60, preco: 220, app: true },
  { k: 'peeling', nome: 'Peeling químico', cat: 'Facial', dur: 45, preco: 350, app: true },
  { k: 'drenagem', nome: 'Drenagem linfática', cat: 'Corporal', dur: 50, preco: 180, app: true },
  { k: 'toxina', nome: 'Toxina botulínica', cat: 'Injetáveis', dur: 45, preco: 1200, app: false },
  { k: 'labial', nome: 'Preenchimento labial', cat: 'Injetáveis', dur: 60, preco: 1500, app: false },
]
const CLIENTES = [
  { nome: 'Juliana Martins' }, { nome: 'Beatriz Ferreira' }, { nome: 'Larissa Gomes' }, { nome: 'Patrícia Nunes' },
  { nome: 'Renata Barbosa' }, { nome: 'Tatiane Ribeiro' }, { nome: 'Aline Cardoso' },
]

// ─── 1. A rede ──────────────────────────────────────────────────────────────
async function criarRede() {
  const ja = await um(db.from('users').select('id').ilike('email', ADMIN.email).limit(1), 'conferir o e-mail')
  const jaRede = await um(db.from('tenants').select('id').eq('document', REDE.documento).limit(1), 'conferir a rede')
  if (ja?.length || jaRede?.length) throw new Error('A rede de revisão já existe. Nada foi gravado.')

  const senha = senhaForte()
  const { data: criado, error: eAuth } = await db.auth.admin.createUser({ email: ADMIN.email, password: senha, email_confirm: true, user_metadata: { name: ADMIN.nome } })
  if (eAuth || !criado?.user) falhou('criar o login da Admin da rede', eAuth)
  const authId = criado.user.id

  // semearRede: a rede, o cargo de sistema, o membro, as claims e o contrato padrão.
  const tenant = await um(db.from('tenants').insert({
    name: REDE.nome, slug: `clinica-demonstracao-${authId.slice(0, 6)}`, email: ADMIN.email,
    document: REDE.documento, phone: REDE.telefone, plan_status: 'active', trial_ends_at: null,
  }).select('id').single(), 'criar a rede')
  const cargo = await um(db.from('tenant_roles').select('id').eq('tenant_id', tenant.id).eq('key', 'NETWORK_ADMIN').single(), 'cargo de administrador')
  const membro = await um(db.from('users').insert({
    auth_id: authId, tenant_id: tenant.id, branch_id: null, name: ADMIN.nome, email: ADMIN.email, role_id: cargo.id, phone: telefone(3100),
  }).select('id').single(), 'criar a Admin da rede')
  await rpc('set_user_claims', { p_auth_id: authId, p_tenant_id: tenant.id, p_branch_id: null, p_role_id: cargo.id })
  await rpc('documentos_modelos_padrao', { p_tenant: tenant.id })

  // O plano mais completo, como o "Nova rede" do sistema grava, e a mensalidade em cortesia.
  const planos = await um(db.from('platform_plans').select('id, nome, valor_centavos, recursos').eq('ativo', true).order('valor_centavos', { ascending: false }), 'ler os planos')
  const plano = planos[0]
  await um(db.from('tenant_subscriptions').insert({ tenant_id: tenant.id, plan_id: plano.id, valor_centavos: plano.valor_centavos, recursos: plano.recursos }), 'gravar o plano')
  await um(db.from('tenants').update({ plan_name: plano.nome }).eq('id', tenant.id), 'nome do plano')
  await rpc('assinatura_condicao_definir', { p_tenant: tenant.id, p_item: 'plano', p_condicao: { tipo: 'cortesia' } })
  return { tenantId: tenant.id, admin: { authId, userId: membro.id, email: ADMIN.email, senha, nome: ADMIN.nome }, plano: plano.nome }
}

// ─── 2. A unidade e o que a operação precisa ────────────────────────────────
async function slugLivre(base) {
  for (const c of [base, ...Array.from({ length: 30 }, (_, i) => `${base}-${i + 2}`)]) {
    const usado = await um(db.from('branches').select('id').eq('slug', c).limit(1), 'conferir o endereço')
    if (!usado?.length) return c
  }
  throw new Error(`sem endereço livre para ${base}`)
}

async function estrutura(T, admin) {
  const slug = await slugLivre(UNIDADE.base)
  const b = await um(db.from('branches').insert({
    tenant_id: T, name: UNIDADE.nome, slug, document: UNIDADE.documento, email: UNIDADE.email, phone: UNIDADE.telefone,
    address: UNIDADE.endereco, city: UNIDADE.cidade, state: UNIDADE.uf, zip_code: UNIDADE.cep, horario: HORARIO_DA_UNIDADE, fuso: 'America/Sao_Paulo',
  }).select('id, slug').single(), 'criar a unidade')
  const salas = await um(db.from('rooms').insert(UNIDADE.salas.map(name => ({ branch_id: b.id, name }))).select('id, name'), 'criar as salas')

  await rpc('crm_funil_padrao', {
    p_tenant: T, p_nome: 'Funil de vendas', p_etapas: [
      { name: 'Novo', color: '#6366f1', position: 0 },
      { name: 'Em contato', color: '#0ea5e9', position: 1 },
      { name: 'Avaliação', color: '#14b8a6', position: 2 },
      { name: 'Agendado', color: '#8b5cf6', position: 3 },
      { name: 'Fechado', color: '#22c55e', position: 4, outcome: 'WON' },
      { name: 'Perdido', color: '#ef4444', position: 5, outcome: 'LOST' },
    ],
  })

  // A Admin da rede atende nesta unidade (o "Atende" e o horário dela).
  await um(db.from('users').update({ atende_em: [b.id], horario: HORARIO_DA_ADMIN }).eq('id', admin.userId), 'a Admin da rede atende')
  // A configuração inicial feita: sem isto o login da Admin da rede cai no /setup.
  await um(db.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', T), 'configuração inicial')
  return { id: b.id, slug: b.slug, salas: salas.map(s => s.id) }
}

// ─── 3. Catálogo, clientes e agenda ─────────────────────────────────────────
async function catalogo(T, admin) {
  const proc = {}
  for (const p of PROCEDIMENTOS) {
    const linha = await um(db.from('procedures').insert({
      tenant_id: T, branch_id: null, name: p.nome, category: p.cat, duration_min: p.dur, price: p.preco,
      visible_on_client_app: p.app, sem_insumo: true, is_active: true,
    }).select('id').single(), `procedimento ${p.nome}`)
    await um(db.from('procedure_professionals').insert({ procedure_id: linha.id, user_id: admin.userId, tenant_id: T }), 'quem faz')
    proc[p.k] = { id: linha.id, ...p }
  }
  return proc
}

async function clientes(T, unidade) {
  const linhas = await um(db.from('clients').insert(CLIENTES.map((c, i) => ({
    tenant_id: T, branch_id: unidade.id, name: c.nome, phone: telefone(3200 + i),
    email: `${c.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '.')}@${DOMINIO}`, is_active: true,
  }))).select('id'), 'clientes')
  const ids = linhas.map(l => l.id)

  // A cliente do app: a rede cria o acesso; aqui com senha forte, sem a marca de provisória.
  const c = CLIENTE_DO_APP
  const ficha = await um(db.from('clients').insert({
    tenant_id: T, branch_id: unidade.id, name: c.nome, phone: telefone(3300), email: c.email, document: c.documento,
    birth_date: c.nascimento, is_active: true, portal_ultima_unidade: unidade.id,
  }).select('id').single(), 'a cliente do app')
  const senha = senhaForte()
  const { data: criado, error } = await db.auth.admin.createUser({ email: c.email, password: senha, email_confirm: true, user_metadata: { name: c.nome } })
  if (error || !criado?.user) falhou('criar o acesso da cliente', error)
  await um(db.from('clients').update({ auth_id: criado.user.id, app_account_created_at: new Date().toISOString() }).eq('id', ficha.id), 'ligar o acesso')
  await rpc('set_client_claims', { p_auth_id: criado.user.id, p_client_id: ficha.id })

  for (const id of [...ids, ficha.id]) await rpc('fidelidade_conta', { p_cliente: id })
  return { outras: ids, app: { clientId: ficha.id, authId: criado.user.id, email: c.email, senha, nome: c.nome } }
}

async function agenda(unidade, admin, proc, cls) {
  // Os próximos dias úteis (o sábado entra com a manhã).
  const diasUteis = []
  for (let n = 1; diasUteis.length < 5; n++) { const d = somaDias(HOJE, n); if (diaDaSemana(d) !== 0) diasUteis.push(d) }
  const marcar = [
    [cls.outras[0], 'limpeza', diasUteis[0], '09:00', 'CONFIRMED', 0],
    [cls.outras[1], 'toxina', diasUteis[0], '10:30', 'CONFIRMED', 0],
    [cls.outras[2], 'drenagem', diasUteis[0], '11:30', 'SCHEDULED', 1],
    [cls.outras[3], 'peeling', diasUteis[1], '09:30', 'SCHEDULED', 0],
    [cls.outras[4], 'labial', diasUteis[1], '14:00', 'SCHEDULED', 0],
    [cls.app.clientId, 'limpeza', diasUteis[2], '15:00', 'CONFIRMED', 0],
    [cls.outras[5], 'avaliacao', diasUteis[3], '10:00', 'SCHEDULED', 1],
    [cls.outras[6], 'drenagem', diasUteis[4], '09:00', 'SCHEDULED', 1],
  ]
  for (const [cliente, k, dia, hora, status, sala] of marcar) {
    // O sábado fecha às 13h: o que cairia depois vai para a manhã.
    const h = diaDaSemana(dia) === 6 && hora >= '12:00' ? '09:00' : hora
    const p = proc[k]
    const a = await um(db.from('appointments').insert({
      branch_id: unidade.id, client_id: cliente, procedure_id: p.id, professional_id: admin.userId, room_id: unidade.salas[sala],
      scheduled_at: iso(dia, h), duration_min: p.dur, price: p.preco, status, source: 'INTERNAL', created_by_id: admin.userId,
      sem_preferencia: false, ...(status === 'CONFIRMED' ? { confirmed_at: new Date().toISOString() } : {}),
    }).select('id').single(), 'agendar')
    await um(db.from('appointment_history').insert({
      appointment_id: a.id, changed_by_id: admin.userId, changed_by_name: admin.nome, action: 'CREATED', description: 'Agendamento criado',
    }), 'histórico do agendamento')
  }
  return marcar.length
}

// ─── 4. Os logins: confere que entram e grava fora do repositório ───────────
async function credenciais(rede, unidade, admin, cliente) {
  const login = createClient(url, anon, { auth: { persistSession: false } })
  const falhas = []
  for (const l of [admin, cliente]) {
    const { data, error } = await login.auth.signInWithPassword({ email: l.email, password: l.senha })
    if (error || !data?.session) falhas.push(`${l.email}: ${error?.message ?? 'sem sessão'}`)
    else await login.auth.signOut()
  }
  const texto = [
    '# Clínica Demonstração: os logins da revisão das lojas', '',
    'https://app.bellarisos.com', '',
    `Rede fictícia criada em ${HOJE} para o revisor da Google Play e da App Store (o Heitor, 03/12: "cria ai uma rede de revisão").`,
    `Rede ${rede.tenantId}, unidade ${UNIDADE.nome} (/${unidade.slug}). Plano ${rede.plano}, em cortesia. Tudo inventado.`,
    'Não apagar nem trocar as senhas: a loja entra de novo a cada atualização do app.', '',
    '| Login | O que abre | E-mail | Senha |', '|---|---|---|---|',
    `| ${admin.nome} | Equipe, cargo Admin da rede (atende na unidade) | ${admin.email} | \`${admin.senha}\` |`,
    `| ${cliente.nome} | App da cliente (https://app.bellarisos.com/${unidade.slug}/cliente) | ${cliente.email} | \`${cliente.senha}\` |`, '',
  ].join('\n')
  fs.mkdirSync(path.dirname(ARQ_CREDENCIAIS), { recursive: true })
  fs.writeFileSync(ARQ_CREDENCIAIS, texto)
  return falhas
}

async function main() {
  console.log(`Projeto ${PROJETO}; hoje ${HOJE}.`)
  const rede = await criarRede()
  console.log(`✔ rede ${rede.tenantId} (plano ${rede.plano}, em cortesia)`)
  const unidade = await estrutura(rede.tenantId, rede.admin)
  console.log(`✔ unidade /${unidade.slug}`)
  const proc = await catalogo(rede.tenantId, rede.admin)
  console.log(`✔ ${Object.keys(proc).length} procedimentos`)
  const cls = await clientes(rede.tenantId, unidade)
  console.log(`✔ ${cls.outras.length + 1} clientes, uma com o app`)
  console.log(`✔ ${await agenda(unidade, rede.admin, proc, cls)} agendamentos`)
  const falhas = await credenciais(rede, unidade, rede.admin, cls.app)
  console.log(`✔ logins gravados em ${ARQ_CREDENCIAIS}`)
  if (falhas.length) { console.log('✖ não entraram:', falhas.join('; ')); process.exit(1) }
  console.log('✔ os dois logins entram')
}
main().catch(e => { console.error('✖', e.message); process.exit(1) })

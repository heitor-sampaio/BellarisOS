#!/usr/bin/env node
/**
 * A REDE DE DEMONSTRAÇÃO do marketing (2026-12-01).
 *
 * O Heitor, 01/12: "Tenho um time de marketing que vai fazer o mkt, preciso que
 * crie uma conta no sistema pra eles, com bastante dados ficticios, varios
 * usuarios, clientes, procedimentos, tudo, como se fosse uma clinica real."
 *
 * Cria a "Clínica Aurora" (duas unidades, Aurora Jardins e Aurora Moema) com
 * seis meses de operação inventada e a agenda das próximas duas semanas. Tudo é
 * fictício (nomes, telefones fora de uso, e-mails @demo.bellarisos.com); nada
 * vem de cliente de verdade de rede nenhuma.
 *
 * Caminho de cada coisa: o mesmo do app.
 *  - A rede nasce como no `semearRede` (cargos-modelo, categorias, origens e a
 *    maquininha pelos gatilhos), com o plano mais completo e a mensalidade em
 *    CORTESIA pelo `assinatura_condicao_definir` (nada no Asaas, nada cobrado).
 *  - Concluir, receber, vender pacote, pré-pago e produto, dar entrada no
 *    estoque, regras e fechamento de comissão, avaliação, resgate de pontos e
 *    aplicação de injetáveis vão pelas FUNÇÕES do banco que as telas chamam.
 *  - As funções gravam `now()`: logo depois de cada uma, o script leva as datas
 *    das linhas que ela criou para o dia em que aquilo "aconteceu". A auditoria
 *    (`auditoria`) não é tocada: lá tudo aparece com a data em que o script rodou.
 *
 * Os logins (equipe e quatro clientes) têm senha forte e aleatória, sem a marca
 * de senha provisória, e vão SÓ para o arquivo de `--credenciais`.
 *
 * Uso (de apps/web):
 *   node scripts/rede-de-demonstracao.mjs --credenciais <arquivo.md>
 *   node scripts/rede-de-demonstracao.mjs --simular            (só o plano, sem gravar)
 *   node scripts/rede-de-demonstracao.mjs --credenciais <arq> --continuar   (retoma do estado)
 * Recusa rodar se a rede já existe (a menos que seja a retomada desta mesma).
 */
import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(aqui, '..', '.env.local'), quiet: true })

const args = process.argv.slice(2)
const SIMULAR = args.includes('--simular')
const CONTINUAR = args.includes('--continuar')
// O banco de testes LOCAL em vez da produção (as mídias do marketing, 01/12):
// `node scripts/com-banco-local.mjs node scripts/rede-de-demonstracao.mjs --local --credenciais <arq>`.
const LOCAL = args.includes('--local')
const iCred = args.indexOf('--credenciais')
const ARQ_CREDENCIAIS = iCred >= 0 ? path.resolve(args[iCred + 1] ?? '') : null
const iAte = args.indexOf('--ate')
const PARAR_EM = iAte >= 0 ? Number(args[iAte + 1]) : Infinity // nº de eventos da história (para testar)
if (!SIMULAR && !ARQ_CREDENCIAIS) {
  console.error('Diga onde gravar os logins: --credenciais <arquivo.md> (fora do repositório).')
  process.exit(1)
}
const ARQ_ESTADO = ARQ_CREDENCIAIS ? `${ARQ_CREDENCIAIS}.estado.json` : null

// ─── O banco: só o projeto de produção, conferido pelo id na URL ────────────
const PROJETO = 'tagetlgivjbwhfscofjs'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!SIMULAR) {
  if (!url || !chave || !anon) {
    console.error('Faltam NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY em apps/web/.env.local.')
    process.exit(1)
  }
  if (LOCAL) {
    // `--local`: o banco de testes da máquina (scripts/com-banco-local.mjs), e só ele.
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
      console.error('--local: o Supabase do ambiente não é local (127.0.0.1 ou localhost). Nada foi gravado.')
      process.exit(1)
    }
  } else if (!new RegExp(`^https://${PROJETO}\\.supabase\\.co/?$`).test(url)) {
    console.error(`O .env.local não aponta para o projeto ${PROJETO}. Nada foi gravado.`)
    process.exit(1)
  }
}
const db = SIMULAR ? null : createClient(url, chave, { auth: { persistSession: false } })

// ─── Utilitários ────────────────────────────────────────────────────────────
function falhou(oQue, error) {
  throw new Error(`${oQue}: ${error?.message ?? JSON.stringify(error)}${error?.details ? ` (${error.details})` : ''}`)
}
// Os gatilhos de "sinal" tocam uma linha por rede: duas gravações ao mesmo
// tempo às vezes se travam (40P01). A transação inteira volta, e repetir é seguro.
const travou = e => e && (e.code === '40P01' || /deadlock detected|could not serialize/i.test(e.message ?? ''))
const espera = ms => new Promise(r => setTimeout(r, ms))
async function um(consulta, oQue, refazer) {
  for (let t = 0; ; t++) {
    const { data, error } = await (t === 0 ? consulta : (refazer ?? (() => consulta))())
    if (!error) return data
    if (travou(error) && t < 6) { await espera(150 * (t + 1) + Math.random() * 200); continue }
    falhou(oQue, error)
  }
}
const rpc = (nome, p) => um(db.rpc(nome, p), nome, () => db.rpc(nome, p))

/** Fila de gravações que não seguram a história (as datas para trás). */
class Fila {
  constructor(n) { this.n = n; this.ativos = 0; this.espera = []; this.erros = []; this.vazios = [] }
  add(fn) {
    return new Promise(res => {
      const rodar = async () => {
        this.ativos++
        try { await fn() } catch (e) { this.erros.push(e.message); if (this.erros.length < 6) console.error('  [fila]', e.message) }
        this.ativos--
        res()
        const prox = this.espera.shift()
        if (prox) prox()
        else if (!this.ativos) { this.vazios.splice(0).forEach(r => r()) }
      }
      if (this.ativos < this.n) rodar(); else this.espera.push(rodar)
    })
  }
  vazia() { return (!this.ativos && !this.espera.length) ? Promise.resolve() : new Promise(r => this.vazios.push(r)) }
}
const fila = new Fila(10)

// PRNG com semente: o plano sai igual a cada rodada (a retomada depende disso).
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
let rnd = mulberry32(20261201)
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1))
const pick = arr => arr[Math.floor(rnd() * arr.length)]
const chance = p => rnd() < p
function wpick(pares) {
  const total = pares.reduce((s, [, w]) => s + w, 0)
  let r = rnd() * total
  for (const [v, w] of pares) { r -= w; if (r <= 0) return v }
  return pares[pares.length - 1][0]
}
const r2 = v => Math.round(v * 100) / 100

function senhaForte() {
  // 16 caracteres sem ambiguidade + um de cada classe.
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const b = randomBytes(16)
  let s = ''
  for (let i = 0; i < 16; i++) s += letras[b[i] % letras.length]
  return `${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 16)}#${(b[0] % 9) + 1}`
}

/** CPF válido (os dígitos verificadores certos) a partir de nove dígitos. */
function cpf(base9) {
  const d = String(base9).padStart(9, '0').split('').map(Number)
  const dv = n => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  d.push(dv(9)); d.push(dv(10))
  return d.join('')
}
/** CNPJ válido a partir de doze dígitos. */
function cnpj(base12) {
  const d = String(base12).padStart(12, '0').split('').map(Number)
  const calc = pesos => { const s = d.reduce((a, x, i) => a + x * pesos[i], 0); const r = s % 11; return r < 2 ? 0 : 11 - r }
  d.push(calc([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  d.push(calc([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  return d.join('')
}
/** Celular fora de uso: 11 9 0xxx-xxxx (a faixa "90" não é distribuída). */
const telefone = n => `5511990${String(n).padStart(6, '0')}`
const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const DOMINIO = 'demo.bellarisos.com'

// ─── Datas (Brasília, -03:00, sem horário de verão) ─────────────────────────
// "Agora" fica congelado no estado: a retomada refaz o MESMO plano.
const AGORA = (() => {
  try { if (CONTINUAR && ARQ_ESTADO && fs.existsSync(ARQ_ESTADO)) { const e = JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8')); if (e.agora) return new Date(e.agora) } } catch { /* sem estado */ }
  return new Date()
})()
const ymdSP = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const HOJE = ymdSP(AGORA)
const minutosAgoraSP = (() => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(AGORA).split(':').map(Number); return h * 60 + m })()
function somaDias(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10) }
function diaDaSemana(ymd) { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() }
const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const iso = (ymd, min) => new Date(`${ymd}T${hhmm(min)}:00-03:00`).toISOString()
const maisMin = (isoStr, n) => new Date(new Date(isoStr).getTime() + n * 60_000).toISOString()
const maisDias = (isoStr, n) => new Date(new Date(isoStr).getTime() + n * 86_400_000).toISOString()
const mesRef = isoStr => ymdSP(new Date(isoStr)).slice(0, 7)
const meioDia = ymd => `${ymd}T12:00:00-03:00`
function maisMeses(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, Math.min(d, 28))); return t.toISOString().slice(0, 10) }

const INICIO = '2026-06-01'          // seis meses de história
const FIM_AGENDA = somaDias(HOJE, 14) // e duas semanas de agenda
const NASCEU_EM = '2026-05-20T10:00:00-03:00'

// ─── O conteúdo ─────────────────────────────────────────────────────────────
const REDE = { nome: 'Clínica Aurora', documento: cnpj(482193650001), telefone: telefone(1000) }

const HORARIO = (dias, de, ate, almoco) => ({
  dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), dias.includes(d)
    ? (almoco ? [{ de, ate: almoco[0] }, { de: almoco[1], ate }] : [{ de, ate }]) : []])),
})
function horarioComSabado(semana, sabado) {
  const h = semana
  h.dias['6'] = sabado ? [{ de: sabado[0], ate: sabado[1] }] : []
  return h
}

const UNIDADES = {
  J: {
    nome: 'Aurora Jardins', base: 'aurora-jardins', documento: cnpj(482193650002), email: `jardins@${DOMINIO}`,
    telefone: telefone(1001), endereco: 'Alameda Lorena, 1480, conjunto 32', cidade: 'São Paulo', uf: 'SP', cep: '01424-002',
    horario: horarioComSabado(HORARIO([1, 2, 3, 4, 5], '09:00', '20:00'), ['09:00', '15:00']),
    salas: ['Sala Injetáveis', 'Sala Facial', 'Sala Corporal', 'Sala Laser'],
  },
  M: {
    nome: 'Aurora Moema', base: 'aurora-moema', documento: cnpj(482193650003), email: `moema@${DOMINIO}`,
    telefone: telefone(1002), endereco: 'Avenida Ibirapuera, 2915, sala 41', cidade: 'São Paulo', uf: 'SP', cep: '04029-200',
    horario: horarioComSabado(HORARIO([1, 2, 3, 4, 5], '09:00', '19:00'), ['09:00', '14:00']),
    salas: ['Sala 1', 'Sala 2', 'Sala 3'],
  },
}

// Quem atende: em que unidade em cada dia da semana, das quantas às quantas.
// (dia da semana → [unidade, de, até]); o horário pessoal sai disto.
const EQUIPE = [
  { k: 'helena', nome: 'Helena Duarte', email: 'helena.duarte', cargo: 'NETWORK_ADMIN', unidades: null },
  { k: 'renata', nome: 'Renata Moraes', email: 'renata.moraes', cargo: 'BRANCH_ADMIN', unidades: ['J'] },
  { k: 'paula', nome: 'Paula Vasconcelos', email: 'paula.vasconcelos', cargo: 'BRANCH_ADMIN', unidades: ['M'] },
  { k: 'bruna', nome: 'Bruna Lopes', email: 'bruna.lopes', cargo: 'RECEPTIONIST', unidades: ['J'] },
  { k: 'larissa', nome: 'Larissa Teixeira', email: 'larissa.teixeira', cargo: 'RECEPTIONIST', unidades: ['M'] },
  { k: 'marcos', nome: 'Marcos Albuquerque', email: 'marcos.albuquerque', cargo: 'FINANCIAL', unidades: null },
  {
    k: 'ana', nome: 'Dra. Ana Lima', email: 'ana.lima', cargo: 'PROFESSIONAL', unidades: ['J', 'M'], atende: ['J', 'M'],
    turnos: { 2: ['J', 14 * 60, 19 * 60], 3: ['M', 14 * 60, 19 * 60], 4: ['J', 14 * 60, 19 * 60], 6: ['J', 9 * 60, 13 * 60] },
    sala: { J: 'Sala Injetáveis', M: 'Sala 1' }, comissao: { padrao: 30, excecoes: { bioestimulador: 25, fios: 25 } },
    mix: [['toxina', 30], ['toxinaFull', 14], ['labial', 15], ['olheiras', 8], ['rino', 5], ['bioestimulador', 12], ['skinbooster', 8], ['fios', 4], ['avaliacao', 4]],
  },
  {
    k: 'bianca', nome: 'Dra. Bianca Rocha', email: 'bianca.rocha', cargo: 'PROFESSIONAL', unidades: ['J'], atende: ['J'],
    turnos: { 1: ['J', 10 * 60, 17 * 60], 3: ['J', 10 * 60, 17 * 60], 5: ['J', 10 * 60, 17 * 60] },
    sala: { J: 'Sala Injetáveis' }, comissao: { padrao: 30, excecoes: { laserFrac: 20 } },
    mix: [['toxina', 16], ['labial', 9], ['skinbooster', 10], ['peelingQuim', 15], ['microagulhamento', 15], ['laserFrac', 12], ['capilar', 10], ['bioestimulador', 6], ['avaliacao', 4]],
  },
  {
    k: 'camila', nome: 'Camila Souza', email: 'camila.souza', cargo: 'PROFESSIONAL', unidades: ['J'], atende: ['J'],
    turnos: { 1: ['J', 9 * 60, 15 * 60], 2: ['J', 9 * 60, 15 * 60], 3: ['J', 12 * 60, 19 * 60], 4: ['J', 9 * 60, 15 * 60], 5: ['J', 12 * 60, 19 * 60], 6: ['J', 9 * 60, 14 * 60] },
    sala: { J: 'Sala Facial' }, salaPorCategoria: { Corpo: 'Sala Corporal', Massagem: 'Sala Corporal', 'Drenagem linfática': 'Sala Corporal', Laser: 'Sala Laser' },
    comissao: { padrao: 35, excecoes: { depAxila: 20, depPernas: 20 } },
    mix: [['limpeza', 25], ['hidratacao', 14], ['peelingDiamante', 12], ['depAxila', 9], ['depPernas', 10], ['drenagem', 12], ['massagem', 8], ['radioCorp', 8]],
  },
  {
    k: 'juliana', nome: 'Juliana Prado', email: 'juliana.prado', cargo: 'PROFESSIONAL', unidades: ['M'], atende: ['M'],
    turnos: { 2: ['M', 9 * 60, 15 * 60], 3: ['M', 9 * 60, 13 * 60], 4: ['M', 12 * 60, 18 * 60], 5: ['M', 9 * 60, 15 * 60], 6: ['M', 9 * 60, 14 * 60] },
    sala: { M: 'Sala 2' }, comissao: { padrao: 35, excecoes: { depAxila: 20, depPernas: 20 } },
    mix: [['limpeza', 25], ['hidratacao', 14], ['peelingDiamante', 12], ['depAxila', 9], ['depPernas', 12], ['peelingQuim', 7], ['drenagem', 10], ['massagem', 8]],
  },
  {
    k: 'fernanda', nome: 'Fernanda Alves', email: 'fernanda.alves', cargo: 'PROFESSIONAL', unidades: ['M'], atende: ['M'],
    turnos: { 1: ['M', 10 * 60, 16 * 60], 2: ['M', 13 * 60, 19 * 60], 4: ['M', 10 * 60, 16 * 60], 5: ['M', 13 * 60, 19 * 60] },
    sala: { M: 'Sala 3' }, comissao: { padrao: 35, excecoes: { crio: 20 } },
    mix: [['drenagem', 30], ['massagem', 18], ['radioCorp', 20], ['crio', 14], ['radioFacial', 12], ['avaliacao', 4]],
  },
]
const QUEM_ATENDE = EQUIPE.filter(p => p.turnos)

// Os produtos: insumos e revenda. `upp` = quanto a embalagem rende na medida de consumo.
const FORNECEDORES = ['Vitta Med Distribuidora', 'DermaSul Suprimentos', 'BioEstética Insumos', 'Lumina Cosméticos']
const PRODUTOS = [
  { k: 'toxina', nome: 'Toxina botulínica 100 U', cat: 'Injetáveis', unit: 'frasco', consumo: 'U', upp: 100, custo: 980, min: 2, alvo: 6, marca: 'Neurotox', forn: 0 },
  { k: 'ah', nome: 'Ácido hialurônico 1 ml', cat: 'Injetáveis', unit: 'seringa', custo: 520, min: 3, alvo: 10, marca: 'HialuPrime', forn: 0 },
  { k: 'skin', nome: 'Skinbooster 1 ml', cat: 'Injetáveis', unit: 'seringa', custo: 360, min: 2, alvo: 6, marca: 'HialuPrime', forn: 0 },
  { k: 'bio', nome: 'Bioestimulador de colágeno', cat: 'Injetáveis', unit: 'frasco', custo: 940, min: 2, alvo: 5, marca: 'Collagenia', forn: 0 },
  { k: 'fios', nome: 'Fios de PDO (caixa com 10)', cat: 'Injetáveis', unit: 'cx', consumo: 'un', upp: 10, custo: 620, min: 1, alvo: 3, marca: 'Fiolift', forn: 2 },
  { k: 'mascara', nome: 'Máscara calmante 500 g', cat: 'Facial', unit: 'pote', consumo: 'g', upp: 500, custo: 128, min: 1, alvo: 3, marca: 'DermaCare', forn: 1 },
  { k: 'esfoliante', nome: 'Esfoliante enzimático 200 ml', cat: 'Facial', unit: 'frasco', consumo: 'ml', upp: 200, custo: 89, min: 1, alvo: 4, marca: 'DermaCare', forn: 1 },
  { k: 'acido', nome: 'Solução para peeling 30 ml', cat: 'Facial', unit: 'frasco', consumo: 'ml', upp: 30, custo: 145, min: 1, alvo: 4, marca: 'Aurum Skin', forn: 1 },
  { k: 'ponteira', nome: 'Ponteira de microagulhamento', cat: 'Descartáveis', unit: 'un', custo: 48, min: 5, alvo: 20, marca: 'BioEstética', forn: 2 },
  { k: 'oleo', nome: 'Óleo de massagem 1 L', cat: 'Corporal', unit: 'frasco', consumo: 'ml', upp: 1000, custo: 72, min: 1, alvo: 4, marca: 'Corpo Leve', forn: 3 },
  { k: 'creme', nome: 'Creme redutor 1 kg', cat: 'Corporal', unit: 'pote', consumo: 'g', upp: 1000, custo: 165, min: 1, alvo: 3, marca: 'Corpo Leve', forn: 3 },
  { k: 'gel', nome: 'Gel condutor 1 L', cat: 'Corporal', unit: 'frasco', consumo: 'ml', upp: 1000, custo: 38, min: 2, alvo: 6, marca: 'BioEstética', forn: 2 },
  { k: 'manta', nome: 'Manta anticongelante', cat: 'Corporal', unit: 'un', custo: 62, min: 4, alvo: 12, marca: 'BioEstética', forn: 2 },
  { k: 'ampola', nome: 'Ampola capilar', cat: 'Tricologia', unit: 'ampola', custo: 39, min: 4, alvo: 12, marca: 'Aurum Skin', forn: 1 },
  // Revenda
  { k: 'protetor', nome: 'Protetor solar FPS 50', cat: 'Dermocosméticos', unit: 'un', custo: 54, venda: 119, min: 4, alvo: 14, marca: 'Aurum Skin', forn: 3, revenda: true },
  { k: 'serum', nome: 'Sérum vitamina C', cat: 'Dermocosméticos', unit: 'un', custo: 72, venda: 159, min: 3, alvo: 10, marca: 'Aurum Skin', forn: 3, revenda: true },
  { k: 'hidratante', nome: 'Hidratante facial', cat: 'Dermocosméticos', unit: 'un', custo: 46, venda: 99, min: 3, alvo: 10, marca: 'DermaCare', forn: 1, revenda: true },
  { k: 'sabonete', nome: 'Sabonete facial', cat: 'Dermocosméticos', unit: 'un', custo: 24, venda: 59, min: 4, alvo: 12, marca: 'DermaCare', forn: 1, revenda: true },
]
const PRODUTO = Object.fromEntries(PRODUTOS.map(p => [p.k, p]))

// Os procedimentos: [chave, nome, categoria, minutos, preço, insumos {produto: quantidade}, aparece no app]
const PROCEDIMENTOS = [
  ['avaliacao', 'Avaliação estética', 'Avaliação', 30, 0, {}, true, 'Consulta para entender a queixa e montar o plano.'],
  ['toxina', 'Toxina botulínica (3 regiões)', 'Toxina botulínica', 45, 1290, { toxina: 50 }, false, 'Testa, glabela e pés de galinha.'],
  ['toxinaFull', 'Toxina botulínica (full face)', 'Toxina botulínica', 60, 1790, { toxina: 80 }, false, 'Terço superior, nariz, mento e pescoço.'],
  ['labial', 'Preenchimento labial', 'Preenchimento', 60, 1590, { ah: 1 }, false, 'Contorno e volume com ácido hialurônico.'],
  ['olheiras', 'Preenchimento de olheiras', 'Preenchimento', 60, 1690, { ah: 1 }, false, null],
  ['rino', 'Rinomodelação', 'Preenchimento', 60, 1890, { ah: 1 }, false, null],
  ['bioestimulador', 'Bioestimulador de colágeno', 'Bioestimuladores', 60, 2290, { bio: 1 }, false, 'Firmeza e qualidade da pele.'],
  ['skinbooster', 'Skinbooster', 'Bioestimuladores', 45, 1150, { skin: 1 }, false, null],
  ['fios', 'Fios de PDO (sustentação)', 'Fios', 90, 2590, { fios: 8 }, false, null],
  ['limpeza', 'Limpeza de pele profunda', 'Limpeza de pele', 90, 230, { mascara: 20, esfoliante: 10 }, true, 'Higienização, extração e máscara calmante.'],
  ['hidratacao', 'Hidratação facial', 'Limpeza de pele', 50, 190, { mascara: 25 }, true, null],
  ['peelingDiamante', 'Peeling de diamante', 'Peeling', 40, 180, {}, true, null],
  ['peelingQuim', 'Peeling químico', 'Peeling', 45, 390, { acido: 3 }, true, null],
  ['microagulhamento', 'Microagulhamento com drug delivery', 'Microagulhamento', 60, 690, { ponteira: 1 }, false, null],
  ['laserFrac', 'Laser fracionado (rejuvenescimento)', 'Laser', 45, 980, { gel: 20 }, false, null],
  ['depAxila', 'Depilação a laser (axilas)', 'Laser', 20, 150, { gel: 15 }, true, null],
  ['depPernas', 'Depilação a laser (pernas inteiras)', 'Laser', 50, 420, { gel: 60 }, true, null],
  ['drenagem', 'Drenagem linfática', 'Drenagem linfática', 60, 180, { oleo: 30 }, true, 'Método manual, corpo inteiro.'],
  ['massagem', 'Massagem modeladora', 'Massagem', 60, 210, { creme: 40 }, true, null],
  ['radioCorp', 'Radiofrequência corporal', 'Corpo', 50, 290, { gel: 50 }, true, null],
  ['radioFacial', 'Radiofrequência facial', 'Corpo', 40, 260, { gel: 20 }, true, null],
  ['crio', 'Criolipólise', 'Corpo', 60, 890, { manta: 1 }, false, null],
  ['capilar', 'Intradermoterapia capilar', 'Tricologia', 40, 450, { ampola: 1 }, false, null],
]
const PROC = Object.fromEntries(PROCEDIMENTOS.map(([k, nome, cat, dur, preco, insumos, app, desc]) => [k, { k, nome, cat, dur, preco, insumos, app, desc }]))

const PACOTES = [
  { k: 'drenagem10', nome: 'Drenagem linfática: 10 sessões', preco: 1490, validade: 180, itens: { drenagem: 10 }, intervalo: 7 },
  { k: 'limpeza4', nome: 'Limpeza de pele: 4 sessões', preco: 790, validade: 240, itens: { limpeza: 4 }, intervalo: 30 },
  { k: 'pernas6', nome: 'Depilação a laser pernas: 6 sessões', preco: 2090, validade: 365, itens: { depPernas: 6 }, intervalo: 35 },
  { k: 'rejuv', nome: 'Protocolo rejuvenescimento', preco: 2390, validade: 180, itens: { microagulhamento: 3, peelingQuim: 2 }, intervalo: 21 },
  { k: 'corpo', nome: 'Corpo em forma: 12 sessões', preco: 2490, validade: 180, itens: { radioCorp: 6, massagem: 6 }, intervalo: 7 },
]
// Quem vende e executa cada pacote, e onde.
const PACOTE_DE = { drenagem10: ['fernanda', 'camila'], limpeza4: ['camila', 'juliana'], pernas6: ['camila', 'juliana'], rejuv: ['bianca'], corpo: ['fernanda', 'camila'] }

const TAGS = ['VIP', 'Noiva', 'Pós-operatório', 'Prefere WhatsApp', 'Influenciadora', 'Pele sensível']

const FERIADOS = ['2026-06-04', '2026-07-09', '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-20', '2026-12-25', '2027-01-01']
const AUSENCIAS = [
  { quem: 'camila', de: '2026-09-14', ate: '2026-09-19', motivo: 'Férias' },
  { quem: 'fernanda', de: '2026-07-20', ate: '2026-07-25', motivo: 'Férias' },
  { quem: 'bianca', de: somaDias(HOJE, 10), ate: somaDias(HOJE, 10), motivo: 'Congresso de dermatologia estética' },
]

const NOMES_F = ['Mariana', 'Beatriz', 'Gabriela', 'Juliana', 'Fernanda', 'Larissa', 'Camila', 'Amanda', 'Letícia', 'Patrícia', 'Aline', 'Vanessa', 'Carolina', 'Renata', 'Tatiane', 'Priscila', 'Natália', 'Isabela', 'Luíza', 'Rafaela', 'Bruna', 'Débora', 'Cristina', 'Daniela', 'Viviane', 'Simone', 'Adriana', 'Sabrina', 'Lorena', 'Helena', 'Alice', 'Laura', 'Valentina', 'Manuela', 'Sofia', 'Cecília', 'Eduarda', 'Marina', 'Clara', 'Lívia', 'Yasmin', 'Raquel', 'Paula', 'Elaine', 'Silvia', 'Mônica', 'Regina', 'Flávia', 'Giovana', 'Bianca']
const NOMES_M = ['Rafael', 'Lucas', 'Gustavo', 'Thiago', 'Felipe', 'Rodrigo', 'Bruno', 'Eduardo', 'André', 'Marcelo', 'Ricardo', 'Diego']
const SOBRENOMES = ['Almeida', 'Andrade', 'Barbosa', 'Barros', 'Batista', 'Borges', 'Campos', 'Cardoso', 'Carvalho', 'Castro', 'Correia', 'Cunha', 'Dias', 'Duarte', 'Farias', 'Fernandes', 'Ferreira', 'Freitas', 'Gomes', 'Gonçalves', 'Lima', 'Lopes', 'Macedo', 'Machado', 'Martins', 'Medeiros', 'Melo', 'Mendes', 'Miranda', 'Monteiro', 'Moreira', 'Nogueira', 'Nunes', 'Oliveira', 'Pereira', 'Pinheiro', 'Pinto', 'Ramos', 'Reis', 'Ribeiro', 'Rocha', 'Rodrigues', 'Sampaio', 'Santana', 'Santos', 'Siqueira', 'Soares', 'Teixeira', 'Vieira', 'Xavier']
const BAIRROS = { J: ['Jardim Paulista', 'Jardim América', 'Cerqueira César', 'Pinheiros', 'Itaim Bibi', 'Consolação', 'Vila Nova Conceição'], M: ['Moema', 'Vila Mariana', 'Campo Belo', 'Brooklin', 'Indianópolis', 'Saúde', 'Vila Clementino'] }
const RUAS = ['Rua das Acácias', 'Rua dos Ipês', 'Rua das Magnólias', 'Alameda dos Jacarandás', 'Rua das Hortênsias', 'Rua dos Girassóis', 'Rua das Orquídeas', 'Alameda das Camélias', 'Rua dos Lírios', 'Rua das Gardênias']

const NOTAS = {
  Avaliação: ['Avaliação facial completa. Queixa principal: linhas de expressão e flacidez leve. Plano discutido com a cliente.', 'Avaliação corporal. Queixa de gordura localizada em abdome e flancos. Indicado protocolo combinado.', 'Avaliação de pele: oleosidade em zona T e manchas leves. Orientado uso diário de protetor solar.'],
  'Toxina botulínica': ['Aplicação em terço superior conforme planejamento. Sem intercorrências. Orientada a não deitar por 4 horas.', 'Aplicação conforme mapa. Retorno em 15 dias para avaliar o resultado.', 'Pontos aplicados conforme planejamento, boa tolerância. Cliente orientada sobre cuidados pós.'],
  Preenchimento: ['Preenchimento com ácido hialurônico, técnica com cânula. Edema leve esperado. Compressa fria orientada.', 'Aplicação conforme planejamento, resultado natural. Retorno em 30 dias.'],
  Bioestimuladores: ['Bioestimulador aplicado em terço médio e inferior. Massagem orientada por 5 dias.', 'Sessão realizada sem intercorrências. Próxima sessão em 60 dias.'],
  Fios: ['Fios de PDO para sustentação de terço médio. Analgesia tópica. Orientada a evitar movimentos amplos por 7 dias.'],
  'Limpeza de pele': ['Higienização, esfoliação, extração e máscara calmante. Pele reagiu bem.', 'Procedimento realizado. Comedões em zona T. Orientada sobre rotina de cuidados em casa.'],
  Peeling: ['Peeling realizado, leve eritema ao final. Orientado uso de protetor solar e evitar sol por 7 dias.', 'Sessão sem intercorrências. Descamação leve esperada nos próximos dias.'],
  Microagulhamento: ['Microagulhamento com drug delivery. Profundidade 1,0 mm. Eritema esperado por 24 horas.'],
  Laser: ['Sessão de laser com parâmetros conforme fototipo. Sem intercorrências.', 'Disparos realizados conforme protocolo. Orientada a evitar exposição solar.'],
  'Drenagem linfática': ['Drenagem corporal completa. Cliente relata melhora do inchaço.', 'Sessão realizada. Retenção em membros inferiores diminuindo.'],
  Massagem: ['Massagem modeladora em abdome e flancos. Boa tolerância.'],
  Corpo: ['Sessão realizada conforme protocolo. Temperatura e tempo dentro do padrão.', 'Procedimento sem intercorrências. Próxima sessão agendada.'],
  Tricologia: ['Intradermoterapia capilar em região frontal e vértex. Sem intercorrências.'],
}
const COMENTARIOS = ['Atendimento impecável, amei o resultado!', 'Equipe muito atenciosa. Voltarei com certeza.', 'Ambiente lindo e muito limpo.', 'Resultado natural, exatamente como eu queria.', 'Super pontual e cuidadosa.', 'Gostei muito, só achei a espera um pouco longa.', 'Profissional excelente, explicou tudo com calma.', 'Minha pele nunca esteve tão bonita.']
const MOTIVOS_CANCELAMENTO = ['Imprevisto no trabalho', 'Cliente doente', 'Viagem', 'Remarcou para outra data', 'Problema com transporte']

// ─── O estado (a retomada) ──────────────────────────────────────────────────
let estado = { fases: {}, cursores: {}, pacotes: {} }
function salvarEstado() { if (ARQ_ESTADO) fs.writeFileSync(ARQ_ESTADO, JSON.stringify(estado, null, 1)) }
function fase(nome) { return !!estado.fases[nome] }
function feita(nome) { estado.fases[nome] = true; salvarEstado(); console.log(`✔ ${nome}`) }

// ─── 1. A rede ──────────────────────────────────────────────────────────────
async function criarRede() {
  const helena = EQUIPE[0]
  const email = `${helena.email}@${DOMINIO}`
  const ja = await um(db.from('users').select('id').ilike('email', email).limit(1), 'conferir o e-mail')
  const jaRede = await um(db.from('tenants').select('id').eq('name', REDE.nome).ilike('email', email).limit(1), 'conferir a rede')
  if (ja?.length || jaRede?.length) throw new Error('A rede de demonstração já existe. Nada foi gravado.')

  const senha = senhaForte()
  const { data: criado, error: eAuth } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { name: helena.nome } })
  if (eAuth || !criado?.user) falhou('criar o login da Admin da rede', eAuth)
  const authId = criado.user.id
  estado.equipe = { helena: { authId, email, senha, nome: helena.nome } }
  salvarEstado()

  // semearRede: a rede, o cargo de sistema, o membro, as claims e o contrato padrão.
  const slug = `clinica-aurora-${authId.slice(0, 6)}`
  const fimDoTeste = `${somaDias(HOJE, 14)}T23:59:59-03:00`
  const tenant = await um(db.from('tenants').insert({
    name: REDE.nome, slug, email, document: REDE.documento, phone: REDE.telefone,
    plan_status: 'trial', trial_ends_at: fimDoTeste, created_at: NASCEU_EM,
  }).select('id').single(), 'criar a rede')
  estado.tenantId = tenant.id
  salvarEstado()
  const cargo = await um(db.from('tenant_roles').select('id').eq('tenant_id', tenant.id).eq('key', 'NETWORK_ADMIN').single(), 'cargo de administrador')
  const membro = await um(db.from('users').insert({
    auth_id: authId, tenant_id: tenant.id, branch_id: null, name: helena.nome, email, role_id: cargo.id, created_at: NASCEU_EM,
    phone: telefone(2000),
  }).select('id').single(), 'criar a Admin da rede')
  estado.equipe.helena.userId = membro.id
  estado.equipe.helena.roleId = cargo.id
  await rpc('set_user_claims', { p_auth_id: authId, p_tenant_id: tenant.id, p_branch_id: null, p_role_id: cargo.id })
  await rpc('documentos_modelos_padrao', { p_tenant: tenant.id })

  // O plano mais completo, como o "Nova rede" do sistema grava, e a mensalidade em cortesia.
  const planos = await um(db.from('platform_plans').select('id, nome, valor_centavos, recursos').eq('ativo', true).order('valor_centavos', { ascending: false }), 'ler os planos')
  const plano = planos[0]
  await um(db.from('tenant_subscriptions').insert({ tenant_id: tenant.id, plan_id: plano.id, valor_centavos: plano.valor_centavos, recursos: plano.recursos }), 'gravar o plano')
  await um(db.from('tenants').update({ plan_name: plano.nome }).eq('id', tenant.id), 'nome do plano')
  await rpc('assinatura_condicao_definir', { p_tenant: tenant.id, p_item: 'plano', p_condicao: { tipo: 'cortesia' } })
  estado.plano = plano.nome
  feita('rede')
}

// ─── 2. Unidades, salas, funil, bloqueios, maquininha, fidelidade ───────────
async function slugLivre(base) {
  const reservados = new Set(['admin', 'api', 'auth', 'login', 'schedule', 'assinar', 'verificar', 'privacidade', 'pre-atendimento', 'setup', 'conta-suspensa', 'update-password'])
  const candidatos = [base, `${base}-clinica-aurora`, ...Array.from({ length: 49 }, (_, i) => `${base}-${i + 2}`)]
  for (const c of candidatos) {
    if (reservados.has(c)) continue
    const usado = await um(db.from('branches').select('id').eq('slug', c).limit(1), 'conferir o endereço')
    if (!usado?.length) return c
  }
  throw new Error(`sem endereço livre para ${base}`)
}

async function estrutura() {
  const T = estado.tenantId
  const admin = estado.equipe.helena
  estado.unidades = {}
  for (const [k, u] of Object.entries(UNIDADES)) {
    const slug = await slugLivre(u.base)
    const b = await um(db.from('branches').insert({
      tenant_id: T, name: u.nome, slug, document: u.documento, email: u.email, phone: u.telefone,
      address: u.endereco, city: u.cidade, state: u.uf, zip_code: u.cep, horario: u.horario, fuso: 'America/Sao_Paulo', created_at: NASCEU_EM,
    }).select('id, slug').single(), `criar a unidade ${u.nome}`)
    const salas = await um(db.from('rooms').insert(u.salas.map(name => ({ branch_id: b.id, name, created_at: NASCEU_EM }))).select('id, name'), 'criar as salas')
    estado.unidades[k] = { id: b.id, slug: b.slug, nome: u.nome, salas: Object.fromEntries(salas.map(s => [s.name, s.id])) }
  }
  salvarEstado()

  await rpc('crm_funil_padrao', {
    p_tenant: T, p_nome: 'Funil de vendas', p_etapas: [
      { name: 'Novo', color: '#6366f1', position: 0 },
      { name: 'Em contato', color: '#0ea5e9', position: 1 },
      { name: 'Avaliação', color: '#14b8a6', position: 2 },
      { name: 'Em negociação', color: '#f59e0b', position: 3 },
      { name: 'Agendado', color: '#8b5cf6', position: 4 },
      { name: 'Fechado', color: '#22c55e', position: 5, outcome: 'WON' },
      { name: 'Perdido', color: '#ef4444', position: 6, outcome: 'LOST' },
    ],
  })

  // Feriados: a sala fechada o dia inteiro.
  const bloqueios = []
  for (const dia of FERIADOS) {
    for (const u of Object.values(estado.unidades)) {
      for (const salaId of Object.values(u.salas)) {
        bloqueios.push({ tenant_id: T, branch_id: u.id, room_id: salaId, inicio: iso(dia, 0), fim: iso(somaDias(dia, 1), 0), motivo: 'Feriado', criado_por: admin.userId, criado_por_nome: admin.nome, criado_em: maisDias(iso(dia, 9 * 60), -20) })
      }
    }
  }
  await um(db.from('agenda_bloqueios').insert(bloqueios), 'bloqueios dos feriados')

  // A maquininha da rede (nasce de fábrica): as taxas de verdade de uma operadora comum.
  const taxas = { 'DEBIT_CARD:1': 1.39, 'CREDIT_CARD:1': 3.09 }
  for (let v = 2; v <= 10; v++) taxas[`CREDIT_CARD:${v}`] = r2(4.29 + (v - 2) * 0.62)
  const maq = await um(db.from('maquininhas').select('id').eq('tenant_id', T).order('ordem').limit(1), 'ler a maquininha')
  await um(db.from('maquininhas').update({ nome: 'Maquininha da recepção', taxas, max_vezes: 10, prazo_dias: 30, cobra_por_bandeira: false, por_bandeira: {} }).eq('id', maq[0].id), 'taxas da maquininha')
  estado.maquininhaId = maq[0].id

  await um(db.from('loyalty_configs').upsert({
    tenant_id: T, enabled: true, earn_mode: 'POR_REAL', points_per_real: 1, redeem_points_value: 0.05, redeem_min_points: 300,
    redeem_max_pct: 20, expiry_months: 12, birthday_bonus: 0, first_access_bonus: 0, client_redeem: true,
    pontua_venda_de_produto: true, indicacao_premio: 'DESLIGADO',
  }, { onConflict: 'tenant_id' }), 'fidelidade')

  const tags = await um(db.from('tags').insert(TAGS.map(nome => ({ tenant_id: T, nome, criada_em: NASCEU_EM }))).select('id, nome'), 'tags')
  estado.tags = tags.map(t => t.nome)
  feita('estrutura')
}

// ─── 3. A equipe ────────────────────────────────────────────────────────────
function horarioPessoal(p) {
  const dias = {}
  for (let d = 0; d <= 6; d++) dias[String(d)] = p.turnos?.[d] ? [{ de: hhmm(p.turnos[d][1]), ate: hhmm(p.turnos[d][2]) }] : []
  return { dias }
}
async function equipe() {
  const T = estado.tenantId
  const cargos = await um(db.from('tenant_roles').select('id, key, label').eq('tenant_id', T), 'cargos')
  const cargo = Object.fromEntries(cargos.map(c => [c.key, c]))
  for (const p of EQUIPE.slice(1)) {
    if (estado.equipe[p.k]?.userId) continue
    const email = `${p.email}@${DOMINIO}`
    const senha = senhaForte()
    const { data: criado, error } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { name: p.nome } })
    if (error || !criado?.user) falhou(`criar o login de ${p.nome}`, error)
    estado.equipe[p.k] = { authId: criado.user.id, email, senha, nome: p.nome }
    salvarEstado()
    const unidades = p.unidades?.map(u => estado.unidades[u].id) ?? null
    const principal = unidades?.[0] ?? null
    const roleId = cargo[p.cargo].id
    await rpc('set_user_claims', { p_auth_id: criado.user.id, p_tenant_id: T, p_branch_id: principal, p_role_id: roleId })
    const u = await um(db.from('users').insert({
      auth_id: criado.user.id, tenant_id: T, branch_id: principal, outras_unidades: unidades ? unidades.slice(1) : [],
      name: p.nome, email, role_id: roleId, phone: telefone(2000 + EQUIPE.indexOf(p)),
      atende_em: (p.atende ?? []).map(k => estado.unidades[k].id), horario: p.turnos ? horarioPessoal(p) : null,
      created_at: NASCEU_EM,
    }).select('id').single(), `criar ${p.nome}`)
    estado.equipe[p.k].userId = u.id
    estado.equipe[p.k].roleId = roleId
    salvarEstado()
  }
  // Ausências da agenda (férias, congresso).
  const admin = estado.equipe.helena
  await um(db.from('agenda_bloqueios').insert(AUSENCIAS.map(a => ({
    tenant_id: T, branch_id: estado.unidades[EQUIPE.find(e => e.k === a.quem).unidades[0]].id, professional_id: estado.equipe[a.quem].userId,
    inicio: iso(a.de, 0), fim: iso(somaDias(a.ate, 1), 0), motivo: a.motivo, criado_por: admin.userId, criado_por_nome: admin.nome,
    criado_em: maisDias(iso(a.de, 9 * 60), -30) < AGORA.toISOString() ? maisDias(iso(a.de, 9 * 60), -30) : AGORA.toISOString(),
  }))), 'ausências')
  feita('equipe')
}

// ─── 4. Catálogo: produtos (com estoque inicial), procedimentos, pacotes ────
async function datarEntrada(produtoId, unidadeId, quando, recebido) {
  const mov = await um(db.from('stock_movements').select('id').eq('product_id', produtoId).eq('branch_id', unidadeId)
    .eq('type', 'PURCHASE').order('created_at', { ascending: false }).limit(1), 'ler a entrada')
  const lote = await um(db.from('product_batches').select('id').eq('product_id', produtoId).eq('branch_id', unidadeId)
    .order('received_at', { ascending: false }).limit(1), 'ler o lote')
  if (mov?.[0]) await um(db.from('stock_movements').update({ created_at: quando }).eq('id', mov[0].id), 'datar a entrada')
  if (lote?.[0]) await um(db.from('product_batches').update({ received_at: recebido ?? quando }).eq('id', lote[0].id), 'datar o lote')
}
let notaFiscal = 104230
async function despesa(unidadeK, { categoria, descricao, valor, dia, pago = true, forma = 'PIX', fornecedor = null, nf = null, hora = 10 * 60 }) {
  const quando = iso(dia, hora)
  return um(db.from('financial_transactions').insert({
    branch_id: estado.unidades[unidadeK].id, type: 'EXPENSE', category: categoria, description: descricao, amount: r2(valor),
    payment_method: forma, due_date: meioDia(dia), is_paid: pago, paid_at: pago ? quando : null, notes: null,
    created_by: estado.equipe.marcos?.userId ?? estado.equipe.helena.userId, fornecedor, nota_fiscal: nf,
    created_at: maisDias(quando, -3), updated_at: quando,
  }).select('id').single(), `despesa ${descricao}`)
}

async function catalogo() {
  const T = estado.tenantId
  const admin = estado.equipe.helena
  estado.produtos = estado.produtos ?? {}
  const diaInicial = '2026-05-28'
  for (const p of PRODUTOS) {
    if (estado.produtos[p.k]) continue
    const lote = `L${2605}${String(PRODUTOS.indexOf(p) + 10)}`
    const validade = `${p.cat === 'Injetáveis' ? '2027-06-30' : '2027-11-30'}T12:00:00-03:00`
    const qtd = p.alvo
    const nf = String(notaFiscal++)
    const id = await rpc('produto_cadastrar', {
      p_tenant: T,
      p_produto: {
        name: p.nome, sku: `AUR-${String(PRODUTOS.indexOf(p) + 1).padStart(3, '0')}`, category: p.cat, category_id: null, unit: p.unit, barcode: null,
        cost_price: p.custo, sale_price: p.venda ?? null, uso: p.revenda ? 'REVENDA' : 'INSUMO', min_stock: p.min,
        consumption_unit: p.upp ? p.consumo : null, units_per_package: p.upp ?? null,
        comissao_tipo: p.revenda ? 'PERCENTAGE' : null, comissao_valor: p.revenda ? 10 : null,
      },
      p_linhas: Object.values(estado.unidades).map(u => ({ unidade: u.id, quantidade: qtd })),
      p_custo: p.custo, p_observacao: 'Estoque inicial', p_lote: lote, p_validade: validade, p_autor: admin.nome,
      p_fornecedor: FORNECEDORES[p.forn], p_nota_fiscal: nf, p_marca: p.marca,
    })
    const produtoId = typeof id === 'string' ? id : id?.id ?? id?.produto ?? null
    const lido = produtoId ? { id: produtoId } : (await um(db.from('products').select('id').eq('tenant_id', T).eq('name', p.nome).single(), 'ler o produto'))
    estado.produtos[p.k] = lido.id
    await um(db.from('products').update({ created_at: iso(diaInicial, 9 * 60) }).eq('id', lido.id), 'datar o produto')
    for (const u of Object.values(estado.unidades)) await datarEntrada(lido.id, u.id, iso(diaInicial, 10 * 60))
    for (const k of Object.keys(estado.unidades)) {
      await despesa(k, { categoria: 'Compra de estoque', descricao: `${p.nome} (${qtd} ${p.unit})`, valor: p.custo * qtd, dia: diaInicial, forma: 'BOLETO', fornecedor: FORNECEDORES[p.forn], nf })
    }
    salvarEstado()
  }

  estado.procedimentos = estado.procedimentos ?? {}
  const custoDeConsumo = k => { const p = PRODUTO[k]; return r2(p.custo / (p.upp ?? 1)) }
  for (const pr of Object.values(PROC)) {
    if (estado.procedimentos[pr.k]) continue
    const linha = await um(db.from('procedures').insert({
      tenant_id: T, branch_id: null, name: pr.nome, category: pr.cat, description: pr.desc, duration_min: pr.dur, price: pr.preco,
      visible_on_client_app: pr.app, sem_insumo: !Object.keys(pr.insumos).length, is_active: true, created_at: NASCEU_EM,
    }).select('id').single(), `procedimento ${pr.nome}`)
    if (Object.keys(pr.insumos).length) {
      await um(db.from('procedure_products').insert(Object.entries(pr.insumos).map(([k, q]) => ({
        procedure_id: linha.id, product_id: estado.produtos[k], quantity: q, unit_cost: custoDeConsumo(k),
      }))), 'insumos do procedimento')
    }
    const quem = QUEM_ATENDE.filter(p => p.mix.some(([k]) => k === pr.k))
    if (quem.length) {
      await um(db.from('procedure_professionals').insert(quem.map(p => ({ procedure_id: linha.id, user_id: estado.equipe[p.k].userId, tenant_id: T }))), 'quem faz')
    }
    estado.procedimentos[pr.k] = linha.id
    salvarEstado()
  }

  // As comissões de quem atende: o padrão e as exceções.
  for (const p of QUEM_ATENDE) {
    await rpc('comissao_regras_definir', {
      p_tenant: T, p_profissional: estado.equipe[p.k].userId, p_padrao: { tipo: 'PERCENTAGE', valor: p.comissao.padrao },
      p_excecoes: Object.entries(p.comissao.excecoes).map(([k, v]) => ({ procedure_id: estado.procedimentos[k], tipo: 'PERCENTAGE', valor: v })),
      p_ator: admin.userId,
    })
  }

  estado.pacotes_catalogo = estado.pacotes_catalogo ?? {}
  for (const pc of PACOTES) {
    if (estado.pacotes_catalogo[pc.k]) continue
    const id = await rpc('pacote_salvar', {
      p_tenant: T, p_id: null, p_nome: pc.nome, p_preco: pc.preco, p_validade: pc.validade, p_ativo: true,
      p_itens: Object.entries(pc.itens).map(([k, q]) => ({ procedure_id: estado.procedimentos[k], quantity: q })),
      p_comissao: null, p_documentos_excluidos: null,
    })
    const lido = typeof id === 'string' ? id : (await um(db.from('service_packages').select('id').eq('tenant_id', T).eq('name', pc.nome).single(), 'ler o pacote')).id
    estado.pacotes_catalogo[pc.k] = lido
    await um(db.from('service_packages').update({ created_at: NASCEU_EM }).eq('id', lido), 'datar o pacote')
    salvarEstado()
  }

  // Recompensas da fidelidade.
  await um(db.from('loyalty_rewards').insert([
    { tenant_id: T, name: 'Limpeza de pele de presente', type: 'PROCEDIMENTO', procedure_id: estado.procedimentos.limpeza, points_cost: 3000, validity_days: 90, is_active: true },
    { tenant_id: T, name: 'R$ 50 de desconto', type: 'DESCONTO_VALOR', discount_value: 50, points_cost: 1000, validity_days: 60, is_active: true },
    { tenant_id: T, name: 'Protetor solar FPS 50', type: 'PRODUTO', product_id: estado.produtos.protetor, points_cost: 1800, validity_days: 60, is_active: true },
  ]), 'recompensas')
  feita('catalogo')
}

// ─── 5. Clientes ────────────────────────────────────────────────────────────
function gerarClientes() {
  const r = mulberry32(777)
  const rint = (a, b) => a + Math.floor(r() * (b - a + 1))
  const rpick = arr => arr[Math.floor(r() * arr.length)]
  const usados = new Set()
  const lista = []
  // 75 que já eram clientes antes de junho (vieram da planilha antiga em maio) e 45 que chegam mês a mês.
  const chegadas = { '2026-06': 5, '2026-07': 6, '2026-08': 7, '2026-09': 8, '2026-10': 9, '2026-11': 10 }
  const mesesNovos = Object.entries(chegadas).flatMap(([m, n]) => Array(n).fill(m))
  for (let i = 0; i < 120; i++) {
    const homem = r() < 0.12
    let nome
    do { nome = `${rpick(homem ? NOMES_M : NOMES_F)} ${rpick(SOBRENOMES)}${r() < 0.35 ? ` ${rpick(SOBRENOMES)}` : ''}` } while (usados.has(nome))
    usados.add(nome)
    const partes = semAcento(nome).split(' ')
    const unidade = r() < 0.58 ? 'J' : 'M'
    const novo = i >= 75
    const mes = novo ? mesesNovos[i - 75] : null
    const chegou = novo ? `${mes}-${String(rint(1, 26)).padStart(2, '0')}` : null
    const ano = rint(1966, 2003)
    lista.push({
      i, nome, genero: homem ? 'M' : 'F', unidade, chegou,
      email: `${partes[0]}.${partes[partes.length - 1]}${usados.size % 7 === 0 ? rint(1, 99) : ''}@${DOMINIO}`,
      telefone: telefone(3000 + i), documento: cpf(rint(100000000, 999999999)),
      nascimento: `${ano}-${String(rint(1, 12)).padStart(2, '0')}-${String(rint(1, 28)).padStart(2, '0')}`,
      clienteDesde: novo ? chegou : `${rint(2023, 2026)}-${String(rint(1, 12)).padStart(2, '0')}-01`,
      bairro: rpick(BAIRROS[unidade]), rua: `${rpick(RUAS)}, ${rint(12, 1890)}`,
      tags: r() < 0.3 ? [rpick(TAGS)] : [], fiel: r(),
    })
  }
  // e-mails únicos
  const vistos = new Set()
  for (const c of lista) { while (vistos.has(c.email)) c.email = c.email.replace('@', `${c.i}@`); vistos.add(c.email) }
  for (const c of lista) if (c.clienteDesde > '2026-05-20' && !c.chegou) c.clienteDesde = '2026-04-01'
  return lista
}
const CLIENTES = gerarClientes()

async function clientes() {
  const T = estado.tenantId
  estado.clientes = estado.clientes ?? {}
  const pendentes = CLIENTES.filter(c => !estado.clientes[c.i])
  for (let i = 0; i < pendentes.length; i += 30) {
    const lote = pendentes.slice(i, i + 30)
    const linhas = await um(db.from('clients').insert(lote.map(c => ({
      tenant_id: T, branch_id: estado.unidades[c.unidade].id, name: c.nome, phone: c.telefone, email: c.email, document: c.documento,
      birth_date: c.nascimento, gender: c.genero, tags: c.tags, address: c.rua, neighborhood: c.bairro, city: 'São Paulo', state: 'SP',
      is_active: true, cliente_desde: c.clienteDesde, created_at: c.chegou ? iso(c.chegou, 9 * 60 + c.i) : iso('2026-05-22', 9 * 60 + c.i),
      notes: c.tags.includes('Pele sensível') ? 'Pele sensível: testar produto antes.' : null,
    }))).select('id, email'), 'clientes')
    for (const l of linhas) { const c = lote.find(x => x.email === l.email); estado.clientes[c.i] = l.id }
    salvarEstado()
  }
  await Promise.all(Object.values(estado.clientes).map(id => fila.add(() => rpc('fidelidade_conta', { p_cliente: id }))))
  await fila.vazia()

  // Quatro clientes com o app (a rede cria o acesso; aqui com senha forte, sem a marca de provisória).
  estado.acessos = estado.acessos ?? {}
  for (const c of [CLIENTES[0], CLIENTES[3], CLIENTES[8], CLIENTES[12]]) {
    if (estado.acessos[c.i]) continue
    const senha = senhaForte()
    const { data: criado, error } = await db.auth.admin.createUser({ email: c.email, password: senha, email_confirm: true, user_metadata: { name: c.nome } })
    if (error || !criado?.user) falhou(`criar o acesso de ${c.nome}`, error)
    await um(db.from('clients').update({ auth_id: criado.user.id, app_account_created_at: iso('2026-06-10', 11 * 60) }).eq('id', estado.clientes[c.i]), 'ligar o acesso')
    await rpc('set_client_claims', { p_auth_id: criado.user.id, p_client_id: estado.clientes[c.i] })
    estado.acessos[c.i] = { authId: criado.user.id, email: c.email, senha, nome: c.nome }
    salvarEstado()
  }
  feita('clientes')
}

// ─── 6. O plano da história (determinístico) ────────────────────────────────
function preenchimento(ymd) {
  // Cresce de ~37% em junho a ~62% em novembro; a agenda futura vai rareando.
  if (ymd > HOJE) { const d = (Date.parse(ymd) - Date.parse(HOJE)) / 86_400_000; return d <= 7 ? 0.55 : 0.3 }
  const meses = (Date.parse(ymd) - Date.parse(INICIO)) / (86_400_000 * 30.4)
  return Math.min(0.66, 0.37 + meses * 0.05)
}
function ausente(k, ymd) { return AUSENCIAS.some(a => a.quem === k && ymd >= a.de && ymd <= a.ate) }

function planejar() {
  rnd = mulberry32(20261201)
  const eventos = []
  const turnos = [] // { dia, prof, unidade, de, ate, itens: [] }
  for (let dia = INICIO; dia <= FIM_AGENDA; dia = somaDias(dia, 1)) {
    if (FERIADOS.includes(dia)) continue
    const ds = diaDaSemana(dia)
    for (const p of QUEM_ATENDE) {
      const t = p.turnos[ds]
      if (!t || ausente(p.k, dia)) continue
      turnos.push({ dia, prof: p, unidade: t[0], de: t[1], ate: t[2], itens: [] })
    }
  }
  const turnosDe = (k, u) => turnos.filter(t => t.prof.k === k && t.unidade === u)
  const ativos = (u, dia) => CLIENTES.filter(c => c.unidade === u && (!c.chegou || c.chegou <= dia))

  // Pacotes vendidos: ~45 ao longo dos meses, as sessões nos turnos de quem executa.
  let nPac = 0
  for (let dia = INICIO; dia <= somaDias(HOJE, -5); dia = somaDias(dia, 1)) {
    const meses = (Date.parse(dia) - Date.parse(INICIO)) / (86_400_000 * 30.4)
    if (!chance(0.18 + meses * 0.03)) continue
    const pc = pick(PACOTES)
    const profK = pick(PACOTE_DE[pc.k])
    const prof = QUEM_ATENDE.find(p => p.k === profK)
    const unidade = prof.atende[0]
    const meus = turnosDe(profK, unidade)
    const primeiro = meus.find(t => t.dia >= dia)
    if (!primeiro) continue
    const cliente = pick(ativos(unidade, primeiro.dia))
    const sessoes = Object.entries(pc.itens).flatMap(([k, q]) => Array(q).fill(k))
    // alterna os procedimentos do protocolo
    const ordem = []
    const filas = Object.entries(pc.itens).map(([k, q]) => Array(q).fill(k))
    while (filas.some(f => f.length)) for (const f of filas) if (f.length) ordem.push(f.shift())
    const venda = { tipo: 'pacote', id: `pac${nPac++}`, pacote: pc.k, unidade, cliente: cliente.i, vendedor: profK, quando: iso(primeiro.dia, primeiro.de - 20), dia: primeiro.dia, sessoes: sessoes.length }
    eventos.push(venda)
    let alvo = primeiro.dia
    ordem.forEach((procK, n) => {
      const t = meus.find(x => x.dia >= alvo && x.itens.reduce((s, it) => s + it.dur, 0) + PROC[procK].dur <= (x.ate - x.de))
      if (!t || t.dia > FIM_AGENDA) return
      t.itens.push({ proc: procK, dur: PROC[procK].dur, cliente: cliente.i, pacote: venda.id, sessao: n })
      alvo = somaDias(t.dia, pc.intervalo)
    })
  }

  // A mesma cliente não fica em dois lugares ao mesmo tempo: os horários de cada
  // uma, por dia, em minutos. O avulso que bateria noutro horário dela sai.
  const horariosDaCliente = new Map()
  const clienteLivre = (cliente, dia, ini, fim) =>
    !(horariosDaCliente.get(`${cliente}|${dia}`) ?? []).some(([a, b]) => ini < b && a < fim)
  const ocuparCliente = (cliente, dia, ini, fim) => {
    const k = `${cliente}|${dia}`
    horariosDaCliente.set(k, [...(horariosDaCliente.get(k) ?? []), [ini, fim]])
  }

  // O resto da agenda de cada turno.
  for (const t of turnos) {
    const disponivel = t.ate - t.de
    const alvo = disponivel * preenchimento(t.dia) * (0.85 + rnd() * 0.3)
    let ocupado = t.itens.reduce((s, it) => s + it.dur, 0)
    const lista = ativos(t.unidade, t.dia)
    let tentativas = 0
    while (ocupado < alvo && tentativas++ < 30) {
      const procK = wpick(t.prof.mix)
      const dur = PROC[procK].dur
      if (ocupado + dur > disponivel) continue
      // a cliente nova vem primeiro na semana em que chega; as fiéis vêm mais
      const recem = lista.filter(c => c.chegou && c.chegou <= t.dia && somaDias(c.chegou, 10) >= t.dia)
      const c = recem.length && chance(0.5) ? pick(recem) : wpick(lista.map(x => [x, 0.3 + x.fiel * x.fiel * 2]))
      t.itens.push({ proc: (c.chegou && c.chegou >= somaDias(t.dia, -2) && chance(0.4)) ? 'avaliacao' : procK, dur, cliente: c.i })
      ocupado += dur
    }
    // horários: em ordem, com folgas
    const folga = Math.max(0, disponivel - t.itens.reduce((s, it) => s + it.dur, 0))
    const ordem = t.itens.sort(() => rnd() - 0.5)
    let cursor = t.de
    for (const it of ordem) {
      const pausa = Math.floor((folga / (ordem.length + 1)) * (0.4 + rnd() * 1.2) / 15) * 15
      cursor = Math.min(cursor + pausa, t.ate - it.dur)
      it.inicio = cursor
      cursor += it.dur
    }
    for (const it of ordem) {
      if (it.inicio + it.dur > t.ate || it.inicio < t.de) continue
      if (!clienteLivre(it.cliente, t.dia, it.inicio, it.inicio + it.dur) && !it.pacote) continue
      ocuparCliente(it.cliente, t.dia, it.inicio, it.inicio + it.dur)
      const passado = t.dia < HOJE || (t.dia === HOJE && it.inicio + it.dur <= minutosAgoraSP)
      let desfecho = 'COMPLETED'
      if (!passado) desfecho = 'FUTURO'
      else if (!it.pacote) { const r = rnd(); desfecho = r < 0.055 ? 'NO_SHOW' : r < 0.12 ? 'CANCELLED' : 'COMPLETED' }
      const proc = PROC[it.proc]
      const preco = it.proc === 'avaliacao' ? 0 : proc.preco
      const ev = {
        tipo: 'atendimento', unidade: t.unidade, prof: t.prof.k, dia: t.dia, inicio: it.inicio, dur: it.dur, proc: it.proc,
        cliente: it.cliente, preco, desfecho, pacote: it.pacote ?? null, sessao: it.sessao ?? null,
        quando: iso(t.dia, it.inicio),
      }
      if (desfecho === 'COMPLETED' && !it.pacote && preco > 0) {
        ev.pagamento = wpick([['PIX', 37], ['CREDITO1', 16], ['CREDITON', 15], ['DEBITO', 15], ['DINHEIRO', 9], ['CREDIARIO', 4], ['DIVIDIDO', 4]])
        ev.vezes = ev.pagamento === 'CREDITON' ? (preco >= 1000 ? int(2, 6) : int(2, 3)) : 1
        ev.bandeira = wpick([['VISA', 40], ['MASTERCARD', 38], ['ELO', 14], ['AMEX', 5], ['HIPERCARD', 3]])
        ev.desconto = chance(0.08) ? r2(preco * pick([0.05, 0.1])) : 0
        ev.motivo = ev.desconto ? pick(['Cliente fiel', 'Campanha do mês', 'Indicação de amiga']) : null
        ev.produto = chance(0.11) ? pick(['protetor', 'serum', 'hidratante', 'sabonete']) : null
      }
      if (desfecho === 'COMPLETED') {
        ev.avaliar = t.dia >= somaDias(HOJE, -120) && chance(0.33)
        ev.nota = wpick([[5, 72], [4, 24], [3, 4]])
        ev.comentario = chance(0.4) ? pick(COMENTARIOS) : null
        ev.mapa = (it.proc === 'toxina' || it.proc === 'toxinaFull') && chance(0.45)
      }
      if (desfecho === 'CANCELLED') ev.motivoCancel = pick(MOTIVOS_CANCELAMENTO)
      eventos.push(ev)
    }
  }

  // Pré-pago: algumas clientes compram sessões avulsas adiantadas.
  for (let n = 0; n < 9; n++) {
    const dia = somaDias(INICIO, int(10, 170))
    const u = pick(['J', 'M'])
    const procK = pick(['hidratacao', 'peelingQuim', 'radioFacial', 'capilar'])
    eventos.push({ tipo: 'prepago', id: `pp${n}`, unidade: u, cliente: pick(ativos(u, dia)).i, proc: procK, qtd: int(3, 5), quando: iso(dia, 11 * 60 + n), dia, vendedor: u === 'J' ? 'bruna' : 'larissa' })
  }
  // Reposição semanal do estoque (segunda, antes de abrir).
  for (let dia = INICIO; dia <= HOJE; dia = somaDias(dia, 1)) {
    if (diaDaSemana(dia) === 1) for (const u of ['J', 'M']) eventos.push({ tipo: 'reposicao', unidade: u, dia, quando: iso(dia, 8 * 60) })
  }
  eventos.sort((a, b) => a.quando < b.quando ? -1 : a.quando > b.quando ? 1 : (a.tipo === 'pacote' ? -1 : 1))
  return eventos
}

// ─── 7. A história: cada evento pelas funções do banco, e as datas para trás ─
let custoProduto = {}
async function lerProdutos() {
  const lista = await um(db.from('products').select('id, name, units_per_package, consumption_unit').eq('tenant_id', estado.tenantId), 'produtos')
  for (const p of lista) custoProduto[p.id] = { upp: p.units_per_package && p.consumption_unit ? Number(p.units_per_package) : null, nome: p.name }
}
async function insumosDaBaixa(unidadeId, procK) {
  const insumos = []
  for (const [k, q] of Object.entries(PROC[procK].insumos)) {
    const produto = estado.produtos[k]
    const bps = (await um(db.from('branch_product_stock').select('current_stock, min_stock, current_rendimento').eq('product_id', produto).eq('branch_id', unidadeId).maybeSingle(), 'saldo'))
    const atual = Number(bps?.current_stock ?? 0)
    const rendAtual = bps?.current_rendimento != null ? Number(bps.current_rendimento) : null
    const upp = custoProduto[produto]?.upp
    let embalagens, rendimento, saldoApos
    if (upp) {
      rendimento = (rendAtual ?? atual * upp) - q
      embalagens = rendimento >= 0 ? Math.ceil(rendimento / upp) : Math.floor(rendimento / upp)
      saldoApos = rendimento
    } else { embalagens = atual - q; rendimento = null; saldoApos = embalagens }
    insumos.push({ produto, quantidade: -q, saldo_apos: saldoApos, embalagens, rendimento, minimo: Number(bps?.min_stock ?? 0), antes_embalagens: atual, antes_rendimento: rendAtual })
  }
  return insumos
}
function regra(profK, procK) {
  const p = QUEM_ATENDE.find(x => x.k === profK)
  const v = p.comissao.excecoes[procK] ?? p.comissao.padrao
  return { regra_tipo: 'PERCENTAGE', regra_valor: v }
}
const ator = k => estado.equipe[k]
const recepcao = u => u === 'J' ? 'bruna' : 'larissa'

/** Leva para `quando` as linhas que uma venda/recebimento gravou com now(). */
async function datarLancamentos(filtro, quando, { pagoEm } = {}) {
  const txs = await um(filtro(db.from('financial_transactions').select('id, is_paid, cartao_vezes, payment_method')), 'ler os lançamentos')
  const ids = txs.map(t => t.id)
  if (!ids.length) return ids
  await um(db.from('financial_transactions').update({ created_at: quando, updated_at: quando }).in('id', ids), 'datar os lançamentos')
  const pagos = txs.filter(t => t.is_paid).map(t => t.id)
  if (pagos.length) await um(db.from('financial_transactions').update({ paid_at: pagoEm ?? quando }).in('id', pagos), 'datar o pagamento')
  await datarPorTransacao(ids, pagoEm ?? quando)
  return ids
}
async function datarPorTransacao(ids, quando) {
  const rec = await um(db.from('recebiveis_do_cartao').select('id, parcela_numero').in('transaction_id', ids), 'recebíveis')
  for (const r of rec) await um(db.from('recebiveis_do_cartao').update({ created_at: quando, vencimento: maisDias(quando, 30 * r.parcela_numero) }).eq('id', r.id), 'datar o recebível')
  await um(db.from('loyalty_transactions').update({ created_at: quando, expires_at: maisDias(quando, 365) }).in('transaction_id', ids), 'datar os pontos')
  await um(db.from('commissions').update({ released_at: quando, period_ref: mesRef(quando) }).in('transaction_id', ids), 'datar a comissão liberada')
  await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('tenant_id', estado.tenantId).in('entidade_id', ids), 'datar os fatos')
  await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('tenant_id', estado.tenantId).in('dados->>pagamentoId', ids), 'datar os pontos ganhos')
}

const prontuariosDatados = new Set()
let FICHA = null
function respostasDaFichaDeSaude(c) {
  const alergia = chance(0.14)
  return {
    skinType: pick(['Normal', 'Seca', 'Oleosa', 'Mista', 'Sensível']),
    useSunscreen: chance(0.7) ? 'Sim' : 'Não',
    isPregnantOrBreastfeeding: c.genero === 'M' ? 'Não se aplica' : 'Não',
    allergies: alergia ? 'Sim' : 'Não',
    ...(alergia ? { allergiesDetalhe: pick(['Dipirona', 'Látex', 'Lidocaína tópica', 'Frutos do mar']) } : {}),
    medications: pick(['Nenhum', 'Nenhum', 'Nenhum', 'Anticoncepcional oral', 'Levotiroxina', 'Vitamina D']),
    healthConditions: pick(['Nenhuma', 'Nenhuma', 'Nenhuma', 'Hipotireoidismo controlado', 'Rinite alérgica', 'Enxaqueca']),
    ...(chance(0.4) ? { previousProcedures: pick(['Limpeza de pele', 'Toxina botulínica há 1 ano', 'Peeling químico', 'Depilação a laser']) } : {}),
  }
}
async function atendimento(ev) {
  const T = estado.tenantId
  const U = estado.unidades[ev.unidade]
  const prof = QUEM_ATENDE.find(p => p.k === ev.prof)
  const sala = (prof.salaPorCategoria?.[PROC[ev.proc].cat]) ?? prof.sala[ev.unidade]
  const quemMarca = ator(chance(0.7) ? recepcao(ev.unidade) : ev.unidade === 'J' ? 'renata' : 'paula')
  const clienteId = estado.clientes[ev.cliente]
  const marcadoEm = ev.desfecho === 'FUTURO'
    ? new Date(Math.min(new Date(ev.quando).getTime() - 86_400_000 * int(1, 12), AGORA.getTime() - 3_600_000 * int(2, 60))).toISOString()
    : maisDias(ev.quando, -int(2, 20))
  const linha = {
    branch_id: U.id, client_id: clienteId, procedure_id: estado.procedimentos[ev.proc], professional_id: ator(ev.prof).userId,
    room_id: U.salas[sala], scheduled_at: ev.quando, duration_min: ev.dur, price: ev.preco, notes: null,
    source: chance(0.12) && PROC[ev.proc].app ? 'CLIENT_APP' : 'INTERNAL', created_by_id: quemMarca.userId, sem_preferencia: false,
  }
  let id
  let sessao = null
  if (ev.retomar) {
    const ja = await um(db.from('appointments').select('id, status, price').eq('professional_id', linha.professional_id).eq('scheduled_at', ev.quando).eq('client_id', clienteId).maybeSingle(), 'retomar')
    if (ja) {
      if (ev.desfecho !== 'COMPLETED' || !['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS'].includes(ja.status)) return
      id = ja.id; linha.price = Number(ja.price)
      if (ja.status !== 'IN_PROGRESS') await um(db.from('appointments').update({ status: 'IN_PROGRESS', arrived_at: maisMin(ev.quando, -5), started_at: ev.quando, confirmed_at: maisDias(ev.quando, -1) }).eq('id', id), 'iniciar')
      const sess = ev.pacote ? await um(db.from('package_sessions').select('id, preco').eq('appointment_id', id).maybeSingle(), 'sessão') : null
      return concluirEReceber(ev, { id, linha, sessao: sess, quemMarca, marcadoEm, clienteId, U, T })
    }
  }
  if (ev.pacote) {
    const pac = estado.pacotes[ev.pacote]
    if (!pac) return
    const livres = await um(db.from('package_sessions').select('id, preco, procedure_id').eq('client_package_id', pac)
      .eq('status', 'AVAILABLE').is('appointment_id', null).eq('procedure_id', estado.procedimentos[ev.proc]).order('session_number').limit(1), 'sessão livre')
    sessao = livres?.[0]
    if (!sessao) return
    linha.price = Number(sessao.preco ?? 0)
    id = await rpc('agendamento_criar_na_sessao_de_pacote', { p_agendamento: { ...linha, status: 'SCHEDULED' }, p_sessao: sessao.id })
  } else {
    const a = await um(db.from('appointments').insert({ ...linha, status: 'SCHEDULED' }).select('id').single(), 'agendar')
    id = a.id
  }
  await um(db.from('appointment_history').insert({
    appointment_id: id, changed_by_id: quemMarca.userId, changed_by_name: quemMarca.nome, action: 'CREATED', description: 'Agendamento criado', created_at: marcadoEm,
  }), 'histórico')
  const datas = { created_at: marcadoEm, updated_at: marcadoEm }

  if (ev.desfecho === 'FUTURO') {
    const confirma = (Date.parse(ev.quando) - AGORA.getTime()) < 3 * 86_400_000 && chance(0.6)
    await um(db.from('appointments').update({ ...datas, ...(confirma ? { status: 'CONFIRMED', confirmed_at: maisDias(ev.quando, -1) < AGORA.toISOString() ? maisDias(ev.quando, -1) : AGORA.toISOString() } : {}) }).eq('id', id), 'datar o agendamento')
    return
  }
  const confirmadoEm = maisDias(ev.quando, -1)
  if (ev.desfecho === 'CANCELLED' || ev.desfecho === 'NO_SHOW') {
    const cancelado = ev.desfecho === 'CANCELLED'
    const em = cancelado ? maisDias(ev.quando, -(rnd() * 2)) : maisMin(ev.quando, 30)
    await um(db.from('appointments').update({
      status: ev.desfecho, ...(cancelado ? { cancelled_at: em, cancellation_reason: ev.motivoCancel } : {}),
    }).eq('id', id), 'cancelar/faltar')
    await um(db.from('appointments').update({ ...datas, updated_at: em, confirmed_at: cancelado ? null : confirmadoEm }).eq('id', id), 'datar')
    await um(db.from('appointment_history').insert({
      appointment_id: id, changed_by_id: quemMarca.userId, changed_by_name: quemMarca.nome, action: cancelado ? 'CANCELLED' : 'NO_SHOW',
      description: cancelado ? `Cancelado: ${ev.motivoCancel}` : 'A cliente não compareceu', created_at: em,
    }), 'histórico')
    fila.add(() => um(db.from('comandas').update({ aberta_em: ev.quando, cancelada_em: em }).eq('appointment_id', id), 'datar a comanda'))
    return
  }

  // Concluído: chegou, iniciou, concluiu, recebeu.
  const chegou = maisMin(ev.quando, -int(2, 12))
  await um(db.from('appointments').update({ status: 'IN_PROGRESS', arrived_at: chegou, started_at: ev.quando, confirmed_at: confirmadoEm }).eq('id', id), 'iniciar')
  return concluirEReceber(ev, { id, linha, sessao, quemMarca, marcadoEm, clienteId, U, T })
}

async function concluirEReceber(ev, { id, linha, sessao, marcadoEm, clienteId, U, T }) {
  const datas = { created_at: marcadoEm, updated_at: marcadoEm }
  const fim = maisMin(ev.quando, ev.dur + int(-5, 8))
  const profUser = ator(ev.prof)
  if (ev.mapa) await registrarInjetaveis(id, clienteId, U.id, profUser, ev)
  const comissoes = ev.preco > 0 || sessao ? [{
    procedure_id: estado.procedimentos[ev.proc], origem: sessao ? 'PACOTE' : 'AVULSO', treatment_plan_id: null,
    ...regra(ev.prof, ev.proc), preco: r2(linha.price),
  }] : []
  const notas = pick(NOTAS[PROC[ev.proc].cat] ?? ['Procedimento realizado sem intercorrências.'])
  estado.fichas = estado.fichas ?? {}
  const primeiraFicha = !estado.fichas[ev.cliente]
  const anamnese = primeiraFicha ? {
    versao: 2, ficha: FICHA, respostas: respostasDaFichaDeSaude(CLIENTES[ev.cliente]), respondidoEm: maisMin(ev.quando, 5), origem: 'EQUIPE', respondidoPor: profUser.userId,
  } : null
  await rpc('concluir_atendimento', {
    p_agendamento: id, p_tenant: T, p_ator: profUser.userId, p_ator_nome: profUser.nome,
    p_dados: { notas, intercorrencias: null, comissoes, insumos: await insumosDaBaixa(U.id, ev.proc), sem_injetaveis: !ev.mapa, ...(anamnese ? { anamnese } : {}) },
  })
  if (primeiraFicha) estado.fichas[ev.cliente] = true

  let txIds = []
  if (ev.pagamento) {
    const recebe = ator(chance(0.75) ? recepcao(ev.unidade) : ev.unidade === 'J' ? 'renata' : 'paula')
    const total = ev.preco
    const final = r2(total - ev.desconto)
    const cartao = { CREDITO1: 'CREDIT_CARD', CREDITON: 'CREDIT_CARD', DEBITO: 'DEBIT_CARD' }[ev.pagamento]
    const metodo = cartao ?? { PIX: 'PIX', DINHEIRO: 'CASH', CREDIARIO: 'PIX', DIVIDIDO: 'PIX' }[ev.pagamento]
    let lancamentos
    if (ev.pagamento === 'CREDIARIO') {
      const entrada = r2(Math.round(final * 0.3))
      const saldo = r2(final - entrada)
      const n = final >= 1000 ? 3 : 2
      const grupo = randomUUID()
      lancamentos = [{ amount: entrada, payment_method: 'PIX', is_paid: true, due_date: null, notes: 'Entrada — Atendimento', sufixo: 'entrada' }]
      for (let k = 1; k <= n; k++) {
        const valor = k < n ? r2(Math.floor(saldo / n * 100) / 100) : r2(saldo - Math.floor(saldo / n * 100) / 100 * (n - 1))
        lancamentos.push({ amount: valor, payment_method: null, is_paid: false, due_date: meioDia(maisMeses(ev.dia, k)), notes: `Parcela ${k}/${n} — Atendimento`, sufixo: `Parcela ${k}/${n}`, parcela_numero: k, parcela_total: n, parcela_grupo: grupo })
      }
    } else if (ev.pagamento === 'DIVIDIDO') {
      const pix = r2(Math.round(final * 0.5))
      lancamentos = [
        { amount: pix, payment_method: 'PIX', is_paid: true, due_date: null, notes: null },
        { amount: r2(final - pix), payment_method: 'CREDIT_CARD', is_paid: true, due_date: null, notes: null, cartao_bandeira: ev.bandeira, maquininha_id: estado.maquininhaId },
      ]
    } else {
      lancamentos = [{
        amount: final, payment_method: metodo, is_paid: true, due_date: null, notes: null,
        ...(ev.vezes > 1 ? { cartao_vezes: ev.vezes } : {}), ...(cartao ? { cartao_bandeira: ev.bandeira, maquininha_id: estado.maquininhaId } : {}),
      }]
    }
    await rpc('confirmar_pagamento_do_atendimento', {
      p_agendamento: id, p_tenant: T, p_ator: recebe.userId, p_ator_nome: recebe.nome,
      p_dados: {
        metodo, pontos: 0, desconto: 0, valor_final: final, lancamentos, voucher_id: null, desconto_voucher: 0, desconto_venda: ev.desconto,
        cartao_vezes: cartao ? ev.vezes : 1, cartao_bandeira: cartao ? ev.bandeira : null, maquininha_id: cartao ? estado.maquininhaId : null,
        desconto_motivo: ev.desconto ? ev.motivo : null, vendedor_dos_produtos: null, substituir_contrato: null, retrato_do_contrato: null,
      },
    })
  }

  // As datas para trás (na fila: a história segue).
  const fimAtend = fim
  fila.add(async () => {
    await um(db.from('appointments').update({ ...datas, completed_at: fimAtend, updated_at: fimAtend }).eq('id', id), 'datar o atendimento')
    await um(db.from('appointment_history').update({ created_at: fimAtend }).eq('appointment_id', id).neq('action', 'CREATED'), 'datar o histórico')
    await um(db.from('medical_record_entries').update({ created_at: fimAtend }).eq('appointment_id', id), 'datar a evolução')
    if (!prontuariosDatados.has(clienteId)) {
      prontuariosDatados.add(clienteId)
      await um(db.from('medical_records').update({ created_at: fimAtend, updated_at: fimAtend }).eq('client_id', clienteId), 'datar o prontuário')
    } else await um(db.from('medical_records').update({ updated_at: fimAtend }).eq('client_id', clienteId), 'datar o prontuário')
    await um(db.from('stock_movements').update({ created_at: fimAtend }).eq('appointment_id', id), 'datar os insumos')
    if (sessao) await um(db.from('package_sessions').update({ used_at: fimAtend }).eq('appointment_id', id), 'datar a sessão')
    await um(db.from('commission_lines').update({ created_at: fimAtend }).eq('appointment_id', id), 'datar a linha da comissão')
    await um(db.from('commissions').update({ released_at: fimAtend, period_ref: mesRef(fimAtend) }).eq('appointment_id', id), 'datar a comissão')
    await um(db.from('comandas').update({ aberta_em: ev.quando }).eq('appointment_id', id), 'datar a comanda')
    await um(db.from('injectable_applications').update({ applied_at: fimAtend }).eq('appointment_id', id), 'datar a aplicação')
    txIds = await datarLancamentos(q => q.eq('appointment_id', id), fimAtend)
    await um(db.from('domain_events').update({ ocorrido_em: fimAtend, created_at: fimAtend, despachado_em: fimAtend }).eq('tenant_id', T).eq('entidade_id', id), 'datar os fatos')
  })

  if (ev.avaliar) {
    await rpc('avaliar_atendimento', {
      p_appointment: id, p_client: clienteId, p_nota_atendimento: ev.nota, p_comentario: ev.comentario,
      p_notas: ev.proc !== 'avaliacao' ? [{ procedure_id: estado.procedimentos[ev.proc], nota: ev.nota }] : [],
    })
    fila.add(() => um(db.from('appointments').update({ client_confirmed_at: maisMin(fimAtend, int(60, 600)) }).eq('id', id), 'datar a avaliação'))
  }
  if (ev.produto) await venderProduto(ev, fimAtend)
}

async function registrarInjetaveis(apptId, clienteId, unidadeId, prof, ev) {
  const pontos = [[0.44, 0.24], [0.5, 0.23], [0.56, 0.24], [0.47, 0.3], [0.53, 0.3], [0.5, 0.33], [0.34, 0.37], [0.33, 0.4], [0.66, 0.37], [0.67, 0.4]]
    .slice(0, ev.proc === 'toxinaFull' ? 10 : 7)
    .map(([x, y], i) => ({ id: `p${i}`, x, y, product: 'Toxina botulínica', dose: i < 3 ? 4 : i < 6 ? 5 : 3, unit: 'U', applied: null, view: 'rosto_f' }))
  const mapa = await um(db.from('injectable_maps').insert({
    tenant_id: estado.tenantId, client_id: clienteId, branch_id: unidadeId, name: ev.proc === 'toxinaFull' ? 'Toxina · full face' : 'Toxina · terço superior',
    view: 'rosto_f', points: pontos, updated_by: prof.userId, created_at: maisMin(ev.quando, 5), updated_at: maisMin(ev.quando, 5),
  }).select('id').single(), 'planejamento de injetáveis')
  const aplicados = pontos.map(p => ({ ...p, applied: p.dose, atendimento: apptId }))
  const totais = [{ product: 'Toxina botulínica', unit: 'U', planned: aplicados.reduce((s, p) => s + p.dose, 0), applied: aplicados.reduce((s, p) => s + p.dose, 0) }]
  await rpc('injetavel_registrar_aplicacao', {
    p_mapa: mapa.id, p_cliente: clienteId, p_agendamento: apptId, p_profissional: prof.userId, p_view: 'rosto_f',
    p_points: aplicados, p_totals: totais, p_notes: 'Aplicação conforme planejamento.', p_atualizar: true,
  })
}

async function venderProduto(ev, quando) {
  const T = estado.tenantId
  const U = estado.unidades[ev.unidade]
  const p = PRODUTO[ev.produto]
  const vendedor = ator(ev.prof)
  const metodo = chance(0.6) ? 'PIX' : 'CREDIT_CARD'
  const r = await rpc('produto_vender_itens', {
    p_tenant: T, p_cliente: estado.clientes[ev.cliente], p_unidade: U.id, p_ator: ator(recepcao(ev.unidade)).userId, p_vendedor: vendedor.userId,
    p_itens: [{ product_id: estado.produtos[ev.produto], quantity: 1 }], p_desconto: 0,
    p_lancamentos: [{ amount: p.venda, payment_method: metodo, is_paid: true, due_date: null, notes: null, ...(metodo === 'CREDIT_CARD' ? { cartao_bandeira: 'VISA', maquininha_id: estado.maquininhaId } : {}) }],
  })
  const em = maisMin(quando, 5)
  fila.add(async () => {
    const vendas = await um(db.from('product_sales').select('id, stock_movement_id').eq('tenant_id', T).eq('client_id', estado.clientes[ev.cliente])
      .eq('product_id', estado.produtos[ev.produto]).order('created_at', { ascending: false }).limit(1), 'ler a venda')
    const v = vendas?.[0]
    if (!v) return
    await um(db.from('product_sales').update({ sold_at: em, created_at: em }).eq('id', v.id), 'datar a venda')
    if (v.stock_movement_id) await um(db.from('stock_movements').update({ created_at: em }).eq('id', v.stock_movement_id), 'datar a saída')
    await um(db.from('stock_movements').update({ created_at: em }).eq('reference', v.id), 'datar a saída')
    await um(db.from('commission_lines').update({ created_at: em }).eq('product_sale_id', v.id), 'datar a linha')
    await um(db.from('comandas').update({ aberta_em: em }).eq('product_sale_id', v.id), 'datar a comanda')
    await datarLancamentos(q => q.eq('product_sale_id', v.id), em)
    await um(db.from('domain_events').update({ ocorrido_em: em, created_at: em, despachado_em: em }).eq('tenant_id', T).eq('entidade_id', v.id), 'datar os fatos')
  })
  return r
}

async function venderPacote(ev) {
  const T = estado.tenantId
  const U = estado.unidades[ev.unidade]
  const pc = PACOTES.find(p => p.k === ev.pacote)
  const clienteId = estado.clientes[ev.cliente]
  const sessoesTabela = Object.entries(pc.itens).flatMap(([k, q]) => Array(q).fill(k))
  const tabela = sessoesTabela.reduce((s, k) => s + PROC[k].preco, 0)
  // Rateio pelo preço de tabela, como o `sessoesDoPacote`: a última fecha a conta.
  let soma = 0
  const sessoes = sessoesTabela.map((k, i) => {
    const preco = i < sessoesTabela.length - 1 ? r2(Math.floor(pc.preco * PROC[k].preco / tabela * 100) / 100) : r2(pc.preco - soma)
    soma = r2(soma + preco)
    return { procedure_id: estado.procedimentos[k], preco }
  })
  const forma = wpick([['CREDITON', 50], ['PIX', 30], ['CREDIARIO', 20]])
  let lancamentos
  if (forma === 'CREDIARIO') {
    const entrada = r2(Math.round(pc.preco * 0.3))
    const saldo = r2(pc.preco - entrada); const n = 3; const grupo = randomUUID()
    lancamentos = [{ amount: entrada, payment_method: 'PIX', is_paid: true, due_date: null, notes: `Entrada — ${pc.nome}`, sufixo: 'entrada' }]
    for (let k = 1; k <= n; k++) {
      const valor = k < n ? r2(Math.floor(saldo / n * 100) / 100) : r2(saldo - Math.floor(saldo / n * 100) / 100 * (n - 1))
      lancamentos.push({ amount: valor, payment_method: null, is_paid: false, due_date: meioDia(maisMeses(ev.dia, k)), notes: `Parcela ${k}/${n} — ${pc.nome}`, sufixo: `Parcela ${k}/${n}`, parcela_numero: k, parcela_total: n, parcela_grupo: grupo })
    }
  } else if (forma === 'PIX') {
    lancamentos = [{ amount: pc.preco, payment_method: 'PIX', is_paid: true, due_date: null, notes: null }]
  } else {
    lancamentos = [{ amount: pc.preco, payment_method: 'CREDIT_CARD', is_paid: true, due_date: null, notes: null, cartao_vezes: int(3, 6), cartao_bandeira: pick(['VISA', 'MASTERCARD', 'ELO']), maquininha_id: estado.maquininhaId }]
  }
  const r = await rpc('pacote_vender_com_equipe', {
    p_tenant: T, p_cliente: clienteId, p_pacote: estado.pacotes_catalogo[pc.k], p_unidade: U.id, p_ator: ator(recepcao(ev.unidade)).userId,
    p_vendedor: ator(ev.vendedor).userId, p_responsavel: null, p_lancamentos: lancamentos, p_sessoes: sessoes, p_desconto: 0,
  })
  const cp = typeof r === 'string' ? r : (await um(db.from('client_packages').select('id').eq('client_id', clienteId).eq('package_id', estado.pacotes_catalogo[pc.k]).order('purchased_at', { ascending: false }).limit(1), 'ler o pacote vendido'))[0].id
  estado.pacotes[ev.id] = cp
  salvarEstado()
  const em = ev.quando
  fila.add(async () => {
    await um(db.from('client_packages').update({ purchased_at: em, expires_at: maisDias(em, pc.validade) }).eq('id', cp), 'datar o pacote')
    await um(db.from('commission_lines').update({ created_at: em }).eq('client_package_id', cp), 'datar a linha')
    await um(db.from('comandas').update({ aberta_em: em }).eq('client_package_id', cp), 'datar a comanda')
    const docs = await um(db.from('issued_documents').select('id').eq('client_package_id', cp), 'contratos do pacote')
    if (docs.length) {
      await um(db.from('issued_documents').update({ created_at: em }).in('id', docs.map(d => d.id)), 'datar o contrato')
      await um(db.from('domain_events').update({ ocorrido_em: em, created_at: em, despachado_em: em }).eq('tenant_id', T).in('entidade_id', docs.map(d => d.id)), 'datar os fatos')
    }
    await datarLancamentos(q => q.eq('client_package_id', cp), em)
    await um(db.from('domain_events').update({ ocorrido_em: em, created_at: em, despachado_em: em }).eq('tenant_id', T).eq('entidade_id', cp), 'datar os fatos')
  })
}

async function venderPrePago(ev) {
  const T = estado.tenantId
  const U = estado.unidades[ev.unidade]
  const pr = PROC[ev.proc]
  const total = r2(pr.preco * ev.qtd * 0.9)
  const unidades = Array.from({ length: ev.qtd }, (_, i) => ({ preco: i < ev.qtd - 1 ? r2(Math.floor(total / ev.qtd * 100) / 100) : r2(total - Math.floor(total / ev.qtd * 100) / 100 * (ev.qtd - 1)) }))
  const desconto = r2(pr.preco * ev.qtd - total)
  await rpc('procedimento_vender_com_equipe', {
    p_tenant: T, p_cliente: estado.clientes[ev.cliente], p_procedimento: estado.procedimentos[ev.proc], p_unidade: U.id,
    p_ator: ator(ev.vendedor).userId, p_vendedor: ator(ev.vendedor).userId, p_quantidade: ev.qtd, p_desconto: desconto, p_validade_dias: 180,
    p_lancamentos: [{ amount: total, payment_method: 'PIX', is_paid: true, due_date: null, notes: null }], p_unidades: unidades,
  })
  const venda = (await um(db.from('procedure_sales').select('id').eq('tenant_id', T).eq('client_id', estado.clientes[ev.cliente]).order('sold_at', { ascending: false }).limit(1), 'ler a venda'))[0]
  const em = ev.quando
  fila.add(async () => {
    await um(db.from('procedure_sales').update({ sold_at: em, expires_at: maisDias(em, 180) }).eq('id', venda.id), 'datar o pré-pago')
    await um(db.from('commission_lines').update({ created_at: em }).eq('procedure_sale_id', venda.id), 'datar a linha')
    await um(db.from('comandas').update({ aberta_em: em }).eq('procedure_sale_id', venda.id), 'datar a comanda')
    await datarLancamentos(q => q.eq('procedure_sale_id', venda.id), em)
    await um(db.from('domain_events').update({ ocorrido_em: em, created_at: em, despachado_em: em }).eq('tenant_id', T).eq('entidade_id', venda.id), 'datar os fatos')
  })
}

async function reposicao(ev) {
  const U = estado.unidades[ev.unidade]
  for (const p of PRODUTOS) {
    const id = estado.produtos[p.k]
    const bps = await um(db.from('branch_product_stock').select('current_stock').eq('product_id', id).eq('branch_id', U.id).maybeSingle(), 'saldo')
    const atual = Number(bps?.current_stock ?? 0)
    if (atual > p.min) continue
    const qtd = p.alvo - Math.max(0, atual)
    const nf = String(notaFiscal++ + 3000)
    const lote = `L${ev.dia.slice(2, 4)}${ev.dia.slice(5, 7)}${String(PRODUTOS.indexOf(p) + 10)}`
    await rpc('estoque_entrada', {
      p_produto: id, p_unidade: U.id, p_quantidade: qtd, p_custo: p.custo, p_observacao: 'Reposição semanal', p_lote: lote,
      p_validade: `${maisMeses(ev.dia, p.cat === 'Injetáveis' ? 14 : 18)}T12:00:00-03:00`, p_autor: ator(ev.unidade === 'J' ? 'renata' : 'paula').nome,
      p_fornecedor: FORNECEDORES[p.forn], p_nota_fiscal: nf, p_marca: p.marca,
    })
    await datarEntrada(id, U.id, ev.quando)
    await despesa(ev.unidade, { categoria: 'Compra de estoque', descricao: `${p.nome} (${qtd} ${p.unit})`, valor: p.custo * qtd, dia: ev.dia, forma: 'BOLETO', fornecedor: FORNECEDORES[p.forn], nf, hora: 8 * 60 + 30 })
  }
}

async function historia() {
  await lerProdutos()
  // O contrato de pacote AVISA em vez de barrar o início da sessão (configuração
  // da rede em Documentos): a demonstração não colhe assinatura de verdade.
  if (!estado.contratoAvisa) {
    await um(db.from('document_templates').update({ enforcement: 'AVISA' }).eq('tenant_id', estado.tenantId).eq('system_key', 'CONTRATO_PACOTE_PADRAO'), 'contrato de pacote')
    await um(db.from('issued_documents').update({ enforcement: 'AVISA' }).eq('tenant_id', estado.tenantId).eq('kind', 'CONTRATO_PACOTE').eq('enforcement', 'BLOQUEIA'), 'contratos emitidos')
    estado.contratoAvisa = true
    salvarEstado()
  }
  const eventos = planejar()
  const porUnidade = { J: eventos.filter(e => e.unidade === 'J'), M: eventos.filter(e => e.unidade === 'M') }
  console.log(`  eventos: J ${porUnidade.J.length}, M ${porUnidade.M.length}`)
  let feitos = 0
  let parar = null
  const t0 = Date.now()
  FICHA = await (async () => {
    const f = await um(db.from('forms').select('id, name, schema').eq('tenant_id', estado.tenantId).eq('tipo', 'PRE_ATENDIMENTO').maybeSingle(), 'ficha de saúde')
    return f ? { formId: f.id, nome: f.name, rows: f.schema.rows } : null
  })()
  async function pista(u) {
    const lista = porUnidade[u]
    let i = estado.cursores[u] ?? 0
    const primeiro = i
    for (; i < lista.length; i++) {
      if (feitos >= PARAR_EM || parar) break
      const ev = { ...lista[i], retomar: i === primeiro && i > 0 }
      rnd = mulberry32(100000 + i * 7 + (u === 'J' ? 1 : 2))
      try {
        if (ev.tipo === 'atendimento') await atendimento(ev)
        else if (ev.tipo === 'pacote') await venderPacote(ev)
        else if (ev.tipo === 'prepago') await venderPrePago(ev)
        else if (ev.tipo === 'reposicao') await reposicao(ev)
      } catch (e) {
        console.error(`  ✖ ${u} #${i} ${ev.tipo} ${ev.quando} ${ev.proc ?? ev.pacote ?? ''}: ${e.message}`)
        estado.cursores[u] = i
        salvarEstado()
        parar = e
        break
      }
      estado.cursores[u] = i + 1
      feitos++
      if (feitos % 50 === 0) {
        salvarEstado()
        const s = (Date.now() - t0) / 1000
        console.log(`  … ${feitos} eventos (${Math.round(s)} s; J ${estado.cursores.J ?? 0}/${porUnidade.J.length}, M ${estado.cursores.M ?? 0}/${porUnidade.M.length}; fila ${fila.espera.length})`)
      }
      if (fila.espera.length > 200) await fila.vazia()
    }
    salvarEstado()
    return i >= lista.length
  }
  const [a, b] = await Promise.all([pista('J'), pista('M')])
  await fila.vazia()
  salvarEstado()
  if (fila.erros.length) console.log(`  ⚠ ${fila.erros.length} erros na fila de datas`)
  if (parar) throw parar
  if (a && b) feita('historia')
  else { console.log('  parou antes do fim (--ate).'); process.exit(0) }
}

// ─── 8. Depois da história: parcelas, despesas, comissões, resgates, CRM ────
async function parcelas() {
  // O crediário: as parcelas vencidas foram recebidas no vencimento (menos duas, em atraso).
  const T = estado.tenantId
  const unidades = Object.values(estado.unidades).map(u => u.id)
  const abertas = await um(db.from('financial_transactions').select('id, due_date, branch_id').in('branch_id', unidades)
    .eq('type', 'INCOME').eq('is_paid', false).not('parcela_numero', 'is', null).lt('due_date', AGORA.toISOString()).order('due_date'), 'parcelas vencidas')
  const atrasadas = new Set(abertas.slice(-2).map(p => p.id))
  rnd = mulberry32(4242)
  for (const p of abertas) {
    if (atrasadas.has(p.id)) continue
    const quando = maisMin(p.due_date, int(-180, 120))
    const recebe = Object.values(estado.equipe).find(e => e.nome === (p.branch_id === estado.unidades.J.id ? 'Bruna Lopes' : 'Larissa Teixeira'))
    await um(db.from('financial_transactions').update({ is_paid: true, paid_at: quando, updated_at: quando, payment_method: 'PIX', recebido_por: recebe.userId }).eq('id', p.id).eq('is_paid', false), 'receber a parcela')
    await datarPorTransacao([p.id], quando)
  }
  void T
  feita('parcelas')
}

async function despesas() {
  const meses = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
  rnd = mulberry32(9090)
  const fixas = {
    J: [['Aluguel', 'Aluguel e condomínio', 16800, '05', 'BOLETO'], ['Salários', 'Folha de pagamento da equipe', 21400, '05', 'PIX'], ['Contas (energia, água, internet)', 'Energia, água e internet', 2350, '10', 'BOLETO'],
      ['Marketing', 'Anúncios e produção de conteúdo', 3200, '15', 'CREDIT_CARD'], ['Material de consumo (limpeza, copa)', 'Limpeza, copa e lavanderia', 890, '20', 'PIX'], ['Outro', 'Contabilidade', 1250, '10', 'BOLETO'], ['Outro', 'Sistema de gestão', 499, '12', 'CREDIT_CARD']],
    M: [['Aluguel', 'Aluguel e condomínio', 11900, '05', 'BOLETO'], ['Salários', 'Folha de pagamento da equipe', 13600, '05', 'PIX'], ['Contas (energia, água, internet)', 'Energia, água e internet', 1780, '10', 'BOLETO'],
      ['Marketing', 'Anúncios e produção de conteúdo', 2100, '15', 'CREDIT_CARD'], ['Material de consumo (limpeza, copa)', 'Limpeza, copa e lavanderia', 640, '20', 'PIX']],
  }
  for (const m of meses) {
    for (const [u, lista] of Object.entries(fixas)) {
      for (const [categoria, descricao, valor, dia, forma] of lista) {
        const data = `${m}-${dia}`
        const variacao = categoria.startsWith('Contas') || categoria.startsWith('Material') ? 0.9 + rnd() * 0.2 : 1
        const pago = data < HOJE
        await despesa(u, { categoria, descricao: `${descricao} (${m.slice(5)}/${m.slice(0, 4)})`, valor: valor * variacao, dia: data, pago, forma })
      }
    }
  }
  await despesa('J', { categoria: 'Manutenção', descricao: 'Manutenção preventiva do laser', valor: 2800, dia: '2026-08-18', forma: 'PIX', fornecedor: 'Técnica Laser Assistência' })
  await despesa('M', { categoria: 'Equipamentos', descricao: 'Aparelho de radiofrequência (entrada)', valor: 6500, dia: '2026-07-03', forma: 'BOLETO', fornecedor: 'BioEstética Insumos' })
  await despesa('M', { categoria: 'Manutenção', descricao: 'Ar-condicionado das salas', valor: 780, dia: '2026-10-22', forma: 'PIX' })
  await despesa('J', { categoria: 'Material de escritório', descricao: 'Papelaria e impressos', valor: 320, dia: '2026-09-09', forma: 'PIX' })
  feita('despesas')
}

async function comissoes() {
  const T = estado.tenantId
  const meses = [['2026-06-30', '2026-07-05'], ['2026-07-31', '2026-08-05'], ['2026-08-31', '2026-09-04'], ['2026-09-30', '2026-10-05'], ['2026-10-31', '2026-11-05']]
  for (const [fimDoMes, pagoEm] of meses) {
    for (const p of QUEM_ATENDE) {
      for (const u of p.atende) {
        const prof = ator(p.k)
        const marcos = ator('marcos')
        const { data, error } = await db.rpc('comissao_fechar', {
          p_tenant: T, p_profissional: prof.userId, p_unidade: estado.unidades[u].id, p_fim: `${fimDoMes}T23:59:59-03:00`, p_ator: marcos.userId, p_metodo: 'PIX',
        })
        if (error) { if (/Nada a pagar/.test(error.message)) continue; falhou('fechar a comissão', error) }
        const quando = iso(pagoEm, 16 * 60)
        const payouts = await um(db.from('commission_payouts').select('id, transaction_id').eq('tenant_id', T).eq('professional_id', prof.userId)
          .eq('branch_id', estado.unidades[u].id).order('paid_at', { ascending: false }).limit(1), 'ler o pagamento')
        const po = payouts[0]
        await um(db.from('commission_payouts').update({ paid_at: quando }).eq('id', po.id), 'datar o pagamento')
        await um(db.from('commissions').update({ paid_at: quando }).eq('payout_id', po.id), 'datar as comissões pagas')
        await um(db.from('financial_transactions').update({ paid_at: quando, created_at: quando, updated_at: quando, due_date: meioDia(pagoEm) }).eq('id', po.transaction_id), 'datar a despesa da comissão')
        await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('tenant_id', T).in('entidade_id', [po.id, po.transaction_id]), 'datar os fatos')
        void data
      }
    }
  }
  feita('comissoes')
}

async function resgates() {
  const T = estado.tenantId
  const recompensas = await um(db.from('loyalty_rewards').select('id, name, points_cost').eq('tenant_id', T).order('points_cost'), 'recompensas')
  rnd = mulberry32(5151)
  let feitos = 0
  for (const c of CLIENTES) {
    if (feitos >= 12) break
    const conta = await um(db.from('loyalty_accounts').select('id').eq('client_id', estado.clientes[c.i]).maybeSingle(), 'conta')
    if (!conta) continue
    const tx = await um(db.from('loyalty_transactions').select('points').eq('loyalty_account_id', conta.id), 'pontos')
    const saldo = tx.reduce((s, t) => s + t.points, 0)
    const cabe = recompensas.filter(r => r.points_cost <= saldo)
    if (!cabe.length || !chance(0.5)) continue
    const rec = pick(cabe)
    const quando = iso(somaDias(HOJE, -int(3, 40)), int(10, 18) * 60)
    await rpc('resgatar_recompensa', { p_tenant: T, p_cliente: estado.clientes[c.i], p_recompensa: rec.id, p_unidade: estado.unidades[c.unidade].id, p_ator: ator(recepcao(c.unidade)).nome })
    const v = (await um(db.from('loyalty_vouchers').select('id').eq('client_id', estado.clientes[c.i]).order('created_at', { ascending: false }).limit(1), 'voucher'))[0]
    await um(db.from('loyalty_vouchers').update({ created_at: quando, expires_at: maisDias(quando, 60) }).eq('id', v.id), 'datar o voucher')
    await um(db.from('loyalty_transactions').update({ created_at: quando }).eq('voucher_id', v.id), 'datar o resgate')
    await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('tenant_id', T).eq('entidade_id', v.id), 'datar os fatos')
    feitos++
  }
  estado.resgates = feitos
  feita('resgates')
}

async function crm() {
  const T = estado.tenantId
  const etapas = await um(db.from('crm_stages').select('id, name, outcome').eq('tenant_id', T), 'etapas')
  const etapa = Object.fromEntries(etapas.map(e => [e.name, e]))
  const motivos = await um(db.from('crm_motivos_perda').select('id, nome').eq('tenant_id', T), 'motivos')
  rnd = mulberry32(6262)
  const donos = ['bruna', 'larissa', 'renata', 'paula']
  const origens = [['Instagram', 30], ['Indicação', 22], ['Meta Ads', 16], ['Google Ads', 10], ['WhatsApp', 12], ['Site', 6], ['Evento', 4]]
  const interesses = ['toxina', 'labial', 'bioestimulador', 'limpeza', 'depPernas', 'crio', 'drenagem', 'microagulhamento', 'fios']
  const usados = new Set(CLIENTES.map(c => c.nome))
  let n = 0
  const ganhos = CLIENTES.filter(c => c.chegou).slice(0, 14)
  const plano = [
    ...Array(9).fill('Novo'), ...Array(7).fill('Em contato'), ...Array(6).fill('Avaliação'), ...Array(6).fill('Em negociação'),
    ...Array(4).fill('Agendado'), ...ganhos.map(() => 'Fechado'), ...Array(8).fill('Perdido'),
  ]
  const ordemEtapas = ['Novo', 'Em contato', 'Avaliação', 'Em negociação', 'Agendado', 'Fechado']
  for (const destino of plano) {
    const ganho = destino === 'Fechado' ? ganhos[n % ganhos.length] : null
    let nome = ganho?.nome
    while (!nome) { const x = `${pick(NOMES_F)} ${pick(SOBRENOMES)}`; if (!usados.has(x)) { usados.add(x); nome = x } }
    const proc = pick(interesses)
    const criado = ganho ? maisDias(iso(ganho.chegou, 10 * 60), -int(3, 12)) : iso(somaDias(HOJE, destino === 'Perdido' ? -int(20, 90) : -int(1, 35)), int(9, 19) * 60)
    const dono = ator(pick(donos))
    const partes = semAcento(nome).split(' ')
    const lead = await um(db.from('leads').insert({
      tenant_id: T, branch_id: null, name: nome, phone: ganho ? ganho.telefone : telefone(5000 + n), email: ganho ? ganho.email : `${partes[0]}.${partes[partes.length - 1]}.lead@${DOMINIO}`,
      source: wpick(origens), notes: `Interesse em ${PROC[proc].nome.toLowerCase()}.`, value: PROC[proc].preco || 300,
      crm_stage_id: etapa[destino].id, owner_id: dono.userId, client_id: ganho ? estado.clientes[ganho.i] : null, created_at: criado, updated_at: criado,
      ...(destino === 'Perdido' ? { motivo_perda_id: pick(motivos).id, perdido_em: maisDias(criado, int(3, 15)) } : {}),
    }).select('id').single(), 'oportunidade')
    await um(db.from('lead_procedures').insert({ lead_id: lead.id, procedure_id: estado.procedimentos[proc] }), 'procedimento de interesse').catch(() => null)
    const eventos = [{ tenant_id: T, lead_id: lead.id, type: 'CREATED', to_stage_id: etapa.Novo.id, to_stage_name: 'Novo', actor_user_id: dono.userId, actor_name: dono.nome, created_at: criado }]
    const ate = destino === 'Perdido' ? ordemEtapas.indexOf(pick(['Em contato', 'Avaliação', 'Em negociação'])) : ordemEtapas.indexOf(destino)
    let t = criado
    let de = etapa.Novo
    for (let k = 1; k <= ate; k++) {
      t = maisDias(t, rnd() * 3 + 0.2)
      if (t > AGORA.toISOString()) break
      const para = etapa[ordemEtapas[k]]
      eventos.push({ tenant_id: T, lead_id: lead.id, type: 'STAGE_CHANGED', from_stage_id: de.id, from_stage_name: de.name, to_stage_id: para.id, to_stage_name: para.name, actor_user_id: dono.userId, actor_name: dono.nome, created_at: t })
      de = para
    }
    if (destino === 'Perdido') {
      const em = maisDias(t, 2) > AGORA.toISOString() ? AGORA.toISOString() : maisDias(t, 2)
      eventos.push({ tenant_id: T, lead_id: lead.id, type: 'STAGE_CHANGED', from_stage_id: de.id, from_stage_name: de.name, to_stage_id: etapa.Perdido.id, to_stage_name: 'Perdido', actor_user_id: dono.userId, actor_name: dono.nome, created_at: em })
      await um(db.from('leads').update({ perdido_em: em, updated_at: em }).eq('id', lead.id), 'datar a perda')
    } else await um(db.from('leads').update({ updated_at: t }).eq('id', lead.id), 'datar a oportunidade')
    await um(db.from('lead_events').insert(eventos), 'linha do tempo da oportunidade')
    n++
  }
  estado.oportunidades = n
  feita('crm')
}

// Os fatos (domain_events) que as funções gravaram com a hora da rodada e que
// não têm ligação direta com o que foi datado: o movimento de estoque (pelo
// produto, o tipo e o saldo), o cliente criado (a ficha), o resto (o dia de
// abertura da rede). Ficam marcados como despachados: são passado.
async function fatos() {
  const T = estado.tenantId
  let total = 0
  for (let volta = 0; volta < 60; volta++) {
    const lote = await um(db.from('domain_events').select('id, nome, entidade_id, dados').eq('tenant_id', T)
      .gt('created_at', estado.inicioDaRodada).order('id').limit(500), 'fatos da rodada')
    if (!lote.length) break
    for (const f of lote) {
      fila.add(async () => {
        let quando = null
        if (f.nome === 'estoque.movimentado' && f.dados?.produtoId) {
          const m = await um(db.from('stock_movements').select('created_at').eq('product_id', f.dados.produtoId).eq('type', f.dados.tipo)
            .eq('balance_after', f.dados.saldoApos).order('created_at').limit(1), 'movimento do fato')
          quando = m?.[0]?.created_at ?? null
        } else if (f.dados?.clienteId) {
          const c = await um(db.from('clients').select('created_at').eq('id', f.dados.clienteId).maybeSingle(), 'cliente do fato')
          quando = c?.created_at ?? null
        }
        quando = quando && quando < estado.inicioDaRodada ? quando : NASCEU_EM
        await um(db.from('domain_events').update({ ocorrido_em: quando, created_at: quando, despachado_em: quando }).eq('id', f.id), 'datar o fato')
      })
    }
    await fila.vazia()
    total += lote.length
  }
  console.log(`  fatos datados: ${total}`)
  feita('fatos')
}

// ─── 9. Os logins: entrar com cada um e gravar o arquivo ────────────────────
const NOMES_MODULO = {
  agenda: 'Agenda', atendimento: 'Atendimento', clients: 'Clientes', loyalty: 'Fidelidade', medical_records: 'Prontuário', documents: 'Documentos',
  procedures: 'Procedimentos', stock: 'Estoque', financial: 'Financeiro', cashier: 'PDV', crm: 'CRM', marketing: 'Marketing', reports: 'Relatórios',
  team: 'Equipe', forms: 'Fichas', roles: 'Cargos', settings: 'Configurações', automations: 'Automações', copilot: 'Copilot',
}
async function credenciais() {
  const T = estado.tenantId
  const cargos = await um(db.from('tenant_roles').select('id, key, label').eq('tenant_id', T), 'cargos')
  const perms = await um(db.from('role_permissions').select('role_id, module, level').in('role_id', cargos.map(c => c.id)), 'permissões')
  const login = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const linhas = []
  const falhas = []
  for (const p of EQUIPE) {
    const e = estado.equipe[p.k]
    const c = cargos.find(x => x.key === p.cargo)
    const { data, error } = await login.auth.signInWithPassword({ email: e.email, password: e.senha })
    if (error || !data?.session) falhas.push(`${e.email}: ${error?.message ?? 'sem sessão'}`)
    else await login.auth.signOut()
    let acesso
    if (p.cargo === 'NETWORK_ADMIN') acesso = 'Tudo (cargo de sistema Admin da rede)'
    else {
      const meus = perms.filter(x => x.role_id === c.id)
      const g = meus.filter(x => x.level === 'MANAGE').map(x => NOMES_MODULO[x.module] ?? x.module).sort()
      const v = meus.filter(x => x.level === 'VIEW').map(x => NOMES_MODULO[x.module] ?? x.module).sort()
      acesso = [g.length ? `Gerenciar: ${g.join(', ')}` : null, v.length ? `Ver: ${v.join(', ')}` : null].filter(Boolean).join('. ')
    }
    const onde = p.unidades ? p.unidades.map(u => UNIDADES[u].nome).join(' e ') : 'A rede inteira'
    const atende = p.atende ? ` Atende em ${p.atende.map(u => UNIDADES[u].nome).join(' e ')}.` : ''
    linhas.push(`| ${e.nome} | ${c.label} (${onde}). ${acesso}.${atende} | ${e.email} | \`${e.senha}\` |`)
  }
  const clientes = []
  for (const a of Object.values(estado.acessos)) {
    const { data, error } = await login.auth.signInWithPassword({ email: a.email, password: a.senha })
    if (error || !data?.session) falhas.push(`${a.email}: ${error?.message ?? 'sem sessão'}`)
    else await login.auth.signOut()
    clientes.push(`| ${a.nome} | ${a.email} | \`${a.senha}\` |`)
  }
  const u = estado.unidades
  const texto = [
    '# Clínica Aurora: logins da rede de demonstração', '',
    'https://app.bellarisos.com', '',
    `Rede fictícia criada em ${HOJE} para o marketing. Unidades: ${u.J.nome} (endereço /${u.J.slug}) e ${u.M.nome} (/${u.M.slug}). Plano ${estado.plano}, em cortesia.`,
    'Todos os nomes, telefones, e-mails e documentos são inventados.', '',
    '## Equipe', '',
    '| Nome | O que acessa | E-mail | Senha |', '|---|---|---|---|', ...linhas, '',
    '## App do cliente', '',
    `Entram pelo mesmo endereço; o portal abre em https://app.bellarisos.com/${u.J.slug}/cliente.`, '',
    '| Nome | E-mail | Senha |', '|---|---|---|', ...clientes, '',
  ].join('\n')
  fs.writeFileSync(ARQ_CREDENCIAIS, texto)
  console.log(`✔ logins conferidos: ${EQUIPE.length + clientes.length - falhas.length} de ${EQUIPE.length + clientes.length}`)
  if (falhas.length) console.log('  ✖ não entraram:', falhas.join('; '))
}

// ─── Simulação: o plano sem gravar nada ─────────────────────────────────────
function simular() {
  const eventos = planejar()
  const porMes = {}
  for (const e of eventos) {
    const m = e.dia.slice(0, 7)
    porMes[m] = porMes[m] ?? { feitos: 0, faltas: 0, cancel: 0, futuros: 0, receita: 0, pacotes: 0 }
    if (e.tipo === 'pacote') { porMes[m].pacotes++; porMes[m].receita += PACOTES.find(p => p.k === e.pacote).preco }
    if (e.tipo !== 'atendimento') continue
    if (e.desfecho === 'COMPLETED') { porMes[m].feitos++; if (!e.pacote) porMes[m].receita += e.preco - (e.desconto ?? 0) }
    if (e.desfecho === 'NO_SHOW') porMes[m].faltas++
    if (e.desfecho === 'CANCELLED') porMes[m].cancel++
    if (e.desfecho === 'FUTURO') porMes[m].futuros++
  }
  console.table(porMes)
  console.log('eventos:', eventos.length, 'atendimentos:', eventos.filter(e => e.tipo === 'atendimento').length)
}

// ─── Principal ──────────────────────────────────────────────────────────────
async function main() {
  if (SIMULAR) return simular()
  if (CONTINUAR) {
    if (!fs.existsSync(ARQ_ESTADO)) throw new Error('Não há estado para continuar.')
    estado = JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8'))
    estado.cursores = estado.cursores ?? {}
    estado.pacotes = estado.pacotes ?? {}
    if (!estado.agora) { estado.agora = AGORA.toISOString(); salvarEstado() }
  } else if (ARQ_ESTADO && fs.existsSync(ARQ_ESTADO)) {
    throw new Error(`Já há um estado em ${ARQ_ESTADO}: use --continuar, ou apague o arquivo se a rede não existe mais.`)
  }
  if (!estado.agora) estado.agora = AGORA.toISOString()
  if (!estado.inicioDaRodada) estado.inicioDaRodada = new Date(AGORA.getTime() - 60_000).toISOString()
  console.log(`${LOCAL ? 'Banco LOCAL' : `Projeto ${PROJETO}`}; hoje ${HOJE}.`)
  if (!fase('rede')) await criarRede()
  if (!fase('estrutura')) await estrutura()
  if (!fase('equipe')) await equipe()
  if (!fase('catalogo')) await catalogo()
  if (!fase('clientes')) await clientes()
  if (!fase('credenciais')) { await credenciais(); estado.fases.credenciais = true; salvarEstado() }
  if (!fase('historia')) await historia()
  if (!fase('parcelas')) await parcelas()
  if (!fase('despesas')) await despesas()
  if (!fase('comissoes')) await comissoes()
  if (!fase('resgates')) await resgates()
  if (!fase('crm')) await crm()
  if (!fase('fatos')) await fatos()
  await credenciais()
  console.log(`Pronto. Rede ${estado.tenantId}.`)
}
main().catch(e => { console.error('✖', e.message); salvarEstado(); process.exit(1) })

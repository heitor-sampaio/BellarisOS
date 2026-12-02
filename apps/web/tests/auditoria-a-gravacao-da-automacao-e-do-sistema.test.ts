import { describe, it, expect, vi } from 'vitest'
import { comAtor, CABECALHO_DO_ATOR } from '@estetica-os/nucleo/lib/supabase/ator-da-escrita'

/**
 * D3 da 63ª simulação (plataforma AD-05: "O que ninguém fez (rotina automática,
 * webhook) aparece como 'O sistema'"; automacoes AX-08). A Cleide agendou; a
 * automação "Agendou: o card muda de etapa" moveu o card, e a Auditoria disse
 * que foi a Cleide. O motor roda no `after()` da requisição dela, e o cliente
 * de serviço punha em toda escrita o `x-bellaris-ator` com o login da
 * requisição. O que a automação grava (mover o card, o desfecho, a tag, o
 * responsável, a mensagem, o aviso, a anotação) não leva o login de ninguém:
 * o banco grava "O sistema", como quando o cron roda a mesma automação.
 */

/** O cabeçalho que a escrita levaria ao banco, pelo mesmo `comAtor` do cliente de serviço. */
async function atorDaEscritaAgora(): Promise<string | null> {
  let visto: string | null = 'não escreveu'
  const base: typeof fetch = async (_input, init) => {
    visto = new Headers(init?.headers).get(CABECALHO_DO_ATOR)
    return new Response('{}')
  }
  await comAtor(base, async () => 'auth-da-cleide')('https://banco/rest/v1/leads', { method: 'PATCH' })
  return visto
}

const vistoNasAcoes: Record<string, string | null> = {}
const registrar = (acao: string) => async () => { vistoNasAcoes[acao] = await atorDaEscritaAgora(); return { feito: true } }

type Linha = Record<string, unknown>
const banco: Record<string, Linha[]> = {}
function construtor(tabela: string) {
  const filtros: [string, unknown][] = []
  let patch: Linha | null = null
  let inserir: Linha | Linha[] | null = null
  let contarSo = false
  let uma = false
  const b: Record<string, unknown> = {}
  const encadear = (op: string) => (...args: unknown[]) => {
    if (op === 'eq') filtros.push([args[0] as string, args[1]])
    if (op === 'update') patch = args[0] as Linha
    if (op === 'insert') inserir = args[0] as Linha | Linha[]
    if (op === 'select' && (args[1] as { head?: boolean } | undefined)?.head) contarSo = true
    if (op === 'maybeSingle' || op === 'single') uma = true
    return b
  }
  for (const op of ['select', 'eq', 'in', 'contains', 'gte', 'lte', 'neq', 'is', 'order', 'limit', 'maybeSingle', 'single', 'update', 'insert']) b[op] = encadear(op)
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    const linhas = (banco[tabela] ??= [])
    const casam = linhas.filter(l => filtros.every(([c, v]) => l[c] === v || (c === 'status' && v === 'ATIVA' && tabela === 'automations')))
    let r: unknown
    if (inserir) {
      const novas = (Array.isArray(inserir) ? inserir : [inserir]).map(l => ({ id: `run-${linhas.length + 1}`, ...l }))
      linhas.push(...novas)
      r = { data: uma ? novas[0] : novas, error: null }
    } else if (patch) {
      for (const l of casam) Object.assign(l, patch)
      r = { data: null, error: null }
    } else if (contarSo) r = { count: casam.length, error: null }
    else r = { data: uma ? (casam[0] ?? null) : casam, error: null }
    return Promise.resolve(r).then(ok, falhou)
  }
  return b
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor }) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo', fusoDaRede: async () => 'America/Sao_Paulo',
}))
vi.mock('@/lib/redes/bloqueio', () => ({ redeEstaBloqueada: async () => false }))
vi.mock('@estetica-os/nucleo/lib/planos/da-rede', () => ({ redeTemRecurso: async () => true }))
vi.mock('@/lib/automacoes/contexto', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/automacoes/contexto')>()),
  hidratarParaCaminhos: async () => undefined,
}))
vi.mock('@/lib/automacoes/gatilho-casa', () => ({ gatilhoCasa: async () => true }))
vi.mock('@/lib/automacoes/acoes', () => ({ notificarEquipe: registrar('avisar'), anotarNaLinhaDoTempo: registrar('anotar') }))
vi.mock('@/lib/automacoes/acoes-crm', () => ({
  moverDeEtapa: registrar('mover'), marcarDesfecho: registrar('desfecho'), adicionarTagAoCliente: registrar('tag'),
  removerTagDoCliente: registrar('tirar a tag'), definirResponsavel: registrar('responsavel'),
}))
vi.mock('@/lib/automacoes/acoes-mensagem', () => ({
  mandarMensagem: async () => { vistoNasAcoes.mensagem = await atorDaEscritaAgora(); return { resumo: { enviada: true } } },
  EnvioNaoSaiu: class extends Error {},
}))

const SEM_LIMITES = { silencioDe: '', silencioAte: '', tetoPorClienteDia: null }
const passo = (id: string, tipo: string, config: Linha = {}) => ({ id, tipo, nome: id, pos: { x: 0, y: 0 }, config })
const GRAFO = {
  nos: [
    passo('g1', 'gatilho.evento', { evento: 'agendamento.criado' }),
    passo('mover', 'acao.mover_etapa', { etapaId: 'etapa-agendou' }),
    passo('desfecho', 'acao.desfecho', { desfecho: 'ganho' }),
    passo('tag', 'acao.tag_cliente', { tag: 'Voltou' }),
    passo('tirar', 'acao.remover_tag', { tag: 'Sumida' }),
    passo('responsavel', 'acao.atribuir', { usuarioId: 'u1' }),
    passo('avisar', 'acao.notificar_equipe', { alvo: 'todos', titulo: 'Agendou', corpo: 'Agendou' }),
    passo('anotar', 'acao.anotar', { texto: 'Agendou' }),
    passo('mensagem', 'acao.mensagem', { canal: 'whatsapp', texto: 'Oi!' }),
  ],
  ligacoes: ['g1', 'mover', 'desfecho', 'tag', 'tirar', 'responsavel', 'avisar', 'anotar', 'mensagem']
    .slice(1).map((para, i, todos) => ({ id: `l${i}`, de: i === 0 ? 'g1' : todos[i - 1]!, para })),
}

function montar() {
  for (const k of Object.keys(banco)) delete banco[k]
  for (const k of Object.keys(vistoNasAcoes)) delete vistoNasAcoes[k]
  banco.automations = [{ id: 'auto1', tenant_id: 't1', nome: 'Agendou: o card muda de etapa', grafo: GRAFO, status: 'ATIVA', limites: SEM_LIMITES }]
  banco.automation_runs = []
  banco.automation_run_steps = []
}

describe('D3 da 63ª: o que a automação grava não leva o login de quem fez a requisição', () => {
  it('fora da automação, a escrita do servidor leva o login da requisição (o controle)', async () => {
    expect(await atorDaEscritaAgora()).toBe('auth-da-cleide')
  })

  it('o despacho do fato (o caminho do after() de quem agendou): toda ação grava sem o login', async () => {
    montar()
    const { despacharEvento } = await import('@/lib/automacoes/executar')
    await despacharEvento({
      id: 'ev1', nome: 'agendamento.criado', entidade: 'agendamento', entidadeId: 'ag1', dados: { clienteId: 'cl1' },
      atorNome: 'Cleide', atorTipo: 'usuario', origem: 'app', ocorridoEm: '2026-12-02T16:05:09.000Z', branchId: null,
    }, 't1')
    expect(Object.keys(vistoNasAcoes).sort(), 'todas as ações rodaram')
      .toEqual(['anotar', 'avisar', 'desfecho', 'mensagem', 'mover', 'responsavel', 'tag', 'tirar a tag'])
    expect(vistoNasAcoes).toEqual(Object.fromEntries(Object.keys(vistoNasAcoes).map(k => [k, null])))
  })

  it('a execução retomada (o cron, ou o "rodar de novo" pela tela): também sem o login', async () => {
    montar()
    banco.automation_runs!.push({
      id: 'run1', tenant_id: 't1', automation_id: 'auto1', evento_id: 'ev1', no_atual: 'mover',
      tentativas: 0, profundidade: 0, simulacao: false, status: 'esperando', contexto: { evento: { id: 'ev1', nome: 'agendamento.criado' } },
    })
    const { executarRun } = await import('@/lib/automacoes/executar')
    await executarRun('run1')
    expect(vistoNasAcoes.mover).toBeNull()
    expect(vistoNasAcoes.mensagem).toBeNull()
  })

  it('depois da automação, a requisição volta a gravar com o login dela', async () => {
    montar()
    const { executarRun } = await import('@/lib/automacoes/executar')
    banco.automation_runs!.push({
      id: 'run2', tenant_id: 't1', automation_id: 'auto1', evento_id: 'ev1', no_atual: 'mover',
      tentativas: 0, profundidade: 0, simulacao: false, status: 'esperando', contexto: {},
    })
    await executarRun('run2')
    expect(await atorDaEscritaAgora()).toBe('auth-da-cleide')
  })
})

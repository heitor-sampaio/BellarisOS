import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { MODELOS_DE_AUTOMACAO } from '@/lib/automacoes/modelos'
import { LIMITES_PADRAO } from '@estetica-os/types'

/**
 * Conferência das regras sem teste (17/12): o motor das automações.
 * MO-06 (o lembrete sai também para o confirmado), EV-12 (rede bloqueada: a
 * execução volta à fila sem perder a espera e o despacho não cria execução),
 * RX-06 (o agendamento que não carrega faz o passo e a execução falharem) e
 * QM-04 (sem automações no plano, a execução na fila para sem mandar).
 * Banco falso e mocks no molde de `automacoes-silencio-reconfere.test.ts`.
 */

type Linha = Record<string, unknown>
const banco: Record<string, Linha[]> = {}
/** Erro devolvido pela LEITURA de uma tabela (o PostgREST que falhou). */
const erroNaLeitura: Record<string, { message: string } | undefined> = {}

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
  for (const op of ['select', 'eq', 'in', 'contains', 'gte', 'lte', 'neq', 'is', 'order', 'limit', 'maybeSingle', 'single', 'update', 'insert']) {
    b[op] = encadear(op)
  }
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    const linhas = (banco[tabela] ??= [])
    const casam = linhas.filter(l => filtros.every(([c, v]) => l[c] === v))
    let r: unknown
    if (inserir) {
      const novas = (Array.isArray(inserir) ? inserir : [inserir]).map(l => ({ id: `id-${tabela}-${linhas.length + 1}`, ...l }))
      linhas.push(...novas)
      r = { data: uma ? novas[0] : novas, error: null }
    } else if (patch) {
      for (const l of casam) Object.assign(l, patch)
      r = { data: null, error: null }
    } else if (contarSo) {
      r = { count: casam.length, error: null }
    } else if (erroNaLeitura[tabela]) {
      r = { data: null, error: erroNaLeitura[tabela] }
    } else {
      r = { data: uma ? (casam[0] ?? null) : casam, error: null }
    }
    return Promise.resolve(r).then(ok, falhou)
  }
  return b
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor }) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo', fusoDaRede: async () => 'America/Sao_Paulo',
}))
const redeEstaBloqueada = vi.fn(async () => false)
vi.mock('@/lib/redes/bloqueio', () => ({ redeEstaBloqueada }))
const redeTemRecurso = vi.fn(async () => true)
vi.mock('@estetica-os/nucleo/lib/planos/da-rede', () => ({ redeTemRecurso }))
vi.mock('@/lib/automacoes/acoes', () => ({ notificarEquipe: vi.fn(), anotarNaLinhaDoTempo: vi.fn() }))
vi.mock('@/lib/automacoes/acoes-crm', () => ({
  moverDeEtapa: vi.fn(), marcarDesfecho: vi.fn(), adicionarTagAoCliente: vi.fn(), definirResponsavel: vi.fn(),
}))
const mandarMensagem = vi.fn(async () => ({ resumo: { enviada: true } }))
vi.mock('@/lib/automacoes/acoes-mensagem', () => ({ mandarMensagem }))

const modelo = MODELOS_DE_AUTOMACAO.find(m => m.chave === 'lembrete-antes-do-agendamento')!

/** 16/11, 09:00 em Brasília (12:00 UTC). */
const NOVE_DA_MANHA = '2026-11-16T12:00:00.000Z'

function montar(opcoes: { status?: string; agendadoPara?: string; noAtual?: string; tentativas?: number; statusDoRun?: string; rodarApos?: string | null } = {}) {
  const agendadoPara = opcoes.agendadoPara ?? NOVE_DA_MANHA
  for (const k of Object.keys(banco)) delete banco[k]
  for (const k of Object.keys(erroNaLeitura)) delete erroNaLeitura[k]
  banco.automations = [{
    id: 'auto1', tenant_id: 't1', nome: 'Lembrete antes do agendamento', grafo: modelo.grafo(), status: 'ATIVA',
    limites: { ...LIMITES_PADRAO, silencioDe: '21:00', silencioAte: '08:00', tetoPorClienteDia: null },
  }]
  banco.appointments = [{
    id: 'ag1', scheduled_at: agendadoPara, status: opcoes.status ?? 'SCHEDULED', price: 2000, client_id: 'cl1', branch_id: 'b1',
    professional_id: 'u1', procedures: { name: 'Bioestimulador' }, users: { name: 'Dra. Elisa' },
  }]
  banco.clients = [{ id: 'cl1', tenant_id: 't1', name: 'Isabela', phone: '62999990000', email: null, birth_date: null, gender: null, tags: [], is_active: true, branch_id: 'b1' }]
  banco.automation_run_steps = []
  banco.automation_runs = [{
    id: 'run1', tenant_id: 't1', automation_id: 'auto1', evento_id: 'ev1', no_atual: opcoes.noAtual ?? 'n_lem_criado',
    tentativas: opcoes.tentativas ?? 0, profundidade: 0, simulacao: false, status: opcoes.statusDoRun ?? 'esperando',
    rodar_apos: opcoes.rodarApos ?? null,
    contexto: {
      evento: {
        id: 'ev1', nome: 'agendamento.criado', entidade: 'agendamento', entidadeId: 'ag1',
        dados: { agendamentoId: 'ag1', clienteId: 'cl1', agendadoPara },
        ator: 'Renan', atorTipo: 'membro', origem: 'app', quando: '2026-11-16T09:27:00.000Z',
      },
    },
  }]
}

const run = () => banco.automation_runs![0]!
const ultimoPasso = () => banco.automation_run_steps!.at(-1)!

beforeEach(() => {
  vi.useFakeTimers()
  mandarMensagem.mockClear()
  redeEstaBloqueada.mockReset(); redeEstaBloqueada.mockResolvedValue(false)
  redeTemRecurso.mockReset(); redeTemRecurso.mockResolvedValue(true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.useRealTimers() })

describe('MO-06: o lembrete antes do agendamento', () => {
  it('MO-06: lembra também o agendamento CONFIRMADO (às 08:00 a mensagem sai, uma vez)', async () => {
    montar({ status: 'CONFIRMED' })
    vi.setSystemTime(new Date('2026-11-16T09:27:00.000Z')) // 06:27 em Brasília, no silêncio
    const { executarRun } = await import('@/lib/automacoes/executar')
    await executarRun('run1')
    vi.setSystemTime(new Date('2026-11-16T11:00:00.000Z')) // 08:00
    expect(await executarRun('run1')).toBe('ok')
    expect(mandarMensagem).toHaveBeenCalledTimes(1)
  })
})

describe('EV-12: a rede bloqueada', () => {
  it('EV-12: a execução na fila volta a esperar, sem mexer no rodar_apos nem gastar a tentativa, e nada sai', async () => {
    // O cron reivindicou a execução (tentativas 0 → 1, status rodando) antes de chamar o executor.
    montar({ noAtual: 'n_lem_msg', tentativas: 1, statusDoRun: 'rodando', rodarApos: '2026-11-16T11:00:00.000Z' })
    redeEstaBloqueada.mockResolvedValue(true)
    vi.setSystemTime(new Date('2026-11-16T11:00:00.000Z'))
    const { executarRun } = await import('@/lib/automacoes/executar')
    expect(await executarRun('run1')).toBe('esperando')
    expect(run().status).toBe('esperando')
    expect(run().tentativas, 'a tentativa reivindicada é devolvida').toBe(0)
    expect(run().rodar_apos, 'a espera não se perde').toBe('2026-11-16T11:00:00.000Z')
    expect(run().no_atual, 'volta ao mesmo passo').toBe('n_lem_msg')
    expect(mandarMensagem).not.toHaveBeenCalled()
    expect(banco.automation_run_steps).toEqual([])
  })

  it('EV-12: o despacho de um fato com a rede bloqueada não cria execução', async () => {
    montar({ agendadoPara: '2026-11-30T12:00:00.000Z' })
    banco.automation_runs = []
    redeEstaBloqueada.mockResolvedValue(true)
    vi.setSystemTime(new Date('2026-11-16T13:00:00.000Z'))
    const { despacharEvento } = await import('@/lib/automacoes/executar')
    const evento = {
      id: 'ev2', nome: 'agendamento.criado', entidade: 'agendamento', entidadeId: 'ag1',
      dados: { agendamentoId: 'ag1', clienteId: 'cl1', agendadoPara: '2026-11-30T12:00:00.000Z' },
      atorNome: 'Renan', atorTipo: 'membro', origem: 'app', ocorridoEm: '2026-11-16T13:00:00.000Z', branchId: null,
    }
    await despacharEvento(evento, 't1')
    expect(banco.automation_runs).toEqual([])
    expect(mandarMensagem).not.toHaveBeenCalled()

    // Controle: a mesma rede desbloqueada cria a execução.
    redeEstaBloqueada.mockResolvedValue(false)
    await despacharEvento({ ...evento, id: 'ev3' }, 't1')
    expect(banco.automation_runs).toHaveLength(1)
  })
})

describe('RX-06: o agendamento do fato que não carrega', () => {
  it('RX-06: o passo grava falhou com "Não consegui carregar o agendamento do fato", a execução falha e nada sai', async () => {
    montar({ noAtual: 'n_lem_se' })
    erroNaLeitura.appointments = { message: 'canceling statement due to statement timeout' }
    vi.setSystemTime(new Date('2026-11-16T11:00:00.000Z'))
    const { executarRun } = await import('@/lib/automacoes/executar')
    expect(await executarRun('run1')).toBe('falhou')
    expect(ultimoPasso().status).toBe('falhou')
    expect(String((ultimoPasso().resumo as Linha).erro)).toMatch(/Não consegui carregar o agendamento do fato/)
    expect(run().status).toBe('falhou')
    expect(String(run().erro)).toMatch(/Não consegui carregar o agendamento do fato/)
    expect(mandarMensagem).not.toHaveBeenCalled()
  })
})

describe('QM-04: automações fora do plano', () => {
  it('QM-04: a execução na fila encerra parado, sem mandar', async () => {
    montar({ noAtual: 'n_lem_msg' })
    redeTemRecurso.mockResolvedValue(false)
    vi.setSystemTime(new Date('2026-11-16T11:00:00.000Z'))
    const { executarRun } = await import('@/lib/automacoes/executar')
    expect(await executarRun('run1')).toBe('parado')
    expect(run().status).toBe('parado')
    expect(run().erro).toBe('Automações não estão no plano da rede.')
    expect(redeTemRecurso).toHaveBeenCalledWith('t1', 'automacoes')
    expect(mandarMensagem).not.toHaveBeenCalled()
  })
})

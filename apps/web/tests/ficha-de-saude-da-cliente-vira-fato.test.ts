import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * D1 da 57ª simulação (AU-02, GT-04, FI-11): a ficha de saúde respondida pela
 * CLIENTE (pelo app ou pelo link) avisava a profissional e não virava o fato
 * "Ficha de saúde respondida" (`anamnese.respondida`). O fato só saía quando a
 * equipe gravava a ficha do atendimento, e a automação que começa por ele
 * nunca disparava para a resposta da cliente.
 *
 * - O fato nasce UMA vez por resposta: a chave de idempotência é o
 *   pré-atendimento respondido (duas gravações da mesma resposta são um fato).
 * - Pelo caminho de emissão dos outros fatos clínicos (`emitirEventoClinico`,
 *   `lib/events/`), sem conteúdo clínico (GT-04): a cliente, o agendamento e o
 *   nome da ficha.
 * - A equipe gravando a ficha de saúde não emite outro por este caminho.
 * - Emitir não liga nada (princípio 6): o despacho só roda automação ATIVA.
 */

const emitidos: unknown[][] = []
vi.mock('@/lib/events/clinico', () => ({
  emitirEventoClinico: vi.fn(async (...a: unknown[]) => { emitidos.push(a) }),
}))
vi.mock('@/lib/notifications/notify', () => ({ notifyUser: vi.fn(async () => {}) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ lerFusoDaUnidade: vi.fn(async () => 'America/Sao_Paulo') }))
vi.mock('@/lib/pre-atendimento/aviso-da-ficha', () => ({
  corpoDoAvisoDaFicha: () => 'Ana respondeu a ficha.',
  membroVeOProntuario: async () => false,
}))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))

const LINHAS: Record<string, unknown> = {
  pre_atendimentos: { id: 'pre1', appointment_id: 'ag1', appointments: { branch_id: 'b1' } },
  appointments:     { professional_id: 'u1', scheduled_at: '2026-12-02T13:00:00.000Z', branch_id: 'b1', clients: { name: 'Ana' } },
  medical_records:  { general_anamnesis: null },
}

function construtor(tabela: string) {
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'neq', 'in', 'is', 'not', 'order', 'limit', 'update', 'insert', 'maybeSingle', 'single']) b[op] = () => b
  b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: LINHAS[tabela] ?? null, error: null }).then(ok)
  return b
}
const admin = {
  from: (t: string) => construtor(t),
  rpc: () => ({ then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) }),
}

const FICHA = {
  formId: 'f1', nome: 'Ficha de saúde',
  rows: [{ id: 'l1', fields: [{ id: 'allergies', type: 'radio', label: 'Tem alguma alergia?', options: ['Sim', 'Não'] }] }],
}

async function responder(origem: 'CLIENTE_APP' | 'CLIENTE_LINK' | 'EQUIPE', respostas: Record<string, unknown> = { allergies: 'Não' }) {
  const { gravarAnamneseGeral } = await import('@/lib/pre-atendimento/ficha')
  await gravarAnamneseGeral(admin as never, {
    tenantId: 't1', clientId: 'c1', respostas, origem, porUsuario: origem === 'EQUIPE' ? 'm1' : null,
    ficha: FICHA as never, preAtendimentoId: origem === 'EQUIPE' ? undefined : 'pre1',
  } as never)
}

beforeEach(() => { emitidos.length = 0 })

describe('a ficha de saúde respondida pela cliente vira o fato "Ficha de saúde respondida"', () => {
  it('pelo app: um fato, da cliente, com o agendamento, a unidade e o nome da ficha (nada clínico)', async () => {
    await responder('CLIENTE_APP')
    expect(emitidos).toHaveLength(1)
    const [nome, entidadeId, ctx, dados] = emitidos[0]!
    expect(nome).toBe('anamnese.respondida')
    expect(entidadeId).toBe('ag1')
    expect(ctx).toEqual({ tenantId: 't1' })
    expect(dados).toEqual({
      clientId: 'c1', agendamentoId: 'ag1', branchId: 'b1', referencia: 'Ficha de saúde',
      porCliente: true, chave: 'anamnese.respondida:pre1',
    })
  })

  it('pelo link: o mesmo fato', async () => {
    await responder('CLIENTE_LINK')
    expect(emitidos).toHaveLength(1)
    expect(emitidos[0]![0]).toBe('anamnese.respondida')
  })

  it('a mesma resposta gravada duas vezes leva a mesma chave (o banco guarda um fato só)', async () => {
    await responder('CLIENTE_APP')
    await responder('CLIENTE_APP')
    const chaves = emitidos.map(e => (e[3] as { chave?: string }).chave)
    expect(chaves).toEqual(['anamnese.respondida:pre1', 'anamnese.respondida:pre1'])
  })

  it('sem resposta nenhuma, nada é respondido: sem fato', async () => {
    await responder('CLIENTE_APP', {})
    expect(emitidos).toHaveLength(0)
  })

  it('a equipe gravando a ficha de saúde não emite outro fato por este caminho', async () => {
    await responder('EQUIPE')
    expect(emitidos).toHaveLength(0)
  })
})

describe('os caminhos da cliente dizem qual pré-atendimento ela respondeu', () => {
  const fonte = (f: string) => readFileSync(path.join(__dirname, '..', f), 'utf8')
  it('o app (responder e "nada mudou") e o link', () => {
    const app = fonte('actions/pre-atendimento-cliente.ts')
    expect(app.match(/preAtendimentoId: pendente\.id/g) ?? []).toHaveLength(2)
    expect(fonte('lib/pre-atendimento/link-publico.ts')).toMatch(/preAtendimentoId: p\.pendente\.id/)
  })
})

describe('o fato clínico da cliente leva a cliente como quem agiu', () => {
  it('ator "cliente", com o nome da ficha dela', async () => {
    vi.resetModules()
    const gravados: unknown[][] = []
    vi.doMock('@/lib/events/emitir', () => ({
      emitirEvento: vi.fn(async (...a: unknown[]) => { gravados.push(a) }),
      atorDoContexto: () => ({ tipo: 'usuario' }),
      ATOR_SISTEMA: { tipo: 'sistema' },
    }))
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({ from: () => { const b: Record<string, unknown> = {}
        for (const op of ['select', 'eq', 'maybeSingle']) b[op] = () => b
        b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: { name: 'Ana Souza' }, error: null }).then(ok)
        return b } }),
    }))
    const { emitirEventoClinico } = await vi.importActual<typeof import('@/lib/events/clinico')>('@/lib/events/clinico')
    await emitirEventoClinico('anamnese.respondida', 'ag1', { tenantId: 't1' }, {
      clientId: 'c1', agendamentoId: 'ag1', branchId: 'b1', referencia: 'Ficha de saúde', porCliente: true, chave: 'anamnese.respondida:pre1',
    } as never)
    expect(gravados).toHaveLength(1)
    const [nome, e] = gravados[0] as [string, Record<string, unknown>]
    expect(nome).toBe('anamnese.respondida')
    expect(e.ator).toEqual({ tipo: 'cliente', id: 'c1', nome: 'Ana Souza' })
    expect(e.branchId).toBe('b1')
    expect(e.chave).toBe('anamnese.respondida:pre1')
    expect(e.dados).toEqual({ clienteId: 'c1', clienteNome: 'Ana Souza', agendamentoId: 'ag1', referencia: 'Ficha de saúde' })
  })
})

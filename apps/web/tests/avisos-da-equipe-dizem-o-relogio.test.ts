import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * A2 da 66ª simulação (indicadores FU-04 e FU-02, "o texto do lembrete";
 * whatsapp-push NC-01, o aviso do próprio fato; princípio 3).
 *
 * Na rede de Mucajaí (horário de Boa Vista), o sino da EQUIPE dizia "Ficha de
 * saúde respondida … para 03/12, 14:00" e "… em 04/12 às 10:00" sem o relógio.
 * A A2 da 65ª pôs o relógio só nos avisos à cliente (`quandoNoAviso`). Todo
 * aviso que leva a hora de um agendamento sai no relógio da unidade dele e,
 * fora de Brasília, com o nome do relógio junto da hora: a ficha respondida,
 * o novo agendamento, o remarcado, o cancelado, a troca de quem atende e o
 * repasse da desativação. Decisão do Claude, 03/12 (66ª), pela FU-04.
 */

const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')
const BOA_VISTA = 'America/Boa_Vista'

const h = vi.hoisted(() => ({
  pendentes: [] as Promise<unknown>[],
  interessados: [] as { body: string }[],
  usuario: [] as { body: string }[],
  fuso: 'America/Boa_Vista',
}))

vi.mock('next/server', () => ({ after: (f: () => Promise<unknown>) => { h.pendentes.push(f()) } }))
vi.mock('@/lib/notifications/notify', () => ({
  notificadorDoCliente: () => vi.fn(async () => {}),
  notifyUser: vi.fn(async (_a: unknown, _u: unknown, aviso: { body: string }) => { h.usuario.push(aviso) }),
}))
vi.mock('@/lib/notifications/interessados', () => ({
  notificarInteressados: vi.fn(async (_a: unknown, _q: unknown, aviso: { body: string }) => { h.interessados.push(aviso) }),
}))
vi.mock('@/lib/appointments/unidade-do-aviso', () => ({ unidadeParaOAviso: vi.fn(async () => null) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ lerFusoDaUnidade: vi.fn(async () => h.fuso) }))
vi.mock('@/lib/events/clinico', () => ({ emitirEventoClinico: vi.fn(async () => {}) }))
vi.mock('@/lib/pre-atendimento/aviso-da-ficha', async (original) => ({
  ...(await original<typeof import('@/lib/pre-atendimento/aviso-da-ficha')>()),
  membroVeOProntuario: async () => false,
}))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))

// 18:00Z = 14:00 em Boa Vista (UTC−4) = 15:00 em Brasília.
const QUANDO = '2026-12-03T18:00:00.000Z'
const LINHAS: Record<string, unknown> = {
  pre_atendimentos: { id: 'pre1', appointment_id: 'ag1', appointments: { branch_id: 'b1' } },
  medical_records: { general_anamnesis: null },
}
const linhaDoAgendamento = () => ({
  client_id: 'c1', professional_id: 'u1', branch_id: 'b1', scheduled_at: QUANDO,
  clients: { name: 'Ana' }, procedures: { name: 'Peeling' }, branches: { slug: 'mucajai', fuso: h.fuso },
})
function construtor(tabela: string) {
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'neq', 'in', 'is', 'not', 'order', 'limit', 'update', 'insert', 'maybeSingle', 'single']) b[op] = () => b
  b.then = (ok: (r: unknown) => unknown) =>
    Promise.resolve({ data: tabela === 'appointments' ? linhaDoAgendamento() : (LINHAS[tabela] ?? null), error: null }).then(ok)
  return b
}
const admin = {
  from: (t: string) => construtor(t),
  rpc: () => ({ then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) }),
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin }))
vi.mock('@/lib/pre-atendimento/ficha', async (original) => ({
  ...(await original<typeof import('@/lib/pre-atendimento/ficha')>()),
  avisarDoPreAtendimento: vi.fn(async () => {}),
}))

beforeEach(() => { h.pendentes.length = 0; h.interessados.length = 0; h.usuario.length = 0; h.fuso = BOA_VISTA })
const esperar = async () => { await Promise.all(h.pendentes) }

describe('A2: os avisos da equipe dizem o relógio da unidade do agendamento', () => {
  it('novo agendamento: "… em 03/12 às 14:00 (horário de Boa Vista)."', async () => {
    const { notifyNewAppointment } = await import('@/lib/appointments/avisos')
    notifyNewAppointment('ag1', 'm9')
    await esperar()
    expect(h.interessados.map(a => a.body)).toEqual(['Ana — Peeling em 03/12 às 14:00 (horário de Boa Vista).'])
  })

  it('remarcado e cancelado também', async () => {
    const { notifyRescheduledAppointment, notifyCancelledAppointment } = await import('@/lib/appointments/avisos')
    notifyRescheduledAppointment('ag1', 'm9')
    notifyCancelledAppointment('ag1', null, 'm9')
    await esperar()
    expect(h.interessados.map(a => a.body)).toEqual([
      'Ana — novo horário: 03/12 às 14:00 (horário de Boa Vista).',
      'Ana — Peeling de 03/12 às 14:00 (horário de Boa Vista).',
    ])
  })

  it('em Brasília, nada a mais', async () => {
    h.fuso = 'America/Sao_Paulo'
    const { notifyNewAppointment } = await import('@/lib/appointments/avisos')
    notifyNewAppointment('ag1', 'm9')
    await esperar()
    expect(h.interessados.map(a => a.body)).toEqual(['Ana — Peeling em 03/12 às 15:00.'])
  })

  it('a ficha de saúde respondida: "… para 03/12 às 14:00 (horário de Boa Vista)."', async () => {
    const { gravarAnamneseGeral } = await import('@/lib/pre-atendimento/ficha')
    await gravarAnamneseGeral(admin as never, {
      tenantId: 't1', clientId: 'c1', respostas: { allergies: 'Não' }, origem: 'CLIENTE_APP', porUsuario: null,
      ficha: { formId: 'f1', nome: 'Ficha de saúde', rows: [{ id: 'l1', fields: [{ id: 'allergies', type: 'radio', label: 'Tem alguma alergia?', options: ['Sim', 'Não'] }] }] } as never,
      preAtendimentoId: 'pre1',
    } as never)
    expect(h.usuario.map(a => a.body)).toEqual(['Ana respondeu a ficha para 03/12 às 14:00 (horário de Boa Vista).'])
  })

  it('a troca de quem atende e o repasse usam o mesmo "quando" com o relógio', () => {
    const troca = fonte('actions', 'appointments.ts')
    const corpo = troca.slice(troca.indexOf('export async function reassignProfessional'))
    expect(corpo.slice(0, corpo.indexOf('export ', 10))).toMatch(/const when = quandoNoAviso\(c\.scheduledAt, c\.fuso\)/)
    expect(troca).not.toMatch(/fmtDateTime\(/)
    const repasse = fonte('lib', 'equipe', 'repasse.ts')
    expect(repasse).not.toMatch(/fmtDateTime\(/)
    expect(repasse).toMatch(/body: `\$\{c\.clientName\} — \$\{c\.procedureName\} em \$\{quandoNoAviso\(c\.scheduledAt, c\.fuso\)\}\.`/)
  })
})

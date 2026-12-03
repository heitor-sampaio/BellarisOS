import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A revisão da A3 e da A4 da 65ª simulação (indicadores FU-04: "Quando a
 * unidade não está no horário de Brasília, a tela diz qual é o relógio"; FU-02:
 * "Todo dia e toda hora de uma unidade saem no fuso dela"; a hora de outra
 * unidade, D3 da 26ª, `horaNaUnidadeDele`).
 *
 * 1. No portal da rede com unidades em fusos diferentes (a tela em Brasília),
 *    o card do CRM e a busca do topo diziam o agendamento de Manaus na hora de
 *    Brasília, sem nota. A hora sai no relógio da unidade DELE e, quando não é
 *    o da tela, com o nome dele ("03/12 03:30 (horário de Manaus)").
 * 2. O agendar pelo card abria no "hoje" do relógio da TELA: às 23:30 de
 *    Brasília, com a unidade em Noronha (já 00:30 do dia seguinte), abria no
 *    dia de antes. Chegou o fuso da unidade e ninguém mexeu na data: o hoje dela.
 * 3. A hora escolhida no agendar pelo card vale no relógio da unidade: com a
 *    tela em Brasília e a unidade em Manaus, 08:00 é 12:00Z, não 11:00Z.
 * Decisão do Claude, 03/12 (65ª, revisão), pela FU-02 e pela FU-04.
 */

const WEB = join(__dirname, '..')
const fonte = (f: string) => readFileSync(join(WEB, f), 'utf8')
const MANAUS = 'America/Manaus'
const BRASILIA = 'America/Sao_Paulo'
const NORONHA = 'America/Noronha'

// --- O servidor do quadro: a leitura dos sinais traz o fuso do agendamento ---
const linhasDoRpc: unknown[] = []
const linhasDosAgendamentos: unknown[] = []
const consultas: { tabela: string; filtros: unknown[][] }[] = []
function encadeia(tabela: string) {
  const q = { tabela, filtros: [] as unknown[][] }
  consultas.push(q)
  const alvo: Record<string, unknown> = {
    then: (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: linhasDosAgendamentos, error: null }).then(ok),
  }
  return new Proxy(alvo, {
    get(t, nome: string) {
      if (nome in t) return t[nome]
      return (...args: unknown[]) => { q.filtros.push([nome, ...args]); return new Proxy(alvo, this) }
    },
  })
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: () => Promise.resolve({ data: linhasDoRpc, error: null }),
    from: (t: string) => encadeia(t),
  }),
}))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async (_t: string, b: string | null) => (b === 'b-manaus' ? MANAUS : b === 'b-noronha' ? NORONHA : BRASILIA),
}))

beforeEach(() => { linhasDoRpc.length = 0; linhasDosAgendamentos.length = 0; consultas.length = 0 })

describe('1. o card do CRM: a hora no relógio da unidade do agendamento', () => {
  it('quandoNoCard: na tela de Brasília, o agendamento de Manaus diz "(horário de Manaus)"', async () => {
    const { quandoNoCard } = await import('@/lib/crm/quando-no-card')
    // 03:30 de Manaus = 07:30Z = 04:30 de Brasília.
    expect(quandoNoCard('2026-12-03T07:30:00Z', MANAUS, BRASILIA)).toBe('03/12 03:30 (horário de Manaus)')
    // No mesmo relógio da tela, só a hora (a nota da tela diz o resto).
    expect(quandoNoCard('2026-12-03T07:30:00Z', MANAUS, MANAUS)).toBe('03/12 03:30')
    expect(quandoNoCard('2026-12-03T07:30:00Z', BRASILIA, BRASILIA)).toBe('03/12 04:30')
    // Sem a unidade, o relógio da tela.
    expect(quandoNoCard('2026-12-03T07:30:00Z', null, BRASILIA)).toBe('03/12 04:30')
  })
  it('a leitura do quadro (servidor) traz o fuso da unidade do próximo agendamento', async () => {
    linhasDoRpc.push({ client_id: 'c1', proximo_agendamento: '2026-12-03T07:30:00+00:00', compra_em: null, compra: null, compra_valor: null })
    linhasDoRpc.push({ client_id: 'c2', proximo_agendamento: null, compra_em: null, compra: null, compra_valor: null })
    linhasDosAgendamentos.push({ client_id: 'c1', branch_id: 'b-manaus', scheduled_at: '2026-12-03T07:30:00+00:00' })
    const { sinaisDasClientes } = await import('@/lib/crm/sinais-do-card')
    const s = await sinaisDasClientes('t1', ['c1', 'c2'])
    expect((s.get('c1') as unknown as { proximoAgendamentoFuso?: string | null }).proximoAgendamentoFuso).toBe(MANAUS)
    expect((s.get('c2') as unknown as { proximoAgendamentoFuso?: string | null }).proximoAgendamentoFuso ?? null).toBeNull()
    // A consulta do agendamento é da rede e das clientes do quadro.
    const ag = consultas.find(c => c.tabela === 'appointments')!
    expect(ag.filtros).toContainEqual(['eq', 'branches.tenant_id', 't1'])
    expect(ag.filtros.some(f => f[0] === 'in' && f[1] === 'client_id')).toBe(true)
  })
  it('as duas páginas do quadro passam o fuso ao card, e o card o usa', () => {
    for (const f of ['app/admin/oportunidades/page.tsx', 'app/[slug]/oportunidades/page.tsx']) {
      expect(fonte(f), f).toMatch(/proximo_agendamento_fuso: l\.client_id \? sinais\.get\(l\.client_id as string\)\?\.proximoAgendamentoFuso \?\? null : null/)
    }
    const b = fonte('components/branch/crm-board.tsx')
    expect(b).toMatch(/Agendado \{quandoNoCard\(lead\.proximo_agendamento, lead\.proximo_agendamento_fuso \?\? null, fuso\)\}/)
  })
})

describe('1. a busca do topo: a hora no relógio da unidade do agendamento', () => {
  const linha = {
    tipo: 'agendamento', id: 'a1', titulo: 'Francilene', subtitulo: 'Drenagem',
    // 10:00 de Manaus de sex, 04/12 = 14:00Z = 11:00 de Brasília.
    extra: { quando: '2026-12-04T14:00:00Z', profissional: 'Dra. Socorro', unidade: 'Centro', unidade_id: 'b-manaus' },
  }
  it('na tela de Brasília, o de Manaus diz "sex, 04/12 às 10:00 (horário de Manaus)"', async () => {
    const { resultadoDaLinha } = await import('@/lib/busca/formatar')
    expect(resultadoDaLinha(linha, BRASILIA, { 'b-manaus': MANAUS })?.subtitulo)
      .toBe('sex, 04/12 às 10:00 (horário de Manaus) · Drenagem · Dra. Socorro · Centro')
  })
  it('a unidade de Brasília na tela de Brasília: como era', async () => {
    const { resultadoDaLinha } = await import('@/lib/busca/formatar')
    expect(resultadoDaLinha(linha, BRASILIA, { 'b-manaus': BRASILIA })?.subtitulo)
      .toBe('sex, 04/12 às 11:00 · Drenagem · Dra. Socorro · Centro')
  })
  it('o servidor resolve o fuso de cada unidade (cache das unidades), sem migration', () => {
    const b = fonte('actions/busca.ts')
    expect(b).toMatch(/fusoDaUnidade\(ctx\.tenantId!?, /)
    expect(b).toMatch(/resultadoDaLinha\(l, fuso, fusosDasUnidades\)/)
  })
})

describe('2. o agendar pelo card abre no hoje da unidade', () => {
  it('às 23:30 de Brasília de 02/12, em Noronha já é 03/12', async () => {
    const { hojeNoFuso } = await import('@/lib/crm/agendar-pelo-card')
    const agora = new Date('2026-12-03T02:30:00Z')
    expect(hojeNoFuso(BRASILIA, agora)).toBe('2026-12-02')
    expect(hojeNoFuso(NORONHA, agora)).toBe('2026-12-03')
  })
  it('chegou o fuso da unidade e ninguém mexeu na data: o hoje dela', () => {
    const p = fonte('components/admin/inbox-lead-panel.tsx')
    const modal = p.slice(p.indexOf('export function ScheduleModal'))
    expect(modal).toMatch(/setDate\(atual => \(mexeuNaData\.current \? atual : hojeNoFuso\(d\.fuso\)\)\)/)
    expect(modal).toMatch(/onChange=\{e => \{ mexeuNaData\.current = true; setDate\(e\.target\.value\) \}\}/)
  })
})

describe('3. a hora escolhida no agendar pelo card vale no relógio da unidade', () => {
  it('tela em Brasília, unidade em Manaus: 08:00 de 03/12 grava 12:00Z', async () => {
    const { instanteDoAgendarPeloCard } = await import('@/lib/crm/agendar-pelo-card')
    expect(instanteDoAgendarPeloCard({ date: '2026-12-03', slot: '08:00', fusoDaUnidade: MANAUS, fusoDaTela: BRASILIA }))
      .toBe('2026-12-03T12:00:00.000Z')
  })
  it('antes de o fuso da unidade chegar, o da tela', async () => {
    const { instanteDoAgendarPeloCard } = await import('@/lib/crm/agendar-pelo-card')
    expect(instanteDoAgendarPeloCard({ date: '2026-12-03', slot: '08:00', fusoDaUnidade: null, fusoDaTela: BRASILIA }))
      .toBe('2026-12-03T11:00:00.000Z')
  })
  it('a janela grava e confere as salas por ela', () => {
    const p = fonte('components/admin/inbox-lead-panel.tsx')
    const modal = p.slice(p.indexOf('export function ScheduleModal'))
    expect(modal.match(/instanteDoAgendarPeloCard\(\{ date, slot, fusoDaUnidade: data\?\.fuso \?\? null, fusoDaTela: fuso \}\)/g)?.length).toBe(2)
  })
})

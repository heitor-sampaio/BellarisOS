import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import * as periodo from '@/lib/metrics/period'
import * as horaDaUnidade from '@/lib/unidades/hora-da-unidade'
import { situacaoDoFechamento, csvDoFechamento } from '@/lib/financeiro/csv-da-contadora'

/**
 * 57ª simulação, os atritos de relógio (FU-04: "Quando a unidade não está no
 * horário de Brasília, a tela diz qual é o relógio ("Horário de Manaus"); no de
 * Brasília, não diz nada"; "Vale em toda tela que mostra hora"). O mesmo rótulo
 * curto das outras telas (`NotaDoFuso`, A1 da 56ª), sem nota que explique
 * (princípio 7).
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')
const MANAUS = 'America/Manaus'
const PV = 'America/Porto_Velho'
const SP = 'America/Sao_Paulo'

describe('A1: o "vs … até 14:45" diz o relógio fora de Brasília', () => {
  const comORelogio = (rotulo: string | null, fuso: string) => {
    const f = (periodo as Record<string, unknown>).anteriorComORelogio as ((r: string | null, fuso: string) => string | null) | undefined
    expect(typeof f, 'anteriorComORelogio em lib/metrics/period').toBe('function')
    return f!(rotulo, fuso)
  }

  it('com hora, fora de Brasília: o rótulo curto junto da hora', () => {
    expect(comORelogio('ontem até 14:45', MANAUS)).toBe('ontem até 14:45 · Horário de Manaus')
    expect(comORelogio('01/11 até 13:11', PV)).toBe('01/11 até 13:11 · Horário de Porto Velho')
  })
  it('em Brasília, nada', () => {
    expect(comORelogio('ontem até 14:45', SP)).toBe('ontem até 14:45')
  })
  it('sem hora (os dias inteiros), nada a dizer', () => {
    expect(comORelogio('01/10 a 31/10', MANAUS)).toBe('01/10 a 31/10')
  })
  it('sem comparação, continua nulo', () => {
    expect(comORelogio(null, MANAUS)).toBeNull()
  })

  const TELAS: { pagina: string; componente: string }[] = [
    { pagina: 'app/[slug]/financeiro/page.tsx',          componente: 'components/branch/financial-hub.tsx' },
    { pagina: 'app/admin/financeiro/page.tsx',           componente: 'components/admin/admin-financial-view.tsx' },
    { pagina: 'components/admin/reports-bi-section.tsx', componente: 'components/admin/reports-bi-view.tsx' },
    { pagina: 'app/admin/dashboard/page.tsx',            componente: 'components/admin/admin-dashboard-view.tsx' },
  ]
  for (const t of TELAS) {
    it(`${t.componente}: o rótulo do anterior sai com o relógio do recorte`, () => {
      expect(fonte(t.pagina)).toMatch(/fusoDoRecorte=\{fuso\}/)
      expect(fonte(t.componente)).toMatch(/anteriorComORelogio\((props\.)?comparadoCom/)
    })
  }
})

describe('A2: o recibo e o CSV do fechamento dizem o relógio fora de Brasília', () => {
  it('o recibo: "Pago em" e "Emitido … em" no relógio da unidade, dito', async () => {
    const recibo = await import('@/lib/financeiro/recibo') as Record<string, unknown>
    const f = recibo.dataHoraDoRecibo as ((iso: string, fuso?: string) => string) | undefined
    expect(typeof f, 'dataHoraDoRecibo em lib/financeiro/recibo').toBe('function')
    expect(f!('2026-12-01T18:33:00Z', MANAUS)).toBe('01/12/2026, 14:33 (horário de Manaus)')
    expect(f!('2026-12-01T17:33:00Z', SP)).toBe('01/12/2026, 14:33')
    const r = fonte('lib', 'financeiro', 'recibo.ts')
    expect(r).toMatch(/\['Pago em', tx\.paid_at \? dataHoraDoRecibo\(/)
    expect(r).toMatch(/Emitido pelo BellarisOS em \$\{dataHoraDoRecibo\(/)
  })

  it('o CSV do fechamento: "Fechado por … em …" com o relógio', () => {
    const quando = '2026-12-01T18:36:00Z' // 14:36 em Manaus
    expect(situacaoDoFechamento({ quem: 'Cleonice Barbosa', quando }, MANAUS))
      .toBe('Fechado por Cleonice Barbosa em 01/12/2026 às 14:36 (horário de Manaus)')
    expect(situacaoDoFechamento({ quem: 'Cleonice Barbosa', quando: '2026-12-01T17:36:00Z' }, SP))
      .toBe('Fechado por Cleonice Barbosa em 01/12/2026 às 14:36')
    const csv = csvDoFechamento({
      dia: '01/12/2026', unidade: 'Mapati Maués', formas: [], esperadoDinheiro: 0, estornos: [],
      total: { entradas: 0, saidas: 0, saldo: 0, lancamentos: 0 },
      fechado: { quem: 'Cleonice Barbosa', quando, diferenca: 0 }, fuso: MANAUS,
    })
    expect(csv).toContain('Situação do dia;Fechado por Cleonice Barbosa em 01/12/2026 às 14:36 (horário de Manaus);Bateu')
  })
})

describe('A3: a sessão do pacote pela ficha e o checkout do plano dizem o relógio da unidade', () => {
  it('a unidade escolhida traz o fuso dela', () => {
    const a = fonte('actions', 'appointments.ts')
    const corpo = a.slice(a.indexOf('export async function getSchedulingBranchProfessionals('), a.indexOf('// --- Sessões de pacote'))
    expect(corpo).toMatch(/\.select\('id, fuso'\)/)
    expect(corpo).toMatch(/fuso: fusoValido\(/)
  })

  it('a janela de agendar a sessão: o relógio da unidade junto da data, e a grade nele', () => {
    const f = fonte('components', 'branch', 'treatment-sessions-modal.tsx')
    expect(f).toMatch(/>DATA<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
    expect(f).toMatch(/setFusoDaUnidade\(res\.fuso \?\? null\)/)
    const grade = f.slice(f.indexOf('<GradeDeHorarios'), f.indexOf('/>', f.indexOf('<GradeDeHorarios')))
    expect(grade).toMatch(/fuso=\{fuso\}/)
  })

  it('o checkout do plano: o relógio da unidade junto da data, e a grade nele', () => {
    const f = fonte('components', 'branch', 'checkout-wizard.tsx')
    expect(f).toMatch(/>Data<NotaDoFuso fuso=\{fusoDaAgenda\} prefixo=" · " \/><\/label>/)
    expect(f).toMatch(/setFusoDaUnidade\(res\.fuso \?\? null\)/)
    expect(f).toMatch(/scheduledAt: +instanteNoFuso\(d\.date, d\.time, fusoDaAgenda\)/)
    const grade = f.slice(f.indexOf('<GradeDeHorarios'), f.indexOf('/>', f.indexOf('<GradeDeHorarios')))
    expect(grade).toMatch(/fuso=\{fusoDaAgenda\}/)
  })
})

describe('A6: o "Mudar de unidade" entre relógios diferentes diz a hora na unidade nova', () => {
  const hora = (inicio: string, atual: string, novo: string) => {
    const f = (horaDaUnidade as Record<string, unknown>).horaNaUnidadeNova as ((i: string, a: string, n: string) => string | null) | undefined
    expect(typeof f, 'horaNaUnidadeNova em lib/unidades/hora-da-unidade').toBe('function')
    return f!(inicio, atual, novo)
  }

  it('15:00 de Porto Velho é 16:00 em Morrinhos (Brasília)', () => {
    expect(hora('2026-12-01T19:00:00.000Z', PV, SP)).toBe('16:00')
  })
  it('com a mesma hora na parede, nada a dizer', () => {
    expect(hora('2026-12-01T19:00:00.000Z', SP, SP)).toBeNull()
    // Revisão da 57ª: Manaus e Porto Velho (UTC−4) marcam a mesma hora — a tela não muda.
    expect(hora('2026-12-01T19:00:00.000Z', MANAUS, PV)).toBeNull()
  })
  it('quando o dia muda, a hora vai com o dia (data curta)', () => {
    // 23:30 de qua., 02/12 em Manaus = 00:30 de qui., 03/12 em Brasília.
    expect(hora('2026-12-03T03:30:00.000Z', MANAUS, SP)).toBe('00:30 de qui., 03/12')
    // E na volta: 00:30 de qui. em Brasília = 23:30 de qua. em Manaus.
    expect(hora('2026-12-03T03:30:00.000Z', SP, MANAUS)).toBe('23:30 de qua., 02/12')
  })

  it('a janela e a confirmação: "16:00 em Mutamba Morrinhos"', async () => {
    const m = await import('@/lib/agenda/mudar-de-unidade') as Record<string, unknown>
    const horario = m.textoDoHorarioAoMudar as (nome: string, horaNova: string | null) => string
    const pergunta = m.perguntaDaMudanca as (p: { de: string | null; nome: string; horaNova: string | null; quem: string }) => string
    expect(horario('Mutamba Morrinhos', '16:00')).toBe('Fica às 16:00 em Mutamba Morrinhos. Para mudar o horário, use o Remarcar.')
    expect(horario('Mutamba Morrinhos', null)).toBe('O horário fica o mesmo; para mudar o horário, use o Remarcar.')
    expect(pergunta({ de: 'Mutamba Rolim de Moura', nome: 'Mutamba Morrinhos', horaNova: '16:00', quem: 'Dra. Edneia Soares' }))
      .toBe('Mudar o agendamento de Mutamba Rolim de Moura para as 16:00 em Mutamba Morrinhos, com Dra. Edneia Soares? A cliente é avisada da unidade nova.')
    expect(horario('Mutamba Morrinhos', '00:30 de qui., 03/12')).toBe('Fica às 00:30 de qui., 03/12 em Mutamba Morrinhos. Para mudar o horário, use o Remarcar.')
    expect(pergunta({ de: 'Mapati Maués', nome: 'Mutamba Morrinhos', horaNova: '00:30 de qui., 03/12', quem: 'Dra. Edneia Soares' }))
      .toBe('Mudar o agendamento de Mapati Maués para as 00:30 de qui., 03/12 em Mutamba Morrinhos, com Dra. Edneia Soares? A cliente é avisada da unidade nova.')
    expect(pergunta({ de: 'Mutamba Rolim de Moura', nome: 'Mutamba Morrinhos', horaNova: null, quem: 'Dra. Edneia Soares' }))
      .toBe('Mudar o agendamento de Mutamba Rolim de Moura para Mutamba Morrinhos, com Dra. Edneia Soares? A cliente é avisada da unidade nova.')
  })

  it('o servidor manda a hora na unidade nova, e a janela a usa', () => {
    const a = fonte('actions', 'appointments.ts')
    const tipo = a.slice(a.indexOf('export interface UnidadeParaMudar'), a.indexOf('export async function opcoesParaMudarDeUnidade'))
    expect(tipo).toMatch(/horaNova: string \| null/)
    const corpo = a.slice(a.indexOf('export async function opcoesParaMudarDeUnidade'), a.indexOf('const EntradaDaMudancaDeUnidade'))
    expect(corpo).toMatch(/horaNova: horaNaUnidadeNova\(a\.scheduled_at, fusoAtual, /)
    const j = fonte('components', 'branch', 'janela-do-agendamento-acoes.tsx')
    expect(j).toMatch(/textoDoHorarioAoMudar\(nova\.nome, nova\.horaNova\)/)
    expect(j).toMatch(/perguntaDaMudanca\(\{ de: unidadeAtual, nome: nova\.nome, horaNova: nova\.horaNova, quem: quem\.name \}\)/)
    // O toast diz o mesmo destino que a confirmação (com o dia, quando muda).
    expect(j).toMatch(/toast\.success\(`Agendamento mudado para \$\{destinoDaMudanca\(nova\.nome, nova\.horaNova\)\}, com \$\{quem\.name\}\.`\)/)
  })
})

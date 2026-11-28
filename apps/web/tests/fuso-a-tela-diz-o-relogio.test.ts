import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { csvDoExtrato } from '@/lib/comissoes/extrato-texto'

/**
 * A1 da 44ª (FU-04; indicadores.md: "A tela diz o relógio quando não é o de
 * Brasília (`NotaDoFuso`, princípio 3)"). Na unidade de Fernando de Noronha, o
 * Dashboard, o PDV e a comanda, Financeiro → Movimentações, o Fechamento do dia e
 * o histórico do agendamento mostravam as horas no relógio da unidade sem dizer
 * qual; o CSV das comissões também. A mesma `NotaDoFuso` (o nome do relógio, sem
 * frase — R16, o Heitor, 26/11: "não precisa da explicação"), que cala em
 * Brasília; no CSV, o cabeçalho da coluna de hora leva o nome do relógio.
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')

describe('as telas da unidade com hora dizem o relógio (NotaDoFuso)', () => {
  it('o Dashboard da unidade, no topo, no fuso dela', () => {
    expect(fonte('app', '[slug]', 'dashboard', 'page.tsx')).toMatch(/<NotaDoFuso fuso=\{fuso\}/)
  })
  it('o cabeçalho do PDV (as comandas e o Fechamento do dia)', () => {
    const f = fonte('components', 'shared', 'pdv', 'pdv-tela.tsx')
    const cabecalho = f.slice(f.indexOf('export function CabecalhoDoPdv'), f.indexOf('export function PdvTela'))
    expect(cabecalho).toMatch(/<NotaDoFuso/)
    expect(fonte('app', '_shared', 'fechamento-do-dia.tsx')).toMatch(/<CabecalhoDoPdv/)
  })
  it('Financeiro → Movimentações: a coluna da data, na unidade e na rede', () => {
    expect(fonte('components', 'branch', 'financial-table.tsx')).toMatch(/DATA<NotaDoFuso/)
    expect(fonte('components', 'admin', 'admin-financial-view.tsx')).toMatch(/h === 'Data' && <span[^>]*><NotaDoFuso/)
  })
  it('o histórico do agendamento', () => {
    const f = fonte('components', 'branch', 'appointment-sheet.tsx')
    expect(f.slice(f.indexOf('aria-label="Histórico do agendamento"'))).toMatch(/<NotaDoFuso fuso=\{fuso\}/)
  })
})

describe('o CSV das comissões: o cabeçalho da hora leva o nome do relógio', () => {
  const NORONHA = 'America/Noronha'
  const linha = (branchId: string) => ({
    id: `x-${branchId}`, professionalId: 'p', branchId, releasedAt: '2026-11-18T22:21:00.000Z', kind: 'LIBERACAO', motivo: null, amount: 10, status: 'OPEN',
    payoutId: null, appointmentId: null, scheduledAt: '2026-11-19T03:30:00.000Z', cliente: null, procedimento: null, origem: null, preco: null,
    regraTipo: null, regraValor: null, pacote: null, descontaTaxa: false, descontaInsumos: false, previsto: null,
    baseComPontos: null, plano: null, base: null, baseDesconto: 0, baseTaxa: 0, baseInsumos: 0, baseFator: 1, pagoEm: null,
  }) as unknown as Parameters<typeof csvDoExtrato>[0][number]
  const cabecalho = (csv: string) => csv.slice(1).split('\r\n')[0]!.split(';')
  const fechamento = { id: 'f1', professionalName: 'Lia', branchId: 'ilha', branchName: 'Sapoti', total: 50, estornadoAt: null, estornoMotivo: null,
    inicio: '2026-11-18T12:00:00.000Z', fim: '2026-11-18T17:13:00.000Z', paidAt: '2026-11-18T17:13:00.000Z' }

  it('na unidade de Noronha: "Hora (horário de Fernando de Noronha)"', () => {
    const csv = csvDoExtrato([linha('ilha')], new Map(), new Map(), NORONHA, [], new Map([['ilha', NORONHA]]))
    expect(cabecalho(csv)[1]).toBe('Hora (horário de Fernando de Noronha)')
  })
  it('em Brasília, como sempre: "Hora"', () => {
    expect(cabecalho(csvDoExtrato([linha('b1')], new Map(), new Map()))[1]).toBe('Hora')
  })
  it('com unidades em relógios diferentes, cada linha no da unidade dela, e o cabeçalho diz isso', () => {
    const csv = csvDoExtrato([linha('ilha'), linha('sp')], new Map(), new Map(), 'America/Sao_Paulo', [], new Map([['ilha', NORONHA], ['sp', 'America/Sao_Paulo']]))
    expect(cabecalho(csv)[1]).toBe('Hora (no relógio da unidade)')
  })
  it('os pagamentos das comissões: o "Pago em" com o relógio', () => {
    const csv = csvDoExtrato([], new Map(), new Map(), NORONHA, [fechamento], new Map([['ilha', NORONHA]]))
    expect(csv).toContain('Profissional;Unidade;Pago em (horário de Fernando de Noronha);Valor;Situação')
  })
})

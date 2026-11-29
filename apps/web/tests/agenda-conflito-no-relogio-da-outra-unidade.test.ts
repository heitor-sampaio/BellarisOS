import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { trechoDoConflito } from '@/lib/agenda/trecho-do-conflito'

/**
 * D3 da 47ª simulação (FU-02: "Todo dia e toda hora de uma unidade saem no fuso
 * dela"): o aviso de choque da profissional ocupada em OUTRA unidade escrevia a
 * hora do outro atendimento no relógio da unidade do agendamento NOVO, sem
 * dizer o relógio. A Dra. Celina atende em Naviraí (UTC−4) das 08:00 às 09:00;
 * agendada em Marechal (Brasília), o aviso dizia "das 09:00 às 10:00, na
 * unidade Naviraí". A hora do outro atendimento sai no fuso da unidade dele, e,
 * sendo outro relógio, a tela diz qual (como a agenda da rede: "Horário de
 * Campo Grande"). Decisão do Claude, 29/11, pela FU-02 e pelo princípio 3.
 */
const NAVIRAI = { inicio: new Date('2026-12-01T12:00:00Z'), fim: new Date('2026-12-01T13:00:00Z'), unidadeId: 'navirai', unidade: 'Naviraí', fuso: 'America/Campo_Grande' }

describe('o choque em outra unidade, no relógio dela', () => {
  it('a hora do outro atendimento sai no fuso da unidade dele, dizendo o relógio', () => {
    expect(trechoDoConflito(NAVIRAI, 'marechal', 'America/Sao_Paulo'))
      .toBe('das 08:00 às 09:00 (horário de Campo Grande), na unidade Naviraí')
  })
  it('outra unidade no mesmo relógio: sem o rótulo', () => {
    expect(trechoDoConflito({ ...NAVIRAI, unidadeId: 'guaira', unidade: 'Guaíra', fuso: 'America/Sao_Paulo' }, 'marechal', 'America/Sao_Paulo'))
      .toBe('das 09:00 às 10:00, na unidade Guaíra')
  })
  it('a mesma unidade: como sempre', () => {
    expect(trechoDoConflito({ ...NAVIRAI, unidadeId: 'navirai' }, 'navirai', 'America/Campo_Grande'))
      .toBe('das 08:00 às 09:00')
  })
  it('o choque traz o fuso da unidade do outro atendimento', () => {
    const core = readFileSync(join(__dirname, '..', 'lib/appointments/core.ts'), 'utf8')
    const conflitos = core.slice(core.indexOf('export async function conflitosDoHorario'), core.indexOf('export function recusaDoConflito'))
    expect(conflitos).toMatch(/branches!inner\(tenant_id, name, fuso\)/)
    expect(conflitos).toMatch(/fuso: fusoValido\(c\.branches\?\.fuso\)/)
  })
})

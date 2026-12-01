import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { quandoDoRepasse } from '@/lib/equipe/textos-do-cadastro'

/**
 * FU-02 ("Todo dia e toda hora de uma unidade saem no fuso dela") e FU-04
 * ("Quando a unidade não está no horário de Brasília, a tela diz qual é o
 * relógio"; "Vale em toda tela que mostra hora"), princípio 3.
 *
 * D1 da 56ª: a janela do Desativar, no portal da rede (Brasília), escrevia os
 * agendamentos de Rio Branco na hora de Brasília ("qua., 02/12, 12:00" para os
 * 10:00 de lá): formatava com o fuso da TELA, não com o da unidade do
 * agendamento. Agora cada linha sai no relógio da unidade dela e, fora de
 * Brasília, diz qual é.
 *
 * A1 da 56ª: a hora certa de Rio Branco sem dizer o relógio no Agendar da
 * agenda da rede, na janela do cartão, na Minha agenda e no histórico do
 * atendimento. O mesmo rótulo curto das outras telas (`NotaDoFuso`, que cala em
 * Brasília), sem nota explicativa (princípio 7).
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')
const RB = 'America/Rio_Branco'
const SP = 'America/Sao_Paulo'

describe('D1: a janela do Desativar no relógio da unidade do agendamento', () => {
  it('os 10:00 de Rio Branco saem 10:00, com o relógio dito', () => {
    expect(quandoDoRepasse('2026-12-02T15:00:00.000Z', RB)).toBe('qua., 02/12, 10:00 (horário de Rio Branco)')
  })
  it('em Brasília, como sempre, sem relógio', () => {
    expect(quandoDoRepasse('2026-12-02T15:00:00.000Z', SP)).toBe('qua., 02/12, 12:00')
  })
  it('sem fuso gravado, o de Brasília', () => {
    expect(quandoDoRepasse('2026-12-02T15:00:00.000Z', null)).toBe('qua., 02/12, 12:00')
  })
  it('as pendências trazem o fuso da unidade de cada agendamento', () => {
    const r = fonte('lib', 'equipe', 'repasse.ts')
    expect(r).toMatch(/branches!inner\(name, tenant_id, fuso\)/)
    const tipo = r.slice(r.indexOf('export interface AgendamentoParaRepassar'), r.indexOf('export interface', r.indexOf('export interface AgendamentoParaRepassar') + 10))
    expect(tipo).toMatch(/\bfuso: string/)
    expect(r).toMatch(/fuso: fusoValido\(a\.branches\?\.fuso\)/)
  })
  it('a linha do repasse formata pelo fuso do agendamento, não pelo da tela', () => {
    const f = fonte('components', 'admin', 'desativar-membro.tsx')
    const linha = f.slice(f.indexOf('export function LinhaDoAgendamento'), f.indexOf('function MarcarNoAtende'))
    expect(linha).toMatch(/quandoDoRepasse\(a\.quando, a\.fuso\)/)
    expect(linha).not.toMatch(/useFuso\(\)/)
  })
})

describe('A1: as telas de agenda e atendimento dizem o relógio da unidade', () => {
  it('o Agendar: junto da "Data e hora", no fuso da unidade escolhida', () => {
    const f = fonte('components', 'branch', 'appointment-modal.tsx')
    const campo = f.slice(f.indexOf('<Field label="Data e hora *"'), f.indexOf('id="ag-quando"'))
    expect(campo).toMatch(/nota=\{<NotaDoFuso fuso=\{fuso\}/)
  })
  it('a janela do cartão (agenda da rede e da unidade): junto da hora e do dia', () => {
    const f = fonte('components', 'branch', 'appointment-sheet.tsx')
    expect(f).toMatch(/<strong>\{timeStr\}<\/strong> — \{dateStr\}<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
  })
  it('a Minha agenda: no cabeçalho, junto da unidade', () => {
    const f = fonte('components', 'branch', 'professional-agenda.tsx')
    const cabecalho = f.slice(f.indexOf('Minha agenda\n') > 0 ? f.indexOf('Minha agenda\n') : f.indexOf('Minha agenda\r\n'), f.indexOf('Switcher Dia / Semana'))
    expect(cabecalho).toMatch(/Unidade \{branchName\}<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
  })
  it('a tela do atendimento: o "Agendado para" e o Histórico', () => {
    const f = fonte('components', 'branch', 'appointment-session.tsx')
    const agendado = f.slice(f.indexOf('>Agendado para<'), f.indexOf('>Duração prevista<'))
    expect(agendado).toMatch(/<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
    const historico = f.slice(f.indexOf('data-historico-do-atendimento'), f.indexOf('history.length === 0'))
    expect(historico).toMatch(/<NotaDoFuso fuso=\{fuso\}/)
  })
})

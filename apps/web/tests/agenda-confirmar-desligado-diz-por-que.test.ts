import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O botão desligado da Agenda diz por quê, à vista, num rótulo curto junto
 * dele (o Heitor, 17/12, fora da lista: "Corrigir"). Na Conferência 2 (11/12)
 * o "Confirmar agendamento", o "Confirmar novo horário" e o "Confirmar
 * cancelamento" ficavam desligados sem dizer o motivo: o cancelamento sem o
 * motivo escrito, o remarcar sem horário novo (ou no mesmo horário) e o
 * motivo do choque, que existia em cinza-claro (`--text-faint`) e, no
 * celular, longe do botão preso no rodapé.
 */
const ler = (r: string) => readFileSync(join(__dirname, '..', r), 'utf8')
const sheet = ler('components/branch/appointment-sheet.tsx')
const modal = ler('components/branch/appointment-modal.tsx')

describe('o Confirmar desligado da Agenda diz por quê', () => {
  it('o cancelamento sem motivo diz que falta o motivo', async () => {
    const { motivoDoCancelarDesligado } = await import('@/lib/agenda/motivo-do-confirmar')
    expect(motivoDoCancelarDesligado('')).toBe('Escreva o motivo para confirmar.')
    expect(motivoDoCancelarDesligado('   ')).toBe('Escreva o motivo para confirmar.')
    expect(motivoDoCancelarDesligado('A cliente desmarcou')).toBeNull()
  })

  it('o remarcar sem horário novo, ou no mesmo horário, diz o que escolher', async () => {
    const { motivoDoNovoHorarioDesligado } = await import('@/lib/agenda/motivo-do-confirmar')
    expect(motivoDoNovoHorarioDesligado({ novo: '', atual: '2026-12-17T10:00' })).toBe('Escolha o novo horário.')
    expect(motivoDoNovoHorarioDesligado({ novo: '2026-12-17T10:00', atual: '2026-12-17T10:00' })).toBe('Escolha um horário diferente do atual.')
    expect(motivoDoNovoHorarioDesligado({ novo: '2026-12-17T11:00', atual: '2026-12-17T10:00' })).toBeNull()
  })

  it('o "Confirmar cancelamento" da janela mostra o motivo junto do botão', () => {
    const bloco = sheet.slice(sheet.indexOf('{showCancelReason && podeCancelar && ('), sheet.indexOf('Confirmar cancelamento') + 40)
    expect(sheet).toMatch(/const motivoDoCancelar = motivoDoCancelarDesligado\(cancelReason\)/)
    expect(bloco).toMatch(/<div className="acao-presa">\s*\{motivoDoCancelar && \(\s*<span data-motivo-do-cancelar/)
    expect(bloco).toMatch(/disabled=\{!!motivoDoCancelar \|\| loading\}/)
  })

  it('o "Confirmar novo horário" diz por que está desligado também sem horário novo', () => {
    expect(sheet).toMatch(/\?\? motivoDoNovoHorarioDesligado\(\{ novo: novoDT, atual: inicioLocal \}\)/)
  })

  it('o motivo fica à vista: não em --text-faint, e no agendar dentro da barra do botão', () => {
    for (const f of [sheet, modal]) {
      const span = f.slice(f.indexOf('<span data-motivo-do-confirmar'), f.indexOf('<span data-motivo-do-confirmar') + 200)
      expect(span).not.toContain('--text-faint')
      expect(span).toContain('var(--text-muted)')
    }
    const barra = modal.slice(modal.indexOf('<div className="acao-presa">'), modal.indexOf("'Confirmar agendamento'"))
    expect(barra).toMatch(/\{motivoDoConfirmar && \(\s*<span data-motivo-do-confirmar/)
  })

  it('o agendar à espera das salas diz que está conferindo', () => {
    expect(modal).toMatch(/conferindoOHorario \|\| conferindoAAbertura \|\| carregandoSalas \? 'Conferindo o horário…'/)
  })
})

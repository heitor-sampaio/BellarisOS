import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A6 da 45ª (princípio 7 — o Heitor, 26/11: "isso não é ser intuitivo, é ser
 * explicativo"; a R28 do Heitor, 27/11: "Fica Check-in em todos os lugares").
 *
 * A janela do agendamento tinha "Confirmar agendamento", "Check-in" e "Check-in
 * e iniciar" com a dica "O que cada botão faz". Os nomes ficam (R28) e a dica
 * sai: a ORDEM é a do caminho — confirmar, fazer o check-in, iniciar —, com um
 * só em destaque (o próximo passo).
 */

const JANELA = readFileSync(join(__dirname, '..', 'components/branch/appointment-sheet.tsx'), 'utf8')

describe('A6: Confirmar, Check-in e iniciar, na ordem do caminho, sem a dica', () => {
  it('a dica "O que cada botão faz" saiu', () => {
    expect(JANELA).not.toContain('O que cada botão faz')
    expect(JANELA).not.toContain('data-o-que-cada-um-faz')
  })
  it('os botões vêm na ordem do caminho: Confirmar → Check-in → Check-in e iniciar → Iniciar', () => {
    const confirmar = JANELA.indexOf('<CheckCircle2 size={14} /> Confirmar agendamento')
    const checkin = JANELA.indexOf('<DoorOpen size={14} /> Check-in')
    const chegarEIniciar = JANELA.indexOf('<Play size={14} /> Check-in e iniciar')
    const iniciar = JANELA.indexOf('<Play size={14} /> Iniciar atendimento')
    for (const i of [confirmar, checkin, chegarEIniciar, iniciar]) expect(i).toBeGreaterThan(-1)
    expect(confirmar).toBeLessThan(checkin)
    expect(checkin).toBeLessThan(chegarEIniciar)
    expect(chegarEIniciar).toBeLessThan(iniciar)
  })
  it('um só em destaque: cada um é primário só quando é o próximo passo', () => {
    expect(JANELA).toContain("className={principal === 'confirmar' ? 'btn-primary' : 'btn-secondary'}")
    expect(JANELA).toContain("className={principal === 'chegou' ? 'btn-primary' : 'btn-secondary'}")
    expect(JANELA).toContain("className={principal === 'chegarEIniciar' ? 'btn-primary' : 'btn-secondary'}")
  })
})

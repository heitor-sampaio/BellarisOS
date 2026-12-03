import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * A5 da 65ª simulação (FU-04: "Vale em toda tela que mostra hora", "no
 * histórico do atendimento"; princípio 3).
 *
 * A Dra. Lindinalva abriu pelo portal da rede o atendimento concluído da C07,
 * em Noronha: o aviso do topo dizia "Atendimento concluído em 03/12/2026 às
 * 04:09" sem "Horário de Fernando de Noronha", e o Histórico da mesma tela
 * dizia. O aviso do topo diz o relógio da unidade junto de cada hora dele (a
 * conclusão e a confirmação pelo app), o mesmo rótulo curto (`NotaDoFuso`, que
 * cala em Brasília).
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')

describe('A5: o aviso do atendimento concluído diz o relógio da unidade', () => {
  const f = fonte('components', 'branch', 'appointment-session.tsx')

  it('"Atendimento concluído em …" leva a nota junto da hora', () => {
    expect(f).toMatch(/✓ Atendimento concluído em \{formatarNoFuso\(appointment\.completedAt, "dd\/MM\/yyyy 'às' HH:mm", fuso\)\}\s*<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
  })

  it('"Confirmado pelo cliente em …" também', () => {
    expect(f).toMatch(/✓ Confirmado pelo cliente em \{formatarNoFuso\(appointment\.clientConfirmedAt, "dd\/MM\/yyyy 'às' HH:mm", fuso\)\}\s*<NotaDoFuso fuso=\{fuso\} prefixo=" · " \/>/)
  })
})

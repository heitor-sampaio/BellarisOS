import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDeQuemRespondeAFicha } from '@/lib/equipe/textos-de-quem-pode'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * A4 da 52ª (princípio 3): a recusa da ficha de saúde em branco, ao finalizar
 * (o atendimento já iniciado), prometia "a cliente, pelo app" — e o app só
 * oferece a ficha com o agendamento marcado ou confirmado (D6 da 48ª,
 * `STATUS_QUE_ABREM_A_FICHA`). Com o atendimento iniciado, a frase não oferece
 * o caminho do app.
 */
describe('a recusa da ficha de saúde com o atendimento iniciado (A4)', () => {
  it('sem "pelo app"', () => {
    expect(textoDeQuemRespondeAFicha(['Ana Lima'], { iniciado: true }))
      .toBe('Quem responde a ficha de saúde é quem tem o Prontuário em Gerenciar (Ana Lima), ou a cliente, pelo link.')
    expect(textoDeQuemRespondeAFicha([], { iniciado: true }))
      .toBe('Quem responde a ficha de saúde é quem tem o Prontuário em Gerenciar, ou a cliente, pelo link.')
  })
  it('a recusa do servidor (finalizar, gerar o plano) e a janela do Finalizar dizem que o atendimento já começou', () => {
    expect(ler('lib/atendimento/quem-responde-a-ficha.ts')).toMatch(/textoDeQuemRespondeAFicha\([^)]*\), \{ iniciado: true \}\)/)
    const sessao = ler('components/branch/appointment-session.tsx')
    expect(sessao).toMatch(/textoDeQuemRespondeAFicha\(quemResponde, \{ iniciado: true \}\)/)
    expect(sessao).toMatch(/textoDeQuemRespondeAFicha\(f\.quem, \{ iniciado: true \}\)/)
  })
})

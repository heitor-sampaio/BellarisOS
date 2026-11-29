import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as comQuem from '@/lib/clientes/com-quem-no-remarcar'

/**
 * Arremate do D12 da 47ª simulação (princípio 7: a mensagem curta e certa): no
 * remarcar do app para outra unidade, quando a profissional ATENDE lá mas não
 * realiza o procedimento, o texto dizia "X não atende em Y" — e ela atende.
 * Os dois casos se distinguem: "X não realiza Drenagem em Y: o horário novo
 * fica com quem estiver livre lá." e o "X não atende em Y: …" de antes.
 * Decisão do Claude, 29/11.
 */
type Texto = (a: { profissional: string | null; procedimento: string | null; unidade: string | null; atendeLa: boolean }) => string

describe('o aviso de quem fica com o horário novo noutra unidade', () => {
  const texto = (comQuem as Record<string, unknown>).avisoDeQuemFicaNoRemarcar as Texto | undefined
  it('atende lá e não realiza o procedimento × não atende lá', () => {
    expect(typeof texto, 'avisoDeQuemFicaNoRemarcar existe').toBe('function')
    expect(texto!({ profissional: 'Ana', procedimento: 'Drenagem', unidade: 'Batel', atendeLa: true }))
      .toBe('Ana não realiza Drenagem em Batel: o horário novo fica com quem estiver livre lá.')
    expect(texto!({ profissional: 'Ana', procedimento: 'Drenagem', unidade: 'Batel', atendeLa: false }))
      .toBe('Ana não atende em Batel: o horário novo fica com quem estiver livre lá.')
    expect(texto!({ profissional: null, procedimento: 'Drenagem', unidade: 'Batel', atendeLa: true }))
      .toBe('O horário novo fica com quem estiver livre lá.')
  })
  it('a tela do remarcar usa o aviso, com o procedimento e se ela atende na unidade escolhida', () => {
    const tela = readFileSync(join(__dirname, '..', 'components/client-portal/alterar-agendamento.tsx'), 'utf8')
    expect(tela).toMatch(/avisoDeQuemFicaNoRemarcar\(\{[^}]*atendeLa: !!escolhida\?\.comAMesma/)
    expect(tela).not.toMatch(/não atende em \$\{/)
    const pagina = readFileSync(join(__dirname, '..', 'app/[slug]/cliente/agendamentos/[id]/page.tsx'), 'utf8')
    expect(pagina).toMatch(/procedimento=\{a\.procedures\?\.name \?\? null\}/)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ultimaVisita from '@/lib/clientes/ultima-visita'

/**
 * Conferência 2, Indicadores (CC-01; FU-02): a "última visita antes do sistema"
 * é um DIA, sem hora. O banco a devolve como a meia-noite da rede (ou da
 * unidade de cadastro); lida no fuso de outra unidade, mais a oeste, caía na
 * véspera, e a cliente ganhava um dia a mais sem vir.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const f = ultimaVisita as unknown as {
  instanteDaVisitaDeAntes?: (iso: string) => string
  instanteDaUltimaVisita?: (ultima: string | null, antes: string | null | undefined) => string | null
  diasDesdeAUltimaVisita: (iso: string | null, agora: Date, fuso: string) => number | null
}
const FUSOS = ['America/Sao_Paulo', 'America/Manaus', 'America/Rio_Branco', 'America/Noronha']
const AGORA = new Date('2026-12-16T18:00:00.000Z')
// 01/12 à meia-noite de Brasília, como o banco devolve.
const MEIA_NOITE_DE_BRASILIA = '2026-12-01T03:00:00+00:00'

describe('a visita de antes do sistema é o mesmo dia em todo fuso', () => {
  it('o Reativar clientes: 15 dias em Brasília, em Manaus, no Acre e em Noronha', () => {
    expect(f.instanteDaVisitaDeAntes, 'instanteDaVisitaDeAntes').toBeTypeOf('function')
    for (const fuso of FUSOS) {
      expect(f.diasDesdeAUltimaVisita(f.instanteDaVisitaDeAntes!(MEIA_NOITE_DE_BRASILIA), AGORA, fuso), fuso).toBe(15)
    }
  })

  it('a lista de Clientes: a visita que é a de antes do sistema', () => {
    expect(f.instanteDaUltimaVisita, 'instanteDaUltimaVisita').toBeTypeOf('function')
    for (const fuso of FUSOS) {
      const iso = f.instanteDaUltimaVisita!(MEIA_NOITE_DE_BRASILIA, '2026-12-01')
      expect(f.diasDesdeAUltimaVisita(iso, AGORA, fuso), fuso).toBe(15)
    }
  })

  it('a visita feita no sistema fica como está, também no dia da de antes', () => {
    const real = '2026-12-01T17:30:00+00:00'
    expect(f.instanteDaUltimaVisita!(real, '2026-12-01')).toBe(real)
    expect(f.instanteDaUltimaVisita!(real, null)).toBe(real)
    expect(f.instanteDaUltimaVisita!(MEIA_NOITE_DE_BRASILIA, null)).toBe(MEIA_NOITE_DE_BRASILIA)
    expect(f.instanteDaUltimaVisita!(null, null)).toBeNull()
  })

  it('as telas e o Copilot leem por elas', () => {
    expect(fonte('lib/metrics/unidade.ts')).toMatch(/antes_do_sistema === true && c\.ultima_visita \? instanteDaVisitaDeAntes\(c\.ultima_visita\)/)
    for (const l of ['app/[slug]/clients/layout.tsx', 'app/admin/clients/layout.tsx']) {
      expect(fonte(l), l).toMatch(/lastVisit:\s+instanteDaUltimaVisita\(lastVisitMap\.get\(c\.id\) \?\? null, c\.ultima_visita_antes\)/)
    }
    // O Copilot cortava o ISO (o dia em UTC): a visita das 22h saía no dia seguinte.
    const copilot = fonte('lib/copilot/ferramentas/clientes.ts')
    expect(copilot).not.toContain('x.ultimaVisita.slice(0, 10)')
    expect(copilot).toContain('dayKeyTZ(new Date(x.ultimaVisita), fuso)')
  })
})

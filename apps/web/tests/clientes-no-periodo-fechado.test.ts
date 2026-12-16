import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as periodo from '@/lib/metrics/period'
import * as quadros from '@/components/shared/quadros-de-clientes'

/**
 * Conferência 2, Indicadores (CC-04; princípio 3: a tela diz o que vale na
 * conta). No mês anterior e no personalizado com as duas datas, o "Clientes no
 * período" conta o período INTEIRO, com os agendamentos que ainda vão
 * acontecer. A dica dizia "até agora" nos dois.
 */
const AGORA = new Date('2026-12-16T13:00:00.000Z')
const p = (k: string, de?: string, ate?: string) => periodo.resolvePeriod(k, de, ate, AGORA)

describe('o recorte do "Clientes no período"', () => {
  it('conta até agora no período em curso, e até o fim no fechado', () => {
    const f = (periodo as unknown as { contaAteAgora?: (p: periodo.ResolvedPeriod) => boolean }).contaAteAgora
    expect(f, 'contaAteAgora em lib/metrics/period.ts').toBeTypeOf('function')
    for (const k of ['today', 'week', 'month', '30d', 'quarter', 'all']) expect(f!(p(k)), k).toBe(true)
    expect(f!(p('custom')), 'personalizado sem as datas é o mês').toBe(true)
    expect(f!(p('last_month'))).toBe(false)
    expect(f!(p('custom', '2026-12-01', '2026-12-31'))).toBe(false)
    expect(f!(p('custom', '2026-03-01', '2026-03-31'))).toBe(false)
  })

  it('a dica do período fechado não diz "até agora"', () => {
    // A dica guarda o texto fora do documento até abrir: a frase vem da função que ela usa.
    const f = (quadros as unknown as { recorteDosCancelados?: (ateAgora: boolean) => string }).recorteDosCancelados
    expect(f, 'recorteDosCancelados').toBeTypeOf('function')
    expect(f!(true)).toBe('Contados até agora, os cancelados e as faltas também. Relatórios → Agenda conta o período inteiro, com os que ainda vão acontecer.')
    expect(f!(false)).not.toContain('até agora')
    expect(f!(false)).toContain('período inteiro')
    expect(renderToStaticMarkup(createElement(quadros.ClientesDoPeriodo, { titulo: 'Clientes no período', subtitulo: 'x', etapas: [] }))).toContain('Clientes no período')
  })

  it('o dashboard da rede usa as duas', () => {
    const s = readFileSync(join(__dirname, '..', 'app/admin/dashboard/page.tsx'), 'utf8')
    expect(s).toMatch(/periodLabel\}\$\{contaAteAgora\(periodInfo\) \? ', até agora' : ''\}/)
    expect(s).toContain('ateAgora={contaAteAgora(periodInfo)}')
  })
})

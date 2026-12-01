import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Achado 6 da montagem da rede de demonstração (01/12; docs/regras/design.md,
 * "os cartões não se espremem"; princípio 7): no app da cliente, Histórico →
 * Procedimentos, a 390 px, a linha de baixo do cartão (quem atendeu, a
 * unidade, o dia e a hora) era um flex sem quebra: as quatro partes se
 * espremiam lado a lado, e "Dra. Ana Lima" saía uma palavra por linha
 * (três linhas), "Aurora Jardins" e "21 de nov. de 2026" em duas.
 * O conserto: a linha quebra entre as partes, e cada parte curta fica inteira.
 */
const fonte = readFileSync(join(__dirname, '..', 'components', 'client-portal', 'historico-tabs.tsx'), 'utf8')

/** O `style={{ … }}` do elemento marcado (do marcador até o fim do objeto). */
function estiloDe(marcador: string): string {
  const i = fonte.indexOf(marcador)
  expect(i, `o marcador ${marcador}`).toBeGreaterThanOrEqual(0)
  const fim = fonte.indexOf('}}', i)
  return fonte.slice(i, fim)
}

describe('o cartão do procedimento no app, a 390 px', () => {
  it('a linha de quem atendeu, unidade, dia e hora quebra entre as partes', () => {
    const linha = estiloDe('data-linha-do-procedimento')
    expect(linha).toMatch(/flexWrap: 'wrap'/)
  })
  it('quem atendeu, a unidade e o dia não se partem palavra a palavra', () => {
    // Não encolhe ao lado das outras; só a parte maior que a linha inteira quebra dentro dela.
    expect(fonte).toMatch(/const PARTE_INTEIRA[^\n]*flexShrink: 0[^\n]*maxWidth: '100%'/)
    for (const m of ['data-quem-atendeu', 'data-unidade-do-atendimento', 'data-dia-do-atendimento']) {
      const i = fonte.indexOf(m)
      expect(i, m).toBeGreaterThanOrEqual(0)
      expect(fonte.slice(i, fonte.indexOf('>', i)), m).toMatch(/style=\{PARTE_INTEIRA\}/)
    }
  })
  it('nenhuma informação some: as quatro partes seguem no cartão', () => {
    expect(fonte).toMatch(/\{p\.professional_name\}/)
    expect(fonte).toMatch(/\{p\.unidade\}/)
    expect(fonte).toMatch(/\{p\.horario\}/)
    expect(fonte).toMatch(/toLocaleDateString\('pt-BR', \{ timeZone: fuso/)
  })
})

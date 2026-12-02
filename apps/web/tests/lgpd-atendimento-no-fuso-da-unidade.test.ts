import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { agendamentoParaOTitular, horaDoAtendimentoNoPdf } from '@/lib/lgpd/export'

/**
 * FU-02 (Indicadores: "Todo dia e toda hora de uma unidade saem no fuso dela") e a
 * Decisão do Claude 7 da 58ª (01/12): no pacote da LGPD, a hora de cada atendimento
 * sai no fuso da unidade DELE, com o relógio dito fora de Brasília (FU-04); o "gerado
 * em" fica no fuso da rede (FU-05). O atendimento das 21:00 em Manaus saía no pacote
 * como 22:00 (-03:00), o fuso da rede, sem dizer o relógio.
 */
const MANAUS = 'America/Manaus'
const vinteEUmaEmManaus = '2026-12-02T01:00:00.000Z'

describe('o atendimento no PDF do pacote', () => {
  it('em Manaus: a hora de Manaus, e o relógio', () => {
    expect(horaDoAtendimentoNoPdf(vinteEUmaEmManaus, MANAUS)).toMatch(/^01\/12\/2026,? 21:00 \(horário de Manaus\)$/)
  })
  it('em Brasília: só a hora', () => {
    expect(horaDoAtendimentoNoPdf(vinteEUmaEmManaus, 'America/Sao_Paulo')).toMatch(/^01\/12\/2026,? 22:00$/)
  })
  it('sem a hora, o traço', () => {
    expect(horaDoAtendimentoNoPdf(null, MANAUS)).toBe('—')
  })
})

describe('o atendimento no JSON do pacote', () => {
  it('em Manaus: o instante no fuso de Manaus, e o relógio logo depois da data', () => {
    const a = agendamentoParaOTitular({ data: vinteEUmaEmManaus, procedimento: 'Limpeza', concluido_em: '2026-12-02T01:40:00.000Z' }, MANAUS)
    expect(a).toEqual({ data: '2026-12-01T21:00:00-04:00', relogio: 'horário de Manaus', procedimento: 'Limpeza', concluidoEm: '2026-12-01T21:40:00-04:00' })
    expect(Object.keys(a).slice(0, 2)).toEqual(['data', 'relogio'])
  })
  it('em Brasília: como sempre, sem o relógio', () => {
    expect(agendamentoParaOTitular({ data: vinteEUmaEmManaus, procedimento: 'Limpeza' }, 'America/Sao_Paulo'))
      .toEqual({ data: '2026-12-01T22:00:00-03:00', procedimento: 'Limpeza' })
  })
})

describe('o pacote usa o fuso da unidade de cada atendimento', () => {
  const fonte = readFileSync(path.join(__dirname, '..', 'lib', 'lgpd', 'export.ts'), 'utf8')
  it('lê o fuso das unidades', () => {
    expect(fonte).toMatch(/from\('branches'\)\.select\('id, name, fuso'\)/)
  })
  it('o PDF escreve a hora pelo fuso da unidade', () => {
    expect(fonte).toMatch(/\$\{horaDoAtendimentoNoPdf\(a\.scheduled_at, fusoDe\(a\.branch_id\)\)\} — \$\{proc\}/)
  })
  it('o JSON troca os agendamentos pelos do fuso da unidade, fora do fuso da rede', () => {
    expect(fonte).toMatch(/payload\.agendamentos = agendamentosDoTitular/)
  })
})

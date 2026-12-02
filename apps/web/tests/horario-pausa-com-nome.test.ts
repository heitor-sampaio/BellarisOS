import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as editor from '@/lib/unidades/horario-no-editor'

// A2 da 62ª (AG-01: a unidade tem horário "com pausa"; princípio 7): o dia com
// pausa aparecia como dois períodos sem nome, "07:00 às 12:00 e 13:00 às
// 22:00". A dona escreveu a pausa (12:00 e 13:00) nos campos do 2º período e
// gravou 07–12 e 12–13: a unidade fechava às 13:00. O dia diz os campos pelo
// nome: "Abre 07:00 · Pausa 12:00 às 13:00 · Fecha 22:00". O que se grava
// continua os dois períodos (decisão do Claude, 02/12).
describe('o editor de horário diz cada campo pelo nome', () => {
  const nomes = (total: number) => Array.from({ length: total }, (_, n) => ({
    de: editor.nomeDoCampoDoHorario?.('Segunda', n, total, 'de'),
    ate: editor.nomeDoCampoDoHorario?.('Segunda', n, total, 'ate'),
  }))

  it('sem pausa: Abre e Fecha', () => {
    expect(nomes(1)).toEqual([{
      de: { nome: 'Abre', rotulo: 'Segunda, abre às' },
      ate: { nome: 'Fecha', rotulo: 'Segunda, fecha às' },
    }])
  })
  it('com pausa: Abre, a pausa (de … às …) e Fecha, na ordem do dia', () => {
    expect(nomes(2)).toEqual([
      { de: { nome: 'Abre', rotulo: 'Segunda, abre às' }, ate: { nome: 'Pausa', rotulo: 'Segunda, fecha às (início da pausa)' } },
      { de: { nome: 'às', rotulo: 'Segunda, abre às (fim da pausa)' }, ate: { nome: 'Fecha', rotulo: 'Segunda, fecha às' } },
    ])
  })
  it('o editor usa os nomes, e a pausa fica junta (sem o "e" entre dois períodos)', () => {
    const f = readFileSync(join(__dirname, '..', 'components/shared/editor-de-horario.tsx'), 'utf8')
    expect(f).toMatch(/nomeDoCampoDoHorario\(/)
    expect(f).toMatch(/data-pausa-do-dia/)
    expect(f).not.toMatch(/>e<\/span>/)
  })
})

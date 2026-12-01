import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { comAPausa } from '@/lib/unidades/horario-no-editor'

// A6 da 55ª (AG-64: o editor parte do horário da unidade, e a pausa continua
// pausa). Com as unidades abertas 24 horas, desmarcar "Segue o horário da
// unidade" abre cada dia em "24 horas" — o da unidade. Para pôr a pausa da
// Dra. Benvinda (09:45 às 10:45), o dia inteiro não tinha o "Pausa": era
// preciso "Escolher o horário", que voltava a 08:00–20:00, e redigitar a
// meia-noite nos dois períodos.
describe('a pausa no dia de 24 horas parte do dia inteiro', () => {
  it('o dia inteiro ganha a pausa e segue da meia-noite à meia-noite', () => {
    expect(comAPausa([{ de: '00:00', ate: '24:00' }])).toEqual([{ de: '00:00', ate: '12:00' }, { de: '13:00', ate: '24:00' }])
  })
  it('o período comum, como antes', () => {
    expect(comAPausa([{ de: '08:00', ate: '20:00' }])).toEqual([{ de: '08:00', ate: '12:00' }, { de: '13:00', ate: '20:00' }])
  })
  it('o editor oferece o "Pausa" também no dia de 24 horas', () => {
    const f = readFileSync(join(__dirname, '..', 'components/shared/editor-de-horario.tsx'), 'utf8')
    expect(f).toMatch(/aberto && lista\.length === 1 && \(/)
    expect(f).toMatch(/mudar\(chave, comAPausa\(lista\)\)/)
  })
})

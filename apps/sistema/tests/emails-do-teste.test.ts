import { describe, expect, it } from 'vitest'
import { textoDosEmails } from '@/lib/redes/emails-do-teste'

/** A linha dos e-mails na janela da rede em teste (27/12: "E-mails: 3 de 7, o último hoje às 9h"). */
const agora = new Date('2026-12-30T18:00:00Z')
const r = (p: Partial<Parameters<typeof textoDosEmails>[0]> = {}) =>
  textoDosEmails({ enviados: 3, ultimo_em: '2026-12-30T12:00:00Z', falhou: false, saiu: false, ...p }, agora)

describe('textoDosEmails', () => {
  it('quantos foram e quando, no relógio de Brasília', () => {
    expect(r()).toBe('3 de 7, o último hoje às 9h')
    expect(r({ ultimo_em: '2026-12-30T12:05:00Z' })).toBe('3 de 7, o último hoje às 9h05')
    expect(r({ ultimo_em: '2026-12-30T01:30:00Z' })).toBe('3 de 7, o último ontem às 22h30')
    expect(r({ ultimo_em: '2026-12-27T12:00:00Z' })).toBe('3 de 7, o último em 27/12 às 9h')
  })
  it('nenhum, quem saiu e a falha', () => {
    expect(r({ enviados: 0, ultimo_em: null })).toBe('nenhum ainda')
    expect(r({ enviados: 0, ultimo_em: null, falhou: true })).toBe('nenhum ainda, o envio falhou')
    expect(r({ falhou: true })).toBe('3 de 7, o último hoje às 9h, o envio falhou')
    expect(r({ saiu: true, falhou: true })).toBe('3 de 7, o último hoje às 9h, saiu da lista')
  })
})

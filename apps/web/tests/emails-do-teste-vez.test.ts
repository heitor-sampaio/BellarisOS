import { describe, expect, it } from 'vitest'
import { numeroDaVez, TETO_POR_DIA, type RedeNaFila } from '@/lib/emails-do-teste/vez'
import { TOTAL_DE_EMAILS } from '@estetica-os/nucleo/lib/redes/emails-do-teste'

/** Um e-mail por dia, em ordem (o Heitor, 27/12: "uma sequencia de emails para ser enviada, um por dia"). */
const rede = (p: Partial<RedeNaFila> = {}): RedeNaFila => ({
  tenant_id: 't', auth_id: 'a', nome: 'Helena Prado', email: 'h@x.test', entrou_em: '2026-12-27T15:00:00Z',
  fim_do_teste: '2027-01-04T02:59:59Z', tem_unidade: true, ultimo_numero: 0, ultimo_enviado_em: null,
  pendente: null, pendente_situacao: null, tentativas: 0, ...p,
})
/** A hora de Brasília. */
const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`)

describe('numeroDaVez', () => {
  it('são sete, com teto de 60 por dia', () => { expect([TOTAL_DE_EMAILS, TETO_POR_DIA]).toEqual([7, 60]) })
  it('o primeiro sai a qualquer hora no dia do cadastro; depois, das 9h em diante', () => {
    expect(numeroDaVez(rede(), br('2026-12-27', '03:10'))).toBe(1)
    expect(numeroDaVez(rede(), br('2026-12-28', '03:10'))).toBeNull()
    expect(numeroDaVez(rede(), br('2026-12-28', '09:00'))).toBe(1)
  })
  it('os outros, a partir das 9h de Brasília, em dia novo', () => {
    const r = rede({ ultimo_numero: 1, ultimo_enviado_em: br('2026-12-27', '23:30').toISOString() })
    expect(numeroDaVez(r, br('2026-12-27', '23:50'))).toBeNull()
    expect(numeroDaVez(r, br('2026-12-28', '00:30'))).toBeNull()
    expect(numeroDaVez(r, br('2026-12-28', '08:59'))).toBeNull()
    expect(numeroDaVez(r, br('2026-12-28', '09:00'))).toBe(2)
  })
  it('perdeu um dia: segue de um em um', () => {
    const r = rede({ ultimo_numero: 2, ultimo_enviado_em: br('2026-12-27', '09:00').toISOString() })
    expect(numeroDaVez(r, br('2026-12-30', '10:00'))).toBe(3)
  })
  it('o que falhou, ou ficou no meio, repete o mesmo número', () => {
    const r = rede({ ultimo_numero: 2, ultimo_enviado_em: br('2026-12-27', '09:00').toISOString(), pendente: 3, pendente_situacao: 'falhou', tentativas: 9 })
    expect(numeroDaVez(r, br('2026-12-28', '10:00'))).toBe(3)
    expect(numeroDaVez({ ...r, pendente_situacao: 'enviando' }, br('2026-12-28', '10:00'))).toBe(3)
  })
  it('recusado pelo Resend ou acabou a sequência: nada', () => {
    expect(numeroDaVez(rede({ pendente: 1, pendente_situacao: 'recusado', tentativas: 1 }), br('2026-12-28', '10:00'))).toBeNull()
    expect(numeroDaVez(rede({ ultimo_numero: 7, ultimo_enviado_em: br('2026-12-27', '09:00').toISOString() }), br('2026-12-28', '10:00'))).toBeNull()
  })
})

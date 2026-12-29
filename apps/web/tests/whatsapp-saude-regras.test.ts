import { describe, expect, it } from 'vitest'
import {
  classificarErro, enderecoDoLugar, faixaDoGasto, juntar, lerEnvio, lerQualidade, pagamentoDe, situacaoDe, type Leitura,
} from '@/lib/whatsapp/saude-regras'

/** A saúde do WhatsApp oficial (o Heitor, 28/12): a pior situação vale, e o que não se leu não vira problema. */
const boa: Leitura = { envio: { podeEnviar: 'AVAILABLE', bloqueios: [] }, qualidade: 'alta', pagamento: true, tokenRecusado: false }
const ver = (l: Leitura | null, recusa: string | null = null) => {
  const r = situacaoDe(l, recusa)
  return [r.situacao, r.motivos.map(m => m.tipo)]
}
const corpoDe = (geral: string, entidades: object[] = []) => ({ id: '1', health_status: { can_send_message: geral, entities: entidades } })
const pagamentoRuim = { entity_type: 'WABA', id: '2', can_send_message: 'BLOCKED', errors: [{ error_code: 141006, error_description: 'There is an error with the payment method.', possible_solution: 'Add a payment method.' }] }

describe('a situação do número', () => {
  it('cada linha da tabela do desenho', () => {
    expect(ver(boa)).toEqual(['ok', []])
    expect(ver(null)).toEqual(['nao_conferido', []])
    expect(ver({ ...boa, pagamento: false })).toEqual(['parado', ['sem_pagamento']])
    expect(ver(boa, '2026-12-28T10:00:00Z')).toEqual(['parado', ['pagamento_recusado']])
    expect(ver(null, '2026-12-28T10:00:00Z')).toEqual(['parado', ['pagamento_recusado']])
    expect(ver({ ...boa, tokenRecusado: true })).toEqual(['parado', ['token']])
    expect(ver({ ...boa, envio: { podeEnviar: 'BLOCKED', bloqueios: [] } })).toEqual(['parado', ['bloqueado']])
    expect(ver({ ...boa, envio: { podeEnviar: 'LIMITED', bloqueios: [] } })).toEqual(['atencao', ['limitado']])
    expect(ver({ ...boa, qualidade: 'media' })).toEqual(['atencao', ['qualidade_media']])
    expect(ver({ ...boa, qualidade: 'baixa' })).toEqual(['atencao', ['qualidade_baixa']])
    expect(ver({ ...boa, qualidade: 'sem_nota' })).toEqual(['ok', []])
  })
  it('a pior vale, e o motivo dela vem primeiro', () => {
    expect(ver({ ...boa, qualidade: 'baixa', pagamento: false })).toEqual(['parado', ['sem_pagamento', 'qualidade_baixa']])
  })
  it('o campo que não se leu não vira problema; sem saber se envia, não se diz que está tudo certo', () => {
    expect(ver({ ...boa, qualidade: null, pagamento: null })).toEqual(['ok', []])
    expect(ver({ ...boa, envio: null })).toEqual(['nao_conferido', []])
    expect(ver({ ...boa, envio: null, qualidade: 'baixa' })).toEqual(['atencao', ['qualidade_baixa']])
  })
  it('o bloqueio por pagamento leva ao pagamento, uma vez só', () => {
    const envio = lerEnvio(corpoDe('BLOCKED', [pagamentoRuim]))
    const r = situacaoDe({ ...boa, envio, pagamento: false }, '2026-12-28T10:00:00Z')
    expect(r.motivos.map(m => [m.tipo, m.lugar])).toEqual([['sem_pagamento', 'pagamento']])
    expect(situacaoDe({ ...boa, envio }, null).motivos.map(m => m.tipo)).toEqual(['pagamento_recusado'])
  })
  it('sem pagamento, diz que a resposta em 24 horas continua', () => {
    const [m] = situacaoDe({ ...boa, pagamento: false }, null).motivos
    expect(m!.texto).toMatch(/templates não saem/)
    expect(m!.texto).toMatch(/24 horas/)
  })
  it('o motivo que não conhecemos aparece como a Meta o escreveu', () => {
    const envio = lerEnvio(corpoDe('LIMITED', [{ entity_type: 'PHONE_NUMBER', id: '1', can_send_message: 'LIMITED', additional_info: ['Your display name has not been approved yet.'] }]))
    const [m] = situacaoDe({ ...boa, envio }, null).motivos
    expect(m!.tipo).toBe('limitado')
    expect(m!.texto).toContain('Your display name has not been approved yet.')
  })
})

describe('o que a Meta respondeu', () => {
  it('envio e qualidade', () => {
    expect(lerEnvio(corpoDe('AVAILABLE'))).toEqual({ podeEnviar: 'AVAILABLE', bloqueios: [] })
    expect(lerEnvio(corpoDe('OUTRO'))).toBeNull()
    expect(lerEnvio({})).toBeNull()
    expect(lerEnvio(null)).toBeNull()
    expect(['GREEN', 'YELLOW', 'RED', 'NA', 'UNKNOWN'].map(q => lerQualidade({ quality_rating: q }))).toEqual(['alta', 'media', 'baixa', 'sem_nota', 'sem_nota'])
    expect(lerQualidade({})).toBeNull()
    expect(lerQualidade({ quality_rating: 'ROXO' })).toBeNull()
  })
  it('token recusado, campo recusado e sem resposta são coisas diferentes', () => {
    expect(classificarErro(401, 190)).toEqual({ tipo: 'token' })
    expect(classificarErro(400, 190)).toEqual({ tipo: 'token' })
    expect(classificarErro(400, 100)).toEqual({ tipo: 'recusou' })
    expect(classificarErro(403, 200)).toEqual({ tipo: 'recusou' })
    expect(classificarErro(500, null)).toEqual({ tipo: 'sem_resposta' })
    for (const c of [1, 2, 4, 17, 32, 613, 80007, 80008]) expect(classificarErro(400, c)).toEqual({ tipo: 'sem_resposta' })
    expect(classificarErro(429, null)).toEqual({ tipo: 'sem_resposta' })
  })
  it('sem resposta mantém o que se sabia; o campo recusado apaga', () => {
    const valor = <T,>(v: T) => ({ tipo: 'valor' as const, valor: v })
    expect(juntar(boa, { envio: valor(boa.envio), qualidade: { tipo: 'sem_resposta' }, pagamento: { tipo: 'recusou' } }))
      .toEqual({ leitura: { ...boa, pagamento: null }, completa: false })
    expect(juntar(null, { envio: valor(boa.envio), qualidade: valor('alta' as const), pagamento: valor(true) })).toEqual({ leitura: boa, completa: true })
    // O token recusado não apaga o resto, e o aceito limpa a marca.
    const t = juntar(boa, { envio: { tipo: 'token' }, qualidade: { tipo: 'token' }, pagamento: { tipo: 'token' } })
    expect(t).toEqual({ leitura: { ...boa, tokenRecusado: true }, completa: true })
    expect(juntar(t.leitura, { envio: valor(boa.envio), qualidade: valor('alta' as const), pagamento: valor(true) }).leitura.tokenRecusado).toBe(false)
    // Ninguém respondeu: o token recusado de antes continua recusado.
    const s = { tipo: 'sem_resposta' as const }
    expect(juntar(t.leitura, { envio: s, qualidade: s, pagamento: s })).toEqual({ leitura: t.leitura, completa: false })
    // Sem o id da conta, o pagamento nunca é perguntado: isso não é a Meta aceitando a conexão.
    expect(juntar(t.leitura, { envio: s, qualidade: s, pagamento: { tipo: 'recusou' } }).leitura.tokenRecusado).toBe(true)
  })
})

describe('a forma de pagamento que não veio', () => {
  it('só é "sem pagamento" sem prova de que o token não enxerga o campo', () => {
    expect(pagamentoDe(true, false, false)).toBe(true)
    expect(pagamentoDe(false, false, false)).toBe(false)
    // A Meta já cobrou deste número e o campo nunca apareceu: o token não o enxerga.
    expect(pagamentoDe(false, false, true)).toBeNull()
    // Já apareceu e sumiu: foi tirada, mesmo com cobranças antigas.
    expect(pagamentoDe(false, true, true)).toBe(false)
  })
})

describe('os lugares e as faixas', () => {
  it('o link é o da conta', () => {
    expect(enderecoDoLugar('pagamento', '123')).toContain('waba_id=123')
    expect(enderecoDoLugar('qualidade', '123')).toMatch(/phone-numbers.*waba_id=123/)
    expect(enderecoDoLugar('conta', null)).toMatch(/^https:\/\/business\.facebook\.com\//)
    expect(enderecoDoLugar(null, '123')).toBeNull()
  })
  it('80% e 100% do limite', () => {
    expect([7999, 8000, 9999, 10_000, 30_000].map(g => faixaDoGasto(g, 10_000))).toEqual([0, 80, 80, 100, 100])
    expect(faixaDoGasto(500, 0)).toBe(0)
  })
})

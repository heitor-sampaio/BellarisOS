import { describe, it, expect } from 'vitest'
import { recusaDaConfig, padroesDoWhatsapp } from '@/lib/campanhas/recusas'
import type { ConfigDoWhatsapp } from '@/lib/campanhas/tipos'

const ID = '11111111-1111-4111-8111-111111111111'
const modelo = { templateId: ID, valores: {}, imagem: null }
const boa: ConfigDoWhatsapp = { numeroId: ID, mensagem: { tipo: 'texto', texto: 'Oi', imagem: null, foraDaJanela: null },
  intervaloMin: 30, intervaloMax: 60, horaInicio: '09:00', horaFim: '20:00', maxPorDia: 200, quemRecebe: 'nao_saiu' }
const r = (x: Partial<ConfigDoWhatsapp>) => recusaDaConfig({ ...boa, ...x }, false)

describe('a configuração do WhatsApp da campanha', () => {
  it('a boa passa, fixa, sem máximo e com template', () => {
    expect(r({})).toBeNull()
    expect(r({ intervaloMin: 1, intervaloMax: 1, maxPorDia: null })).toBeNull()
    expect(r({ mensagem: { tipo: 'modelo', modelo } })).toBeNull()
    expect(r({ mensagem: { tipo: 'texto', texto: '', imagem: 'rede/x.jpg', foraDaJanela: null } })).toBeNull()
  })
  it('diz o que falta', () => {
    expect(r({ numeroId: '' })).toBe('Escolha o número.')
    expect(r({ intervaloMin: 0 })).toBe('O intervalo começa em 1 segundo.')
    expect(r({ intervaloMin: 1.5 })).toBe('O intervalo é em segundos inteiros.')
    expect(r({ intervaloMin: 60, intervaloMax: 30 })).toBe('O segundo intervalo não pode ser menor que o primeiro.')
    expect(r({ horaInicio: '20:00', horaFim: '09:00' })).toBe('O horário de início precisa ser antes do fim.')
    expect(r({ horaInicio: '09:00', horaFim: '09:00' })).toBe('O horário de início precisa ser antes do fim.')
    expect(r({ horaFim: '25:00' })).toBe('Horário inválido.')
    expect(r({ maxPorDia: 0 })).toBe('O máximo por dia começa em 1.')
    expect(r({ mensagem: { tipo: 'texto', texto: '  ', imagem: null, foraDaJanela: null } })).toBe('Escreva a mensagem.')
    expect(r({ mensagem: { tipo: 'modelo', modelo: { ...modelo, templateId: '' } } })).toBe('Escolha o template.')
    expect(recusaDaConfig({ ...boa, mensagem: { tipo: 'texto', texto: 'Oi', imagem: null, foraDaJanela: { ...modelo, templateId: '' } } }, true))
      .toBe('Escolha o template para quem está fora da janela.')
  })
  it('o que veio torto da rede não passa nem quebra', () => {
    for (const torto of [null, undefined, 'x', {}, { ...boa, mensagem: null }, { ...boa, quemRecebe: 'todo_mundo' }]) {
      expect(recusaDaConfig(torto as unknown as ConfigDoWhatsapp, false)).toBeTruthy()
    }
  })
  it('os padrões de cada conexão', () => {
    expect(padroesDoWhatsapp(false)).toEqual({ intervaloMin: 30, intervaloMax: 60, horaInicio: '09:00', horaFim: '20:00', maxPorDia: 200 })
    expect(padroesDoWhatsapp(true)).toEqual({ intervaloMin: 5, intervaloMax: 5, horaInicio: '09:00', horaFim: '20:00', maxPorDia: null })
  })
})

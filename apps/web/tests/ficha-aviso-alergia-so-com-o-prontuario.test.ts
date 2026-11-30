import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { corpoDoAvisoDaFicha, nivelVeOProntuario } from '@/lib/pre-atendimento/aviso-da-ficha'

/**
 * R60 (o Heitor, 30/11: "A alergia só a quem tem o Prontuário (a proposta)";
 * D1 da 50ª): o aviso da ficha de saúde respondida diz a alergia só a quem tem
 * o Prontuário em Ver; a quem atende sem ele, o aviso diz só que a ficha foi
 * respondida. Era o único lugar em que dado de saúde chegava a quem não tem o
 * Prontuário (CLAUDE.md §14: "Mandar à tela dado clínico … sem podeVerClinico").
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('o texto do aviso da ficha respondida', () => {
  it('com o Prontuário, diz a alergia', () => {
    const corpo = corpoDoAvisoDaFicha({ nome: 'Ana', quando: '01/12, 10:00', alergia: 'pólen', veOProntuario: true })
    expect(corpo).toMatch(/^Ana respondeu a ficha para 01\/12, 10:00\./)
    expect(corpo).toContain('pólen')
  })
  it('sem o Prontuário, não diz a alergia', () => {
    expect(corpoDoAvisoDaFicha({ nome: 'Ana', quando: '01/12, 10:00', alergia: 'pólen', veOProntuario: false }))
      .toBe('Ana respondeu a ficha para 01/12, 10:00.')
  })
  it('sem alergia, o mesmo texto para os dois', () => {
    for (const ve of [true, false]) {
      expect(corpoDoAvisoDaFicha({ nome: 'Ana', quando: '01/12, 10:00', alergia: null, veOProntuario: ve }))
        .toBe('Ana respondeu a ficha para 01/12, 10:00.')
    }
  })
  it('sem o nome, "A cliente"', () => {
    expect(corpoDoAvisoDaFicha({ nome: null, quando: '01/12, 10:00', alergia: null, veOProntuario: false }))
      .toBe('A cliente respondeu a ficha para 01/12, 10:00.')
  })
})

describe('quem vê o Prontuário', () => {
  it('Ver e Gerenciar veem; Sem acesso e sem linha, não', () => {
    expect(nivelVeOProntuario('VIEW')).toBe(true)
    expect(nivelVeOProntuario('MANAGE')).toBe(true)
    expect(nivelVeOProntuario('NONE')).toBe(false)
    expect(nivelVeOProntuario(null)).toBe(false)
  })
})

describe('o aviso à profissional passa pela regra', () => {
  it('avisarAProfissional confere o Prontuário de quem recebe e monta o texto por corpoDoAvisoDaFicha', () => {
    const f = fonte('lib/pre-atendimento/ficha.ts')
    const corpo = f.slice(f.indexOf('async function avisarAProfissional'), f.indexOf('function mesmasRespostas'))
    expect(corpo).toMatch(/membroVeOProntuario\(admin, ag\.professional_id\)/)
    expect(corpo).toMatch(/corpoDoAvisoDaFicha\(/)
    expect(corpo).not.toMatch(/avisoDeAlergia\(/)
  })
  it('a Admin da rede vê o Prontuário pelo cargo de sistema, e o plano corta o módulo', () => {
    const a = fonte('lib/pre-atendimento/aviso-da-ficha.ts')
    expect(a).toMatch(/'NETWORK_ADMIN'/)
    expect(a).toMatch(/is_system/)
    expect(a).toMatch(/modulosForaDoPlano/)
  })
})

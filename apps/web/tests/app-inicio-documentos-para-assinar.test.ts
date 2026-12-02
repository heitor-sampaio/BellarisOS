import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A7 da 63ª (documentos DC-04, princípio 3): o Início do app dizia "1 documento
 * para assinar. Leia e assine pelo celular, antes do seu atendimento." com o
 * atendimento já concluído — a frase era fixa. O "antes do seu atendimento" só
 * vale com um atendimento por vir (ainda não iniciado) ligado a um documento a
 * assinar: o do agendamento, uma sessão do plano ou do pacote dele. Sem ele, a
 * frase não fala em atendimento (decisão do Claude, 02/12, 63ª).
 */
describe('o cartão "documentos para assinar" do Início do app', () => {
  it('com um atendimento por vir, "antes do seu atendimento"', async () => {
    const { textoDoParaAssinarNoApp } = await import('@/lib/documentos/para-assinar-no-app')
    expect(textoDoParaAssinarNoApp({ quantos: 1, antesDeUmAtendimento: true }))
      .toEqual({ titulo: '1 documento para assinar', linha: 'Leia e assine pelo celular, antes do seu atendimento.' })
  })

  it('sem atendimento por vir (o concluído, o plano sem sessão marcada), não fala em atendimento', async () => {
    const { textoDoParaAssinarNoApp } = await import('@/lib/documentos/para-assinar-no-app')
    expect(textoDoParaAssinarNoApp({ quantos: 2, antesDeUmAtendimento: false }))
      .toEqual({ titulo: '2 documentos para assinar', linha: 'Leia e assine pelo celular.' })
  })

  it('o atendimento por vir é o que ainda não começou', async () => {
    const { STATUS_ANTES_DO_ATENDIMENTO } = await import('@/lib/documentos/para-assinar-no-app')
    expect([...STATUS_ANTES_DO_ATENDIMENTO]).toEqual(['SCHEDULED', 'CONFIRMED', 'ARRIVED'])
  })

  it('o Início usa a regra, e não a frase fixa', () => {
    const inicio = readFileSync(join(__dirname, '..', 'app', '[slug]', 'cliente', 'home', 'page.tsx'), 'utf8')
    expect(inicio).not.toContain('Leia e assine pelo celular, antes do seu atendimento.')
    expect(inicio).toContain('textoDoParaAssinarNoApp(')
    expect(inicio).toContain('STATUS_ANTES_DO_ATENDIMENTO')
  })

  it('o agendamento que ficou para trás sem ninguém marcar não é "por vir" (revisão da 63ª)', () => {
    const inicio = readFileSync(join(__dirname, '..', 'app', '[slug]', 'cliente', 'home', 'page.tsx'), 'utf8')
    const corpo = inicio.slice(inicio.indexOf('async function documentoAntesDeUmAtendimento'), inicio.indexOf('type ActivePackage'))
    // A janela das últimas 24 horas: o início de hoje em qualquer fuso, como o cartão da agenda.
    expect(corpo).toMatch(/\.gte\('scheduled_at', /)
  })
})

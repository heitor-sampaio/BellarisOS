import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

/**
 * O silêncio da automação diz de que relógio é (EV-04: "a tela sempre diz
 * qual relógio é"; EV-06: o silêncio vale no relógio da unidade da mensagem).
 * Na rede de Tefé (America/Manaus), o painel Limites ("Não mandar mensagem
 * entre") e a janela "Ligar a automação?" não diziam se 21:00–08:00 era de
 * Manaus ou de Brasília. O nome é o do fuso das unidades ("horário de
 * Manaus", decisão do Claude 4 da 52ª); com unidades em fusos diferentes, o
 * de cada unidade. Rótulo curto, não explicação.
 */

const fonte = (arquivo: string) => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8')

describe('relogioDoSilencio', () => {
  it('as unidades num fuso só: o nome dele', async () => {
    const { relogioDoSilencio } = await import('@/lib/automacoes/relogio-do-silencio')
    expect(relogioDoSilencio(['America/Manaus'])).toBe('horário de Manaus')
    expect(relogioDoSilencio(['America/Manaus', 'America/Manaus'])).toBe('horário de Manaus')
    expect(relogioDoSilencio(['America/Sao_Paulo'])).toBe('horário de Brasília')
  })
  it('sem unidade (ou sem fuso), o de Brasília', async () => {
    const { relogioDoSilencio } = await import('@/lib/automacoes/relogio-do-silencio')
    expect(relogioDoSilencio([])).toBe('horário de Brasília')
    expect(relogioDoSilencio([null])).toBe('horário de Brasília')
  })
  it('fusos diferentes: o de cada unidade', async () => {
    const { relogioDoSilencio } = await import('@/lib/automacoes/relogio-do-silencio')
    expect(relogioDoSilencio(['America/Manaus', 'America/Sao_Paulo'])).toBe('horário de cada unidade')
  })
})

describe('as telas dizem o relógio do silêncio', () => {
  it('o painel Limites mostra o relógio junto de "Não mandar mensagem entre"', () => {
    const painel = fonte('components/admin/automacoes/painel-de-limites.tsx')
    expect(painel).toMatch(/Não mandar mensagem entre/)
    expect(painel).toMatch(/data-relogio-do-silencio/)
    expect(painel).toMatch(/relogio/)
  })
  it('a janela "Ligar a automação?" diz o relógio com o silêncio', () => {
    const editor = fonte('components/admin/automacoes/editor.tsx')
    expect(editor).toMatch(/data-relogio-do-silencio/)
    expect(editor).toMatch(/relogioDoSilencio/)
  })
  it('a página do editor lê o fuso das unidades ativas da rede', () => {
    const pagina = fonte('app/admin/automacoes/[id]/page.tsx')
    expect(pagina).toMatch(/unidadesParaCriar[^(]*\([^)]*'fuso'\)/)
    expect(pagina).toMatch(/relogioDoSilencio\(/)
  })
})

import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * A2 da 68ª simulação (princípio 3; plataforma PN-15): o Copilot fora do plano,
 * no navegador da rede em teste grátis, dizia "Ele entra com um plano que o
 * inclua, ou como adicional. Veja em Configurações → Assinatura.", e a
 * Assinatura do teste grátis não oferece adicional nenhum (os adicionais são
 * do plano). A frase do teste diz o mesmo que a Assinatura diz
 * (`oQueSemPlanoLibera`): ele entra com um plano que o inclua.
 */
describe('A2 da 68ª: o Copilot fora do teste grátis não promete adicional', () => {
  it('no teste grátis, só o plano; com plano, o adicional que o plano oferecer', async () => {
    const { comoOCopilotEntra, oQueSemPlanoLibera } = await import('@/lib/redes/texto-do-plano')
    expect(comoOCopilotEntra(true)).toBe('Ele entra com um plano que o inclua.')
    expect(comoOCopilotEntra(true)).not.toMatch(/adicional/)
    expect(oQueSemPlanoLibera('trial')).toContain(comoOCopilotEntra(true))
    expect(comoOCopilotEntra(false)).toBe('Ele entra com um plano que o inclua, ou como adicional, se o plano oferecer.')
  })

  it('o aviso do Copilot usa a frase de lib/redes/texto-do-plano', () => {
    const fonte = fs.readFileSync(path.resolve(__dirname, '../components/copilot/copilot-fora-do-plano.tsx'), 'utf8')
    expect(fonte).toMatch(/comoOCopilotEntra\(emTeste\)/)
    expect(fonte).not.toContain("'Ele entra com um plano que o inclua, ou como adicional.'")
  })
})

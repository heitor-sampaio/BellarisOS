import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * A2 da 68ª simulação (princípio 3; plataforma PN-15): o aviso do Copilot fora
 * do plano só promete o adicional "se o plano oferecer". A metade do teste
 * grátis saiu em 27/12: o teste tem o Copilot (o Heitor: "o teste gratis é pra
 * liberar o copilot tb"), e o aviso não aparece nele
 * (`copilot-no-teste-gratis.test.ts`).
 */
describe('A2 da 68ª: o Copilot fora do plano não promete adicional que o plano não tem', () => {
  it('o adicional, só se o plano oferecer', async () => {
    const { COMO_O_COPILOT_ENTRA } = await import('@/lib/redes/texto-do-plano')
    expect(COMO_O_COPILOT_ENTRA).toBe('Ele entra com um plano que o inclua, ou como adicional, se o plano oferecer.')
  })

  it('o aviso do Copilot usa a frase de lib/redes/texto-do-plano', () => {
    const fonte = fs.readFileSync(path.resolve(__dirname, '../components/copilot/copilot-fora-do-plano.tsx'), 'utf8')
    expect(fonte).toMatch(/\{COMO_O_COPILOT_ENTRA\}/)
    expect(fonte).not.toContain("'Ele entra com um plano que o inclua, ou como adicional.'")
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * O Heitor, 2026-12-03, sobre o login no app: "na pagina de login tem uns
 * avisos ali sobre equipe ou cliente e sobre a senha ser o cpf, tira esses
 * avisos". A tela de login é a mesma no app e no navegador: os dois saem.
 */
describe('o login sem os avisos', () => {
  const formulario = readFileSync(path.resolve(__dirname, '../app/(auth)/login/formulario-de-login.tsx'), 'utf8')

  it('sem o "Equipe ou cliente" nem a senha do primeiro acesso', () => {
    expect(formulario).not.toMatch(/Equipe ou cliente/)
    expect(formulario).not.toMatch(/primeiro acesso/)
    expect(formulario).not.toMatch(/CPF|passaporte|RNE/)
  })

  it('o título e os campos continuam', () => {
    expect(formulario).toMatch(/>\s*Entrar\s*</)
    expect(formulario).toMatch(/htmlFor="email"/)
    expect(formulario).toMatch(/Esqueci a senha/)
  })
})

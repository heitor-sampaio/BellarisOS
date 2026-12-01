import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A4 da 54ª simulação (DC-01, princípio 7): Documentos não tinha entrada no
 * app. Só se chegava pela URL, pelo aviso, pelo agendar ou pelo cartão do
 * Início, que só aparece com algo a assinar; os assinados ficavam sem caminho.
 * A barra tem cinco lugares e fica como está (`tests/app-da-cliente-barra.test.ts`):
 * a entrada mora no Perfil (decisão do Claude, 01/12).
 */
const perfil = readFileSync(join(__dirname, '..', 'app', '[slug]', 'cliente', 'perfil', 'page.tsx'), 'utf8')

describe('o Perfil do app leva aos Documentos', () => {
  it('tem o link para /cliente/documentos, com o rótulo "Documentos"', () => {
    expect(perfil).toMatch(/href=\{`\/\$\{slug\}\/cliente\/documentos`\}/)
    expect(perfil).toMatch(/data-documentos-no-perfil/)
    expect(perfil).toMatch(/>Documentos</)
  })
})

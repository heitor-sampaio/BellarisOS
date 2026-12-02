import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A2 da 61ª simulação (documentos DA-05: assinado, a tela confirma com os
 * títulos). Ao terminar de assinar UM documento, a tela dizia "Documento
 * assinado" e o código, sem dizer qual; com vários, o `AssinarJuntos` já lista
 * os títulos. A confirmação de um diz o título dele, logo abaixo. Decisão do
 * Claude, 02/12 (61ª), pela DA-05. Teste de estrutura: a confirmação só
 * aparece depois da assinatura (estado da tela), sem outro jeito sem navegador.
 */
const fonte = readFileSync(join(__dirname, '..', 'components', 'shared', 'tela-de-assinatura.tsx'), 'utf8')

describe('A2 da 61ª: "Documento assinado" diz qual', () => {
  it('a confirmação traz o título do documento, abaixo do "Documento assinado"', () => {
    const feito = fonte.slice(fonte.indexOf("if (modo === 'feito')"), fonte.indexOf('// ── Equipe (e papel)'))
    const titulo = feito.indexOf('>Documento assinado</h2>')
    expect(titulo).toBeGreaterThan(-1)
    const depois = feito.slice(titulo)
    expect(depois).toMatch(/<p data-titulo-assinado[^>]*>\{doc\.titulo\}<\/p>/)
    // Antes do código de verificação.
    expect(depois.indexOf('data-titulo-assinado')).toBeLessThan(depois.indexOf('Código de verificação'))
  })
})

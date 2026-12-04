import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A2 da 69ª simulação (crm-inbox IM-05: o destino se escolhe a cada
 * importação, clientes ou contatos do CRM; princípio 7, o nome certo). A tela
 * se chamava "Importar contatos" também com o destino Clientes, que é o padrão
 * e grava fichas. O título diz o que a importação faz no destino escolhido.
 */
const TELA = readFileSync(join(__dirname, '../components/branch/importador-de-contatos.tsx'), 'utf8')

describe('A2 da 69ª: o título da importação é o do destino', () => {
  it('clientes: "Importar clientes"; contatos do CRM: "Importar contatos do CRM"', async () => {
    const { tituloDaImportacao } = await import('@/lib/importacao/titulo')
    expect(tituloDaImportacao('clientes')).toBe('Importar clientes')
    expect(tituloDaImportacao('contatos')).toBe('Importar contatos do CRM')
  })

  it('a tela usa o título do destino, não um fixo', () => {
    expect(TELA).toContain('{tituloDaImportacao(destino)}')
    expect(TELA).not.toContain('<span>Importar contatos</span>')
  })
})

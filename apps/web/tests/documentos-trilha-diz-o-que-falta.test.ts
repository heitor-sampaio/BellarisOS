import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.setConfig({ testTimeout: 30_000 })

/**
 * A4 da 49ª simulação (documentos:DD-02 — "Faltam dados: CPF · …"): dentro do
 * documento em "faltam dados", a trilha dizia "Aguardando dados do cadastro",
 * sem dizer o quê. O banco guarda o que faltava no passo (`details.faltando`).
 */

const WEB = join(__dirname, '..')

describe('A4 da 49ª: o passo "faltam dados" da trilha diz o que falta', () => {
  it('com o que faltava: "Faltam dados: CPF · Endereço (…)"', async () => {
    const { rotuloDoEventoDaTrilha } = await import('@/lib/documentos/evento-da-trilha')
    expect(rotuloDoEventoDaTrilha('INCOMPLETO', { faltando: ['cliente.cpf', 'cliente.endereco'] }))
      .toBe('Faltam dados: CPF · Endereço (rua, número e bairro)')
  })

  it('sem o que faltava guardado: "Faltam dados"; os outros passos seguem o rótulo deles', async () => {
    const { rotuloDoEventoDaTrilha } = await import('@/lib/documentos/evento-da-trilha')
    expect(rotuloDoEventoDaTrilha('INCOMPLETO', null)).toBe('Faltam dados')
    expect(rotuloDoEventoDaTrilha('GERADO', null)).toBe('Texto montado')
  })

  it('a trilha do documento lê o detalhe do passo e usa o rótulo novo', () => {
    const f = readFileSync(join(WEB, 'actions', 'documentos.ts'), 'utf8')
    const i = f.indexOf('export async function trilhaDoDocumento(')
    const corpo = f.slice(i, f.indexOf('\nexport ', i + 10))
    expect(corpo).toMatch(/select\('kind, details, /)
    expect(corpo).toContain('rotuloDoEventoDaTrilha(')
  })
})

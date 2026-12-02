import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { telefoneNaPrevia, normalizarTelefone } from '@/lib/importacao/normalizar'

/**
 * A5 da 59ª simulação (crm-inbox:CL-04, princípio 3): o telefone do Paraguai
 * da C06 aparecia na prévia só com os dígitos ("595981123456"), e a ficha o
 * gravava com o "+" (`telefoneDaFichaImportada`). Decisão do Claude 8 do
 * relatório (02/12): entra como foi escrito, com o "+", e a prévia o mostra do
 * mesmo jeito que a ficha vai mostrar.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('o telefone na prévia é o que a ficha grava', () => {
  it('na ficha: o de fora com o "+", o brasileiro com a máscara', () => {
    expect(telefoneNaPrevia('clientes', normalizarTelefone('+595 981 123 456')!)).toBe('+595981123456')
    expect(telefoneNaPrevia('clientes', normalizarTelefone('(48) 99999-0000')!)).toBe('(48) 99999-0000')
  })
  it('no contato, o formato do WhatsApp, como a pessoa do CRM o guarda', () => {
    expect(telefoneNaPrevia('contatos', normalizarTelefone('(48) 99999-0000')!)).toBe('(48) 99999-0000')
    expect(telefoneNaPrevia('contatos', normalizarTelefone('+595 981 123 456')!)).toBe('595981123456')
  })
  it('a amostra da prévia usa a mesma conta', () => {
    const tela = fonte('components/branch/importador-de-contatos.tsx')
    expect(tela).toContain('telefoneNaPrevia(destino, d.phone)')
    expect(tela).not.toContain('maskPhone(d.phone)')
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CATEGORIAS_DE_ANEXO, ehAnexoClinico, rotuloDaCategoria } from '@/lib/clientes/anexos'

/**
 * atendimento:PT-06: "A aba Documentos fica só com o anexo comum (RG,
 * comprovante, 'outro', contrato)". O formulário da aba oferecia só Contrato e
 * Outro, e o RG anexado ficava gravado como "Contrato" (o primeiro da lista).
 * As categorias moram numa lista só (`lib/clientes/anexos.ts`): a da ficha, a
 * do Prontuário e a do pacote da LGPD.
 */
const ler = (arq: string) => readFileSync(join(__dirname, '..', arq), 'utf8')

describe('o anexo comum tem RG e comprovante (PT-06)', () => {
  const comuns = CATEGORIAS_DE_ANEXO.filter(c => !ehAnexoClinico(c.value))

  it('as quatro do comum: RG, comprovante, contrato e outro', () => {
    expect(comuns.map(c => c.value)).toEqual(['rg', 'comprovante', 'contrato', 'outro'])
    expect(rotuloDaCategoria('rg')).toBe('RG')
    expect(rotuloDaCategoria('comprovante')).toBe('Comprovante')
  })

  it('RG e comprovante não são prontuário', () => {
    expect(ehAnexoClinico('rg')).toBe(false)
    expect(ehAnexoClinico('comprovante')).toBe(false)
  })

  it('a aba Documentos e o pacote da LGPD usam a mesma lista', () => {
    const aba = ler('components/branch/client-documents-tab.tsx')
    expect(aba).toMatch(/CATEGORIAS_DE_ANEXO/)
    expect(aba).not.toMatch(/\{ value: 'contrato',\s+label: 'Contrato' \}/)
    const pacote = ler('lib/lgpd/export.ts')
    expect(pacote).toMatch(/Object\.fromEntries\(CATEGORIAS_DE_ANEXO\.map/)
    expect(pacote).not.toMatch(/termo_consentimento: 'Termo de consentimento'/)
  })
})

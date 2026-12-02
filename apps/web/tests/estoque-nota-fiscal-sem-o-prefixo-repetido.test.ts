import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDaNotaFiscal } from '@/lib/estoque/nota-fiscal'

/**
 * A1 da 60ª simulação (princípios 3 e 7): a pessoa digitou a nota "NF 1001", e
 * o lote, o Histórico e o "Aplicado em" diziam "NF NF 1001" — a tela punha "NF "
 * antes do que já começava com ele. O prefixo só entra quando a nota não o tem
 * (sem diferenciar maiúscula, com ou sem ponto ou espaço).
 */
describe('A1: a nota fiscal sem o "NF" repetido', () => {
  it('a nota só com o número ganha o "NF"', () => {
    expect(textoDaNotaFiscal('1001')).toBe('NF 1001')
    expect(textoDaNotaFiscal(' 004630 ')).toBe('NF 004630')
  })
  it('a nota que já começa com o NF fica como foi digitada', () => {
    expect(textoDaNotaFiscal('NF 1001')).toBe('NF 1001')
    expect(textoDaNotaFiscal('NF [sim] 1001')).toBe('NF [sim] 1001')
    expect(textoDaNotaFiscal('nf 2002')).toBe('nf 2002')
    expect(textoDaNotaFiscal('NF-1002')).toBe('NF-1002')
    expect(textoDaNotaFiscal('NF1001')).toBe('NF1001')
    expect(textoDaNotaFiscal('N.F. 1001')).toBe('N.F. 1001')
    expect(textoDaNotaFiscal('NF. 1001')).toBe('NF. 1001')
    expect(textoDaNotaFiscal('NFe 123')).toBe('NFe 123')
    expect(textoDaNotaFiscal('NF-e 123')).toBe('NF-e 123')
  })
  it('a NFC-e, a NFS-e e a NFe colada ao número também já têm o prefixo (revisão da 60ª)', () => {
    expect(textoDaNotaFiscal('NFC-e 123')).toBe('NFC-e 123')
    expect(textoDaNotaFiscal('NFS-e 55')).toBe('NFS-e 55')
    expect(textoDaNotaFiscal('NFCe 9')).toBe('NFCe 9')
    expect(textoDaNotaFiscal('NFSe 9')).toBe('NFSe 9')
    expect(textoDaNotaFiscal('NFe123')).toBe('NFe123')
  })
  it('a palavra que só começa com "nf" não conta como o prefixo', () => {
    expect(textoDaNotaFiscal('Nfernando 1')).toBe('NF Nfernando 1')
  })
  it('sem nota, nada', () => {
    expect(textoDaNotaFiscal(null)).toBeNull()
    expect(textoDaNotaFiscal('  ')).toBeNull()
  })
  it('o lote e o Histórico passam pela regra', () => {
    for (const arq of ['components/admin/admin-stock-view.tsx', 'components/admin/admin-stock-manage-modal.tsx']) {
      const t = readFileSync(join(__dirname, '..', arq), 'utf8')
      expect(t, arq).toMatch(/textoDaNotaFiscal\(/)
      expect(t, arq).not.toMatch(/`NF \$\{/)
    }
  })
})

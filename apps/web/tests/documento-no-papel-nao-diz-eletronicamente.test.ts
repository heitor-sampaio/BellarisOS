import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { frasesDaAssinatura } from '@/lib/documentos/frases-da-assinatura'

/**
 * O documento assinado no PAPEL não se diz "assinado eletronicamente" (51ª
 * simulação, achado do catálogo na DF-02; decisão do Claude, 30/11, pelo
 * princípio 3: o que a tela mostra é o que vale). O /verificar dizia "Assinado
 * eletronicamente em …, presencialmente, no papel", e o PDF punha o selo e a
 * nota da Lei 14.063 (assinatura eletrônica) num papel assinado à caneta. Os
 * outros canais (na tela, portal, link) seguem como estavam.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('as frases da assinatura por canal', () => {
  it('no papel: registrada, sem "eletronicamente"', () => {
    const f = frasesDaAssinatura('PAPEL')
    expect(f.verificar('01/12/2026, 10:00')).toBe('Assinado no papel, presencialmente, em 01/12/2026, 10:00 — assinatura registrada no sistema.')
    expect(f.rodape).not.toMatch(/eletronicamente/i)
    expect(f.nota).not.toMatch(/eletr[ôo]nica|14\.063/i)
  })
  it('na tela, no portal e por link: eletrônica, como antes', () => {
    for (const canal of ['CLINICA', 'PORTAL', 'LINK']) {
      const f = frasesDaAssinatura(canal)
      expect(f.verificar('01/12/2026, 10:00')).toMatch(/^Assinado eletronicamente em 01\/12\/2026, 10:00, /)
      expect(f.rodape).toBe('Assinado eletronicamente')
      expect(f.nota).toMatch(/14\.063/)
    }
  })
  it('sem canal: eletrônica, sem o canal na frase', () => {
    expect(frasesDaAssinatura(null).verificar('01/12/2026, 10:00')).toBe('Assinado eletronicamente em 01/12/2026, 10:00.')
  })
})

describe('as telas usam as frases', () => {
  it('o /verificar e o PDF montam o texto por frasesDaAssinatura', () => {
    expect(fonte('app/verificar/[codigo]/page.tsx')).toMatch(/frasesDaAssinatura\(/)
    const pdf = fonte('lib/documentos/pdf.ts')
    expect(pdf).toMatch(/frasesDaAssinatura\(/)
    expect(pdf).not.toMatch(/`Assinado eletronicamente · Código/)
  })
})

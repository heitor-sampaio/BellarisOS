import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 03/12, depois de gerar o pacote pela ficha no app e fechar a janela:
 * "Era bom avisar que vai estar disponivel no mesmo lugar quando pronto." O
 * rótulo do pacote em preparo diz o prazo (crm-inbox:LG-05) e que o download
 * aparece ali mesmo; o app da cliente já dizia ("os arquivos aparecem aqui").
 * Sem travessão no texto à vista.
 */

const raiz = join(__dirname, '..')

describe('a exportação da LGPD em preparo diz onde fica pronta', () => {
  it('a janela da ficha: o prazo e o "aqui"', async () => {
    const { tituloDoPacote } = await import('@/lib/lgpd/janela-da-exportacao')
    for (const status of ['pending', 'processing'] as const) {
      const t = tituloDoPacote({ pacote: { status } as never, links: null, erro: null })
      expect(t).toMatch(/^Em preparo/)
      expect(t).toContain('costuma ficar pronto em poucos minutos')
      expect(t).toMatch(/aparece aqui/)
      expect(t).not.toMatch(/[—–]/)
    }
  })

  it('o app da cliente continua dizendo que os arquivos aparecem ali', () => {
    const c = readFileSync(join(raiz, 'components/client-portal/data-request-card.tsx'), 'utf8')
    expect(c).toMatch(/os arquivos aparecem aqui/)
  })
})

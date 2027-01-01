import { describe, expect, it } from 'vitest'
import { UazapiProvider } from '@/lib/whatsapp/uazapi'

/** O nome do documento recebido (o Heitor, 01/01/2027: "faz o que ficou de fora tambem"). */
const p = new UazapiProvider({ baseUrl: 'http://127.0.0.1:1', token: 't' } as never)
const entrega = (content: unknown) => ({
  chat: { phone: '5519988887777' },
  message: { messageid: 'D1', chatid: '5519988887777@s.whatsapp.net', fromMe: false, mediaType: 'document', content, messageTimestamp: 1_767_300_000 },
})

describe('o nome do documento', () => {
  it('sai do conteúdo original, objeto ou serializado', () => {
    expect(p.parseInbound(entrega({ fileName: 'Contrato março.pdf' }))?.media?.fileName).toBe('Contrato março.pdf')
    expect(p.parseInbound(entrega({ fileName: '../../a/b.pdf' }))?.media?.fileName).toBe('b.pdf')
  })
  it('sem nome, não inventa', () => {
    for (const c of [undefined, 'texto', {}, { fileName: '' }, { fileName: 7 }]) {
      expect(p.parseInbound(entrega(c))?.media?.fileName).toBeUndefined()
    }
  })
  it('o serializado também, sem virar legenda', () => {
    const m = p.parseInbound(entrega(JSON.stringify({ fileName: 'a.pdf', mimetype: 'application/pdf' })))
    expect(m?.media?.fileName).toBe('a.pdf')
    expect(m?.content).toBe('[document]')
  })
})

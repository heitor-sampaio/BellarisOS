import { describe, it, expect } from 'vitest'
import { UazapiProvider } from '@estetica-os/nucleo/lib/whatsapp/uazapi'

/**
 * A mensagem que SAIU do número, ao vivo (Conversas do Sistema, 01/01/2027): a
 * resposta dada pelo celular e o eco do que se manda pela API. O inbox da
 * clínica continua descartando as duas (`parseInbound`).
 */
const p = new UazapiProvider({ provider: 'uazapi', token: 't', baseUrl: 'http://127.0.0.1:1' } as never)
const entrega = (m: object, chat: object = {}) => ({
  token: 't', owner: '5548911110000',
  chat: { phone: '+55 48 99999-1234', name: 'Ana', ...chat },
  message: { fromMe: true, chatid: '554899991234@s.whatsapp.net', messageid: 'ABC', sender_pn: '5548911110000@s.whatsapp.net', text: 'Oi, Ana', messageTimestamp: 1798800000, ...m },
})

describe('parseEnviada', () => {
  it('lê a mensagem com a identidade do CONTATO, nunca a do próprio número', () => {
    const msg = p.parseEnviada(entrega({}))!
    expect(msg).toMatchObject({ content: 'Oi, Ana', externalId: 'ABC', displayName: 'Ana', phone: '554899991234' })
    expect(msg.aliases).not.toContain('5548911110000')
  })
  it('o contato que só tem @lid fica com o telefone da conversa', () => {
    const msg = p.parseEnviada(entrega({ chatid: '123456789012345@lid' }))!
    expect(msg.phone).toBe('5548999991234')
    expect(msg.aliases).toContain('123456789012345@lid')
  })
  it('a mídia vai com o tipo', () => {
    expect(p.parseEnviada(entrega({ text: '', mediaType: 'image', owner: '5548911110000' }))!.media?.kind).toBe('image')
  })
  it('a recebida, o grupo, o status e o recibo sem conteúdo não entram', () => {
    expect(p.parseEnviada(entrega({ fromMe: false }))).toBeNull()
    expect(p.parseEnviada(entrega({ isGroup: true }))).toBeNull()
    expect(p.parseEnviada(entrega({ chatid: 'status@broadcast' }, { phone: '' }))).toBeNull()
    expect(p.parseEnviada(entrega({ text: undefined, status: 'READ' }))).toBeNull()
  })
  it('o inbox da clínica continua sem ela', () => {
    expect(p.parseInbound(entrega({}))).toBeNull()
  })
})

import { describe, it, expect } from 'vitest'
import { envioIncerto } from '@/lib/inbox/falhas'

/**
 * O provedor pode ter mandado antes de a resposta se perder (revisão da campanha
 * por WhatsApp, 23/12): dar por falhada manda de novo a quem já recebeu.
 */
describe('o envio que não dá para confirmar', () => {
  it.each([
    'uazapi /send/text 502: <html><h1>502 Bad Gateway</h1></html>', 'uazapi /send/media 504: ', 'uazapi /send/text 500: ',
    'uazapi /send/text 503: <html>Service Unavailable</html>', 'WhatsApp API 502: {}', 'WhatsApp API 500: {}',
  ])('sem motivo legível, é incerto: %s', t => { expect(envioIncerto(new Error(t))).toBe(true) })

  it('a resposta que não se lê é incerta', () => { expect(envioIncerto(new SyntaxError('Unexpected token <'))).toBe(true) })

  it.each([
    'uazapi /send/text 500: the number is not on WhatsApp', 'uazapi /send/text 503: WhatsApp disconnected', 'uazapi /send/text 401: Invalid token',
    'WhatsApp API 400: {"code":131042}', 'WhatsApp API 500: {"code":131000,"message":"Something went wrong"}', 'WhatsApp media 502: {}',
  ])('com o motivo dito, ou antes do envio, é falha: %s', t => { expect(envioIncerto(new Error(t))).toBe(false) })
})

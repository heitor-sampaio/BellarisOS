import { describe, it, expect } from 'vitest'
import { contatoDoTelefone, mensagemParaGravar } from '@/lib/conversas/contato'
import { emDias, erroDoEnvio, resumoDaUltima, situacaoNaTela, horaDaLista } from '@/lib/conversas/texto'

/** As partes puras das Conversas do Sistema (o Heitor, 01/01/2027). */
describe('o contato', () => {
  it('o telefone do cadastro vira o do WhatsApp, com o 55', () => {
    expect(contatoDoTelefone('(48) 99999-1234', 'Ana')).toEqual({ telefone: '5548999991234', nome: 'Ana', aliases: ['5548999991234'] })
  })
  it('o de outro país fica com o dele, e o ilegível é nulo', () => {
    expect(contatoDoTelefone('+1 415 555 2671', null)?.telefone).toBe('14155552671')
    expect(contatoDoTelefone('123', null)).toBeNull()
    expect(contatoDoTelefone(null, null)).toBeNull()
  })
})

describe('a mensagem que se grava', () => {
  const msg = { externalUserId: '1', phone: '1', aliases: ['1'], content: 'oi', externalId: 'X', timestamp: '2027-01-01T10:00:00.000Z', type: 'text' as const }
  it('o texto vai como veio', () => {
    expect(mensagemParaGravar(msg, { saiu: false })).toEqual({ externo_id: 'X', saiu: false, texto: 'oi', tipo: 'texto', responde_a: null, importada: false, em: msg.timestamp })
  })
  it('a mídia sem legenda fica sem o rótulo técnico, e a figurinha é figurinha', () => {
    const foto = { ...msg, content: '[image]', type: 'image' as const, media: { kind: 'image' as const } }
    expect(mensagemParaGravar(foto, { saiu: true })).toMatchObject({ texto: '', tipo: 'image', saiu: true })
    expect(mensagemParaGravar({ ...foto, content: '[sticker]' }, { saiu: false })).toMatchObject({ texto: '', tipo: 'figurinha' })
    expect(mensagemParaGravar({ ...foto, content: 'olha isso' }, { saiu: false })).toMatchObject({ texto: 'olha isso', tipo: 'image' })
  })
})

describe('os textos da tela', () => {
  const agora = new Date('2027-01-02T12:00:00Z')
  it('a lista mostra a hora de hoje, "Ontem" e o dia', () => {
    expect(horaDaLista('2027-01-02T11:05:00Z', agora)).toBe('08:05')
    expect(horaDaLista('2027-01-01T11:05:00Z', agora)).toBe('Ontem')
    expect(horaDaLista('2026-12-25T11:05:00Z', agora)).toBe('25/12/26')
  })
  it('o dia é o de Brasília, e as mensagens vêm agrupadas', () => {
    const d = emDias([{ em: '2027-01-01T02:00:00Z' }, { em: '2027-01-01T03:30:00Z' }, { em: '2027-01-02T10:00:00Z' }], agora)
    expect(d.map(x => [x.titulo, x.mensagens.length])).toEqual([['31 de dezembro de 2026', 1], ['Ontem', 1], ['Hoje', 1]])
  })
  it('o resumo diz o tipo quando não há texto, e "Você" na que saiu', () => {
    expect(resumoDaUltima({ texto: 'oi', tipo: 'texto', saiu: false })).toBe('oi')
    expect(resumoDaUltima({ texto: '', tipo: 'audio', saiu: true })).toBe('Você: Áudio')
    expect(resumoDaUltima({ texto: null, tipo: null, saiu: null })).toBe('')
  })
  it('o envio que não respondeu em dois minutos aparece como falha', () => {
    expect(situacaoNaTela('enviando', '2027-01-02T11:59:00Z', agora)).toBe('enviando')
    expect(situacaoNaTela('enviando', '2027-01-02T11:57:00Z', agora)).toBe('falhou')
    expect(situacaoNaTela('lida', '2027-01-02T11:00:00Z', agora)).toBe('lida')
  })
  it('o erro do envio vai em português, sem o nome do provedor', () => {
    expect(erroDoEnvio(new Error('uazapi /send/text 500: the number 55 is not on WhatsApp'))).toBe('Este número não tem WhatsApp.')
    expect(erroDoEnvio(new Error('uazapi /send/text 503: WhatsApp disconnected'))).toBe('O WhatsApp está desconectado.')
    expect(erroDoEnvio(new TypeError('fetch failed'))).toBe('O WhatsApp não respondeu.')
    expect(erroDoEnvio(new Error('uazapi /send/text 400: qualquer coisa'))).toBe('O WhatsApp recusou a mensagem.')
  })
})

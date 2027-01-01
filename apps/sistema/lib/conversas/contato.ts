import { telefoneInternacional, telefoneNacional } from '@estetica-os/utils'
import type { InboundMsg } from '@estetica-os/nucleo/lib/channels/types'

/** O contato como `chat_gravar` e `chat_abrir` o recebem. */
export interface ContatoDoChat { telefone: string | null; nome: string | null; aliases: string[] }

export const contatoDaMensagem = (m: InboundMsg): ContatoDoChat =>
  ({ telefone: m.phone ?? null, nome: m.displayName ?? null, aliases: m.aliases ?? [m.externalUserId] })

/** O contato a partir do telefone de um cadastro: o brasileiro ganha o 55, como o WhatsApp o escreve. */
export function contatoDoTelefone(telefone: string | null | undefined, nome: string | null): ContatoDoChat | null {
  const deFora = telefoneInternacional(telefone)
  const nacional = deFora ? null : telefoneNacional(telefone)
  const digitos = deFora ? deFora.replace(/\D/g, '') : nacional && `55${nacional}`
  return digitos ? { telefone: digitos, nome, aliases: [digitos] } : null
}

export type TipoDaMensagem = 'texto' | 'image' | 'audio' | 'video' | 'document' | 'figurinha'

/** A mensagem do WhatsApp no formato de `chat_gravar`. O rótulo técnico da mídia sem legenda não é texto. */
export function mensagemParaGravar(m: InboundMsg, { saiu, importada = false }: { saiu: boolean; importada?: boolean }) {
  const figurinha = m.content === '[sticker]' && !!m.media
  const tipo: TipoDaMensagem = figurinha ? 'figurinha' : m.media?.kind ?? 'texto'
  return {
    externo_id: m.externalId, saiu, texto: m.media && /^\[\w+\]$/.test(m.content) ? '' : m.content, tipo,
    ...(m.media?.fileName && { arquivo: m.media.fileName }), responde_a: m.replyToExternalId ?? null, importada, em: m.timestamp,
  }
}

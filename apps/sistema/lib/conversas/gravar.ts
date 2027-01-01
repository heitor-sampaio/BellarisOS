import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, tentar } from '@estetica-os/nucleo/lib/db'
import type { InboundMsg } from '@estetica-os/nucleo/lib/channels/types'
import type { UazapiProvider } from '@estetica-os/nucleo/lib/whatsapp/uazapi'
import { contatoDaMensagem, mensagemParaGravar, type ContatoDoChat } from './contato'

export const BUCKET_DO_CHAT = 'platform-chat'

/** Uma falha passageira do banco não pode perder a mensagem: o WhatsApp não a entrega de novo. Só para o que pode repetir. */
export async function insistir<T>(fazer: () => Promise<T>): Promise<T> {
  for (const espera of [200, 1_000]) {
    try { return await fazer() } catch (e) {
      console.error('[conversas] de novo:', e instanceof Error ? e.message : e)
      await new Promise(ok => setTimeout(ok, espera))
    }
  }
  return fazer()
}

/** Grava as mensagens de um contato (`chat_gravar`) e diz quantas eram novas. */
export async function gravarMensagens(contato: ContatoDoChat, mensagens: ReturnType<typeof mensagemParaGravar>[]) {
  const r = await gravar(createAdminClient().rpc('chat_gravar', { p_contato: contato, p_mensagens: mensagens }), 'gravar a mensagem') as unknown as
    { conversa: string | null; novas: number }[]
  return r[0] ?? { conversa: null, novas: 0 }
}

/** A mensagem que chegou, ou a que saiu pelo celular. A mídia desce depois, para não segurar a entrega. */
export async function gravarAoVivo(msg: InboundMsg, saiu: boolean): Promise<{ conversa: string | null; novas: number }> {
  return gravarMensagens(contatoDaMensagem(msg), [mensagemParaGravar(msg, { saiu })])
}

/** A entrega veio sem nome: pergunta ao WhatsApp, e só preenche a conversa que segue sem um. */
export async function completarNome(msg: InboundMsg, conversa: string, provider: UazapiProvider): Promise<void> {
  const admin = createAdminClient()
  const c = await ler(admin.from('platform_chat_conversas').select('nome').eq('id', conversa).maybeSingle<{ nome: string | null }>(), 'ler o nome')
  const nome = c && !c.nome && await provider.fetchDisplayName(msg.externalUserId)
  if (nome) await gravar(admin.from('platform_chat_conversas').update({ nome }).eq('id', conversa).is('nome', null), 'gravar o nome')
}

/** Baixa a mídia e a guarda no nosso bucket: o link do WhatsApp expira. O que não desce fica só com o tipo. */
export async function guardarMidia(msg: InboundMsg, conversa: string, provider: UazapiProvider): Promise<void> {
  const baixada = msg.media && await provider.fetchMedia(msg.media)
  if (!baixada?.bytes.byteLength) return
  const path = `${conversa}/${crypto.randomUUID()}`
  const admin = createAdminClient()
  const mime = baixada.mimeType.split(';')[0]!
  const { error } = await admin.storage.from(BUCKET_DO_CHAT).upload(path, baixada.bytes, { contentType: mime })
  if (error) throw new Error(`Não consegui guardar a mídia: ${error.message}`)
  // A que foi mandada daqui já tem o arquivo.
  await tentar(admin.from('platform_chat_mensagens').update({ midia_path: path, midia_mime: mime })
    .eq('externo_id', msg.externalId).is('midia_path', null), 'ligar a mídia à mensagem')
}

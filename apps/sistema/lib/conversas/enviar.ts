import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler } from '@estetica-os/nucleo/lib/db'
import { UazapiProvider } from '@estetica-os/nucleo/lib/whatsapp/uazapi'
import type { MediaKind } from '@estetica-os/nucleo/lib/channels/types'
import { BUCKET_DO_CHAT, insistir } from './gravar'
import { lerNumero } from './numero'
import { ENVIO_PERDIDO_MS, erroDoEnvio } from './texto'

interface MensagemQueSai {
  id: string; texto: string; tipo: string; midia_path: string | null; midia_nome: string | null; midia_mime: string | null
  platform_chat_conversas: { telefone: string | null; aliases: string[] }
}

/** Leva ao WhatsApp a mensagem já gravada como `enviando`. A falha fica nela, com o motivo. */
export async function levarAoWhatsApp(id: string): Promise<void> {
  const admin = createAdminClient()
  let externo: string
  try {
    const numero = await lerNumero()
    if (!numero?.conectado) throw new Error('disconnected')
    const m = await ler(admin.from('platform_chat_mensagens')
      .select('id, texto, tipo, midia_path, midia_nome, midia_mime, platform_chat_conversas(telefone, aliases)').eq('id', id)
      .maybeSingle<MensagemQueSai>(), 'ler a mensagem')
    if (!m) return
    const para = m.platform_chat_conversas.telefone ?? m.platform_chat_conversas.aliases[0]!
    const provider = new UazapiProvider(numero.config)
    if (m.midia_path) {
      const { data, error } = await admin.storage.from(BUCKET_DO_CHAT).createSignedUrl(m.midia_path, 3600)
      if (error) throw new Error(`gerar o link do arquivo: ${error.message}`)
      externo = (await provider.sendMedia(para, {
        kind: m.tipo as MediaKind, bytes: new ArrayBuffer(0), url: data.signedUrl,
        mimeType: m.midia_mime ?? 'application/octet-stream', filename: m.midia_nome ?? 'arquivo', caption: m.texto || undefined,
      })).externalId
    } else externo = (await provider.send(para, m.texto)).externalId
  } catch (e) {
    console.error('[conversas] envio:', e instanceof Error ? e.message : e)
    await gravar(admin.from('platform_chat_mensagens').update({ situacao: 'falhou', erro: erroDoEnvio(e) })
      .eq('id', id).eq('situacao', 'enviando'), 'marcar a falha do envio')
    return
  }
  // Daqui em diante ela já foi: o erro de gravar não a transforma em falha, e o eco ainda a completa.
  await insistir(() => gravar(admin.rpc('chat_enviada', { p_id: id, p_externo: externo }), 'marcar a mensagem como enviada'))
    .catch(e => console.error('[conversas] enviada sem confirmação:', e))
}

/** Pega para reenviar a que falhou, ou a que se perdeu no meio. Dois cliques: só um leva. */
export async function pegarParaReenviar(id: string): Promise<boolean> {
  const perdida = new Date(Date.now() - ENVIO_PERDIDO_MS).toISOString()
  const pega = await gravar(createAdminClient().from('platform_chat_mensagens')
    .update({ situacao: 'enviando', erro: null, em: new Date().toISOString() }).eq('id', id).eq('saiu', true)
    .or(`situacao.eq.falhou,and(situacao.eq.enviando,em.lt.${perdida})`).select('id'), 'tentar de novo') as { id: string }[] | null
  return !!pega?.length
}

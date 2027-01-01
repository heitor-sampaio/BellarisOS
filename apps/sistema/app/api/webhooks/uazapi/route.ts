import { after, NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar } from '@estetica-os/nucleo/lib/db'
import { UazapiProvider, telefoneDoJid } from '@estetica-os/nucleo/lib/whatsapp/uazapi'
import { atualizarNumero, numeroPeloToken } from '@/lib/conversas/numero'
import { gravarAoVivo, guardarMidia } from '@/lib/conversas/gravar'

/**
 * As entregas do número das Conversas do Sistema. Quem autentica é o token da
 * instância, que vem no corpo; o que não é deste número responde 200 sem gravar
 * (4xx repetido faz o servidor do WhatsApp desligar a entrega).
 */
const SITUACAO = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' } as const

type Estado = string | { connected?: boolean; jid?: string } | null | undefined
interface Entrega { token?: unknown; data?: Entrega; message?: unknown; status?: Estado; instance?: { token?: unknown; status?: Estado; owner?: string } }

export async function POST(req: NextRequest) {
  const ok = NextResponse.json({ ok: true })
  let corpo: Entrega | null
  try { corpo = await req.json() } catch { return ok }
  const raiz = corpo?.data ?? corpo
  const token = corpo?.token ?? raiz?.token ?? corpo?.instance?.token
  if (!corpo || !raiz || typeof token !== 'string' || !token) return ok
  try {
    const numero = await numeroPeloToken(token)
    if (!numero) return ok
    const provider = new UazapiProvider(numero.config)
    const admin = createAdminClient()

    // A edição vem com cara de mensagem nova: antes de tudo, senão vira outra bolha.
    const edicao = provider.parseEdit(corpo)
    if (edicao) {
      await gravar(admin.from('platform_chat_mensagens').update({ texto: edicao.texto }).eq('externo_id', edicao.externalId), 'aplicar a edição')
      return ok
    }
    // A que saiu pelo celular já vem com a situação no corpo: grava a mensagem e, depois, o recibo.
    const enviada = provider.parseEnviada(corpo)
    const recibo = provider.parseStatus(corpo)
    const msg = enviada ?? (recibo ? null : provider.parseInbound(corpo))
    if (msg?.externalId) {
      const { conversa, novas } = await gravarAoVivo(msg, !!enviada)
      if (conversa && novas && msg.media) {
        after(() => guardarMidia(msg, conversa, provider).catch(e => console.error('[conversas] mídia:', e)))
      }
    }
    if (recibo) await gravar(admin.rpc('chat_situacao', { p_externo: recibo.externalId, p_situacao: SITUACAO[recibo.status] }), 'aplicar o recibo')
    if (!msg && !recibo && !raiz.message) await aplicarConexao(raiz.status ?? corpo.status ?? raiz.instance?.status ?? corpo.instance?.status, raiz.instance?.owner)
  } catch (e) {
    console.error('[webhook/uazapi]', e)
  }
  return ok
}

/** Só muda com um "conectou" ou "desconectou" dito com todas as letras. */
async function aplicarConexao(estado: Estado, dono: string | undefined): Promise<void> {
  const texto = typeof estado === 'string' ? estado.toLowerCase() : null
  const conectou = texto ? texto === 'connected' : typeof estado === 'object' && estado?.connected === true
  const caiu = texto ? ['disconnected', 'close', 'closed'].includes(texto) : typeof estado === 'object' && estado?.connected === false
  if (!conectou && !caiu) return
  const telefone = telefoneDoJid((typeof estado === 'object' ? estado?.jid : null) ?? dono)
  await atualizarNumero({ conectado: conectou, ...(conectou && telefone && { telefone }) })
}

import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar } from '@estetica-os/nucleo/lib/db'
import { UazapiProvider, emMilissegundos } from '@estetica-os/nucleo/lib/whatsapp/uazapi'
import type { InboundMsg } from '@estetica-os/nucleo/lib/channels/types'
import { contatoDaMensagem, mensagemParaGravar } from './contato'
import { gravarMensagens } from './gravar'
import { HISTORICO_PARADO_MS, atualizarNumero, lerNumero, type NumeroDoChat } from './numero'

/**
 * As conversas que o aparelho já tinha (até 180 dias), sem as mídias. Os
 * limites são os da importação da clínica; repetir não duplica.
 */
const DIAS = 180
const MAX_CONVERSAS = 500
const MAX_POR_CONVERSA = 300
const ESPERA_MAX_MS = 10 * 60_000

/** Reserva a importação. Falso quando já há uma andando. */
export async function reservarHistorico(): Promise<boolean> {
  const parada = new Date(Date.now() - HISTORICO_PARADO_MS).toISOString()
  const r = await gravar(createAdminClient().from('platform_chat_numero')
    .update({ historico_situacao: 'trazendo', historico_conversas: 0, historico_sinal_em: new Date().toISOString() })
    .eq('id', 1).eq('conectado', true)
    .or(`historico_situacao.is.null,historico_situacao.neq.trazendo,historico_sinal_em.lt.${parada}`).select('id'), 'começar o histórico') as { id: number }[] | null
  return !!r?.length
}

/** Conectou agora: o histórico vem sozinho na primeira vez. Depois, só pelo botão. */
export async function aoConectar(antes: NumeroDoChat): Promise<void> {
  if (antes.conectado || antes.historico?.situacao === 'concluido') return
  if (await reservarHistorico()) after(trazerHistorico)
}

export async function trazerHistorico(): Promise<void> {
  let conversas = 0
  const sinal = (situacao = 'trazendo') =>
    atualizarNumero({ historico_situacao: situacao, historico_conversas: conversas, historico_sinal_em: new Date().toISOString() })
  try {
    const numero = await lerNumero()
    if (!numero) return
    const provider = new UazapiProvider(numero.config)
    for (const inicio = Date.now(); Date.now() - inicio < ESPERA_MAX_MS;) {
      if (await provider.historicoInicialPronto()) break
      await sinal()
      await new Promise(ok => setTimeout(ok, 5_000))
    }
    const corte = Date.now() - DIAS * 86_400_000
    paginas: for (let offset = 0; ;) {
      const { chats, temMais } = await provider.buscarConversas(offset, 50)
      for (const chat of chats) {
        const ultima = emMilissegundos(chat.wa_lastMsgTimestamp)
        // Vêm da mais recente para a mais antiga: a primeira velha encerra.
        if (ultima && ultima < corte) break paginas
        const lidas: { msg: InboundMsg; daRede: boolean }[] = []
        for (let de = 0; chat.wa_chatid && lidas.length < MAX_POR_CONVERSA;) {
          const pagina = await provider.buscarMensagens(chat.wa_chatid, de, 100)
          const noPrazo = pagina.mensagens.filter(m => (emMilissegundos(m.messageTimestamp ?? null) ?? corte) >= corte)
          for (const m of noPrazo) {
            const lida = provider.lerDoHistorico(m, chat)
            if (lida) lidas.push(lida)
          }
          if (!pagina.temMais || noPrazo.length < pagina.mensagens.length || !pagina.mensagens.length) break
          de += pagina.mensagens.length
        }
        if (!lidas.length) continue
        await gravarMensagens(contatoDaMensagem(lidas[0]!.msg), lidas.slice(0, MAX_POR_CONVERSA)
          .map(l => ({ ...mensagemParaGravar(l.msg, { saiu: l.daRede, importada: true }), situacao: 'entregue' })))
        conversas++
        await sinal()
        if (conversas >= MAX_CONVERSAS) break paginas
      }
      if (!temMais || !chats.length) break
      offset += chats.length
    }
    await sinal('concluido')
  } catch (e) {
    console.error('[conversas] histórico:', e)
    await sinal('falhou')
  }
}

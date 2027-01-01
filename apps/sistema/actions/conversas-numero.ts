'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { urlDoHost } from '@estetica-os/nucleo/lib/plataforma/destino'
import { cifrarSegredos } from '@estetica-os/nucleo/lib/integracoes/cofre'
import { telefoneDoJid } from '@estetica-os/nucleo/lib/whatsapp/uazapi'
import {
  conectarInstancia, conexaoGerenciadaDisponivel, configurarWebhook, criarInstancia, definirRitmo,
  desconectarInstancia, RecusaDaUazapi, removerInstancia, statusDaInstancia,
} from '@estetica-os/nucleo/lib/whatsapp/uazapi-admin'
import { aoConectar, reservarHistorico, trazerHistorico } from '@/lib/conversas/historico'
import { atualizarNumero, lerNumero } from '@/lib/conversas/numero'

/** O número das Conversas: um só, conectado por QR code. Só o ADMIN mexe. */
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string }

/** Cria a conexão. A linha vem primeiro: dois cliques criam uma só. O que falha no meio é desfeito. */
export async function criarConexao(): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!conexaoGerenciadaDisponivel()) return { ok: false, error: 'O servidor do WhatsApp não está configurado no Sistema.' }
  const admin = createAdminClient()
  const base = process.env.UAZAPI_BASE_URL!.replace(/\/$/, '')
  const { error } = await admin.from('platform_chat_numero').insert({ id: 1 })
  if (error) return error.code === '23505' ? { ok: false, error: 'Já existe um número conectado aqui.' } : { ok: false, error: 'Não consegui começar a conexão.' }
  let token: string | null = null
  try {
    const i = await criarInstancia('bellarisos-sistema')
    token = i.token
    await atualizarNumero({ config: cifrarSegredos({ provider: 'uazapi', managed: true, baseUrl: base, ...i }) })
    await configurarWebhook(base, i.token, `${urlDoHost('sistema')}/api/webhooks/uazapi`)
    await definirRitmo(base, i.token)
    await registrarNaPlataforma(ctx, 'conversas.conectado')
  } catch (e) {
    if (token) await removerInstancia(base, token).catch(x => console.error('[conversas] instância que sobrou:', x))
    await admin.from('platform_chat_numero').delete().eq('id', 1)
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/configuracoes')
  return { ok: true }
}

/** O QR do momento, ou "conectado". A tela pergunta de três em três segundos. */
export async function verConexao(): Promise<Resultado<{ conectado: boolean; qr: string | null }>> {
  await getPlatformContext({ papel: 'ADMIN' })
  try {
    const n = await lerNumero()
    if (!n?.config.token) return { ok: false, error: 'O número foi removido.' }
    const s = await statusDaInstancia(n.config.baseUrl!, n.config.token)
    if (s.connected && s.loggedIn) {
      await atualizarNumero({ conectado: true, telefone: telefoneDoJid(s.jid) ?? n.telefone, nome: s.nome ?? n.nome })
      await aoConectar(n)
      revalidatePath('/configuracoes')
      return { ok: true, conectado: true, qr: null }
    }
    const qr = s.qrcode ?? (await conectarInstancia(n.config.baseUrl!, n.config.token)).qrcode
    return { ok: true, conectado: false, qr }
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
}

export async function desconectarNumero(): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  try {
    const n = await lerNumero()
    if (!n) return { ok: false, error: 'O número foi removido.' }
    await desconectarInstancia(n.config.baseUrl!, n.config.token)
    await atualizarNumero({ conectado: false })
    await registrarNaPlataforma(ctx, 'conversas.desconectado')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/configuracoes')
  return { ok: true }
}

/** Apaga a conexão no servidor do WhatsApp; as conversas ficam. */
export async function removerNumero(): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  try {
    const n = await lerNumero()
    if (!n) return { ok: false, error: 'O número já foi removido.' }
    if (n.config.token) {
      await removerInstancia(n.config.baseUrl!, n.config.token).catch(e => {
        // A conexão que já não existe lá não pode prender o número aqui: ele é um só.
        if (!(e instanceof RecusaDaUazapi && [401, 404].includes(e.status))) throw e
      })
    }
    await gravar(createAdminClient().from('platform_chat_numero').delete().eq('id', 1), 'remover o número')
    await registrarNaPlataforma(ctx, 'conversas.removido')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/configuracoes')
  return { ok: true }
}

export async function trazerConversasAntigas(): Promise<Resultado> {
  await getPlatformContext({ papel: 'ADMIN' })
  try {
    if (!(await reservarHistorico())) return { ok: false, error: 'O histórico já está vindo, ou o WhatsApp está desconectado.' }
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  after(trazerHistorico)
  revalidatePath('/configuracoes')
  return { ok: true }
}

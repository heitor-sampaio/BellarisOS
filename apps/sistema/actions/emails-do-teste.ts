'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { urlDoAppDaRede } from '@estetica-os/nucleo/lib/plataforma/destino'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { BUCKET_DOS_EMAILS, validarModelo } from '@estetica-os/nucleo/lib/emails-do-teste/modelo'

/**
 * A aba E-mails do Sistema (o Heitor, 27/12: "quero uma tela la no admin do
 * sistema onde eu possa editar esses templates de email"). Endpoint público como
 * todo export daqui: só o ADMIN da plataforma grava e envia.
 */
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string }

async function comoAdmin(fazer: (ctx: Awaited<ReturnType<typeof getPlatformContext>>) => Promise<Resultado>): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  try {
    const r = await fazer(ctx)
    if (r.ok) revalidatePath('/emails', 'layout')
    return r
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
}

export async function salvarEmail(numero: number, entrada: unknown): Promise<Resultado> {
  return comoAdmin(async ctx => {
    const r = validarModelo(numero, entrada)
    if (!r.ok) return r
    await gravar(createAdminClient().from('platform_emails_textos').upsert({
      numero, conteudo: r.modelo, updated_at: new Date().toISOString(), updated_by: ctx.staffId,
    }), 'salvar o e-mail')
    await registrarNaPlataforma(ctx, 'emails.editado', { dados: { numero, assunto: r.modelo.assunto } })
    return { ok: true }
  })
}

export async function voltarAoOriginal(numero: number): Promise<Resultado> {
  return comoAdmin(async ctx => {
    await gravar(createAdminClient().from('platform_emails_textos').delete().eq('numero', Number(numero)), 'voltar ao original')
    await registrarNaPlataforma(ctx, 'emails.original', { dados: { numero: Number(numero) } })
    return { ok: true }
  })
}

export async function ligarEmails(ligar: boolean): Promise<Resultado> {
  return comoAdmin(async ctx => {
    await gravar(createAdminClient().from('platform_settings').update({
      emails_do_teste_ligados: ligar === true, updated_at: new Date().toISOString(), updated_by: ctx.staffId,
    }).eq('id', 1).select('id').single(), 'ligar ou desligar os e-mails')
    await registrarNaPlataforma(ctx, ligar === true ? 'emails.ligados' : 'emails.desligados')
    return { ok: true }
  })
}

/** O que está na tela, salvo ou não, para quem pediu. Quem manda é o app da rede, que tem a chave do Resend. */
export async function enviarProvaDoEmail(numero: number, entrada: unknown, temUnidade: boolean): Promise<Resultado> {
  return comoAdmin(async ctx => {
    const v = validarModelo(numero, entrada)
    if (!v.ok) return v
    const r = await fetch(`${urlDoAppDaRede()}/api/interno/email-do-teste`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.INTERNO_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({ numero, modelo: v.modelo, temUnidade: temUnidade === true, para: ctx.email, nome: ctx.nome, authId: ctx.authId }),
      cache: 'no-store', signal: AbortSignal.timeout(30_000),
    })
    const corpo = await r.json().catch(() => null) as { ok?: boolean; error?: string } | null
    if (!corpo?.ok) return { ok: false, error: corpo?.error ?? `O app da rede respondeu ${r.status}.` }
    await registrarNaPlataforma(ctx, 'emails.prova', { dados: { numero } })
    return { ok: true }
  })
}

/** Sobe a imagem (o navegador já a mandou em JPG) e devolve o nome; ela só entra no e-mail com o Salvar. */
export async function subirImagemDoEmail(form: FormData): Promise<Resultado<{ arquivo: string }>> {
  await getPlatformContext({ papel: 'ADMIN' })
  const f = form.get('imagem')
  if (!(f instanceof File) || f.size > 900_000) return { ok: false, error: 'A imagem ficou grande demais.' }
  const bytes = new Uint8Array(await f.arrayBuffer())
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false, error: 'O arquivo não é uma imagem.' }
  const arquivo = `${randomUUID()}.jpg`
  const { error } = await createAdminClient().storage.from(BUCKET_DOS_EMAILS).upload(arquivo, bytes, { contentType: 'image/jpeg', cacheControl: '31536000' })
  return error ? { ok: false, error: `Não consegui guardar a imagem: ${error.message}` } : { ok: true, arquivo }
}

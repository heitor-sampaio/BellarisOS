'use server'

import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, lerTodas, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { classificarArquivo } from '@estetica-os/nucleo/lib/whatsapp/arquivo'
import { contemSemAcento } from '@estetica-os/nucleo/lib/texto'
import { contatoDoTelefone } from '@/lib/conversas/contato'
import { levarAoWhatsApp, pegarParaReenviar } from '@/lib/conversas/enviar'
import { BUCKET_DO_CHAT } from '@/lib/conversas/gravar'
import { ehUuid, lerRede } from '@/lib/conversas/ler'
import { lerNumero } from '@/lib/conversas/numero'

/** As Conversas do Sistema (o Heitor, 01/01/2027). Só o ADMIN grava; o GERENTE lê a tela. */
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const MAX_TEXTO = 4096
const MAX_ARQUIVO = 20 * 1024 * 1024

/** Manda o texto ou o arquivo. A recusa do WhatsApp fica na própria mensagem, com "Tentar de novo". */
export async function enviarMensagem(form: FormData): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  const conversa = form.get('conversa')
  // O FormData troca a quebra de linha por CRLF.
  const texto = String(form.get('texto') ?? '').replace(/\r\n/g, '\n').trim()
  const arquivo = form.get('arquivo')
  if (!ehUuid(conversa)) return { ok: false, error: 'Pedido inválido.' }
  if (texto.length > MAX_TEXTO) return { ok: false, error: `A mensagem pode ter até ${MAX_TEXTO} caracteres.` }
  const temArquivo = arquivo instanceof File
  if (temArquivo && !arquivo.size) return { ok: false, error: 'O arquivo está vazio.' }
  if (temArquivo && arquivo.size > MAX_ARQUIVO) return { ok: false, error: 'O arquivo pode ter até 20 MB.' }
  if (!temArquivo && !texto) return { ok: false, error: 'Escreva a mensagem.' }
  try {
    if (!(await lerNumero())?.conectado) return { ok: false, error: 'O WhatsApp está desconectado.' }
    const admin = createAdminClient()
    let midia: { path: string; nome: string; mime: string } | null = null
    if (temArquivo) {
      midia = { path: `${conversa}/${crypto.randomUUID()}`, nome: arquivo.name.slice(0, 200), mime: arquivo.type.split(';')[0] || 'application/octet-stream' }
      const { error } = await admin.storage.from(BUCKET_DO_CHAT).upload(midia.path, await arquivo.arrayBuffer(), { contentType: midia.mime })
      if (error) return { ok: false, error: 'Não consegui guardar o arquivo. Tente de novo.' }
    }
    const id = await gravar(admin.rpc('chat_escrever', {
      p_conversa: conversa, p_staff: ctx.staffId, p_nome: ctx.nome, p_texto: texto, p_tipo: midia ? classificarArquivo(midia.mime) : 'texto',
      p_path: midia?.path ?? null, p_arquivo: midia?.nome ?? null, p_mime: midia?.mime ?? null,
    }), 'gravar a mensagem') as unknown as string
    await levarAoWhatsApp(id)
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/conversas')
  return { ok: true }
}

export async function tentarDeNovo(id: string): Promise<Resultado> {
  await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(id)) return { ok: false, error: 'Pedido inválido.' }
  try {
    if (await pegarParaReenviar(id)) await levarAoWhatsApp(id)
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/conversas')
  return { ok: true }
}

/** Um ADMIN abriu a conversa: ela sai das não lidas de todos. No WhatsApp nada muda. */
export async function marcarLida(id: string): Promise<Resultado> {
  await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(id)) return { ok: false, error: 'Pedido inválido.' }
  try {
    await gravar(createAdminClient().from('platform_chat_conversas').update({ nao_lidas: 0 }).eq('id', id).gt('nao_lidas', 0), 'marcar como lida')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/conversas')
  return { ok: true }
}

/** As redes para ligar à conversa. As de teste e as de simulação só aparecem quando se busca pela marca. */
export async function buscarRedes(busca: string): Promise<Resultado<{ redes: { id: string; nome: string }[] }>> {
  await getPlatformContext({ papel: 'ADMIN' })
  const termo = typeof busca === 'string' ? busca.trim().slice(0, 80) : ''
  if (termo.length < 2) return { ok: true, redes: [] }
  try {
    const todas = await lerTodas<{ id: string; name: string }>((de, ate) =>
      createAdminClient().from('tenants').select('id, name').order('name').order('id').range(de, ate), 'buscar as redes')
    return {
      ok: true, redes: todas.filter(r => (termo.startsWith('[') || !r.name.startsWith('[')) && contemSemAcento([r.name], termo))
        .slice(0, 20).map(r => ({ id: r.id, nome: r.name })),
    }
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
}

/** Liga a conversa à rede, ou a deixa sem rede. O sistema não troca mais a que foi ligada à mão. */
export async function ligarARede(conversa: string, rede: string | null): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(conversa) || (rede !== null && !ehUuid(rede))) return { ok: false, error: 'Pedido inválido.' }
  try {
    if (rede && !(await lerRede(rede))) return { ok: false, error: 'Rede não encontrada.' }
    const r = await gravar(createAdminClient().from('platform_chat_conversas').update({ tenant_id: rede, ligada_a_mao: true })
      .eq('id', conversa).select('id'), 'ligar a conversa à rede') as { id: string }[] | null
    if (!r?.length) return { ok: false, error: 'Conversa não encontrada.' }
    await registrarNaPlataforma(ctx, 'conversas.rede', { tenantId: rede, dados: { conversa } })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/conversas')
  return { ok: true }
}

/** "Conversar": a conversa da rede, ou uma vazia com o telefone do responsável (senão, o da rede). */
export async function conversarComARede(rede: string): Promise<Resultado<{ conversa: string }>> {
  await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(rede)) return { ok: false, error: 'Pedido inválido.' }
  try {
    const r = await lerRede(rede)
    const contato = r && (contatoDoTelefone(r.responsavel_telefone, r.responsavel_nome) ?? contatoDoTelefone(r.telefone, r.nome))
    if (!contato) return { ok: false, error: 'A rede não tem um telefone válido.' }
    const conversa = await gravar(createAdminClient().rpc('chat_abrir', { p_tenant: rede, p_contato: contato }), 'abrir a conversa') as unknown as string
    return { ok: true, conversa }
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
}

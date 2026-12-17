'use server'

import { fotoDoAtendimentoAbre, RECUSA_DA_FOTO_FORA_DO_ATENDIMENTO } from '@/lib/atendimento/registro-travado'
import { recusaDaFichaArquivada } from '@/lib/clientes/ficha-arquivada'
import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, alcancaUnidade, alcancaOAgendamento, can, temRecurso } from '@/lib/auth'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { notifyClient } from '@/lib/notifications/notify'
import type { TenantContext } from '@estetica-os/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ehAnexoClinico } from '@/lib/clientes/anexos'
import { linkDoDocumentoNoApp } from '@/lib/clientes/textos-do-app'
import { createAdminClient } from '@/lib/supabase/admin'
import { CLIENT_DOCS_BUCKET, ensurePrivateBucket } from '@/lib/storage'
import { gravar, ler, tentar } from '@/lib/db'
import { logHistory } from '@/lib/appointments/avisos'

const BUCKET        = CLIENT_DOCS_BUCKET
const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB

const SEM_ACESSO_COMUM   = 'Seu cargo não libera anexar documentos do cadastro.'
const SEM_ACESSO_CLINICO = 'Anexo clínico (exame, laudo, foto clínica, receita…) é prontuário: é preciso o Prontuário em Gerenciar.'

/**
 * Quem mexe num anexo: o que é CLÍNICO é prontuário — o Prontuário em
 * Gerenciar; o resto é o cadastro (`clients: MANAGE`). Até 2026-10-20 tudo
 * pedia o cadastro, e quem só via Clientes não tinha onde anexar a foto
 * clínica — a simulação de um dia de clínica achou.
 */
async function recusaDoAnexo(ctx: TenantContext, categoria: string | null): Promise<string | null> {
  if (!ehAnexoClinico(categoria)) return can(ctx, 'clients', 'MANAGE') ? null : SEM_ACESSO_COMUM
  return can(ctx, 'medical_records', 'MANAGE') ? null : SEM_ACESSO_CLINICO
}

/**
 * O anexo de UNIDADE ao alcance de quem age (§11): o do atendimento chega pelo
 * alcance do agendamento (a abrangência — o "Atende" só vale nas unidades da
 * pessoa, o Heitor, 2026-11-23), como no anexar (ATD-P06); o da ficha, pela unidade.
 */
async function alcanceDoAnexo(ctx: TenantContext, admin: SupabaseClient, doc: { branch_id: string; appointment_id: string | null }): Promise<boolean> {
  if (alcancaUnidade(ctx, doc.branch_id)) return true
  if (!doc.appointment_id) return false
  const ag = await ler(admin.from('appointments').select('branch_id, professional_id')
    .eq('id', doc.appointment_id).maybeSingle(), 'conferir o atendimento do anexo') as { branch_id: string; professional_id: string | null } | null
  return !!ag && ag.branch_id === doc.branch_id && alcancaOAgendamento(ctx, ag.branch_id, ag.professional_id)
}

export async function uploadClientDocument(
  _prev: { error?: string } | null,
  formData: FormData,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()

  const file      = formData.get('file') as File | null
  const name      = (formData.get('name') as string | null)?.trim()
  const category  = (formData.get('category') as string | null) ?? 'outro'
  const clientId  = formData.get('client_id') as string | null
  const branchId  = formData.get('branch_id') as string | null
  const slug      = formData.get('slug') as string | null
  // A foto clínica pela tela do atendimento (A30, 2026-10-27): o anexo fica
  // ligado a ele. Vazio = anexado pela ficha.
  const appointmentId = ((formData.get('appointment_id') as string | null) ?? '').trim() || null
  // O momento da foto do atendimento (PR1a): antes, durante ou depois — só
  // da foto clínica; o resto não tem momento.
  const momentoPedido = ((formData.get('momento') as string | null) ?? '').trim().toUpperCase()
  const momento = category === 'foto_clinica' && ['ANTES', 'DURANTE', 'DEPOIS'].includes(momentoPedido) ? momentoPedido : null
  // A10 da 18ª (princípio 7): o "Enviar à cliente" já no envio da foto — o
  // mesmo envio do botão da miniatura (enviarDocumentoACliente), logo depois.
  const enviarACliente = formData.get('enviar_a_cliente') === 'on'

  if (!file || file.size === 0) return { error: 'Selecione um arquivo.' }
  if (!name)                    return { error: 'Informe o nome do documento.' }
  if (!clientId || !branchId)   return { error: 'Dados inválidos.' }
  if (file.size > MAX_FILE_SIZE) return { error: 'Arquivo deve ter no máximo 20 MB.' }

  // O que o envio recusaria, recusado ANTES de subir o arquivo: sem isso a
  // foto ficava anexada e a tela diria só o erro do envio.
  if (enviarACliente) {
    const travado = bloqueioDoSuporte(ctx, 'enviar documento ao cliente')
    if (travado) return { error: travado }
    if (!temRecurso(ctx, 'portal')) return { error: 'O plano desta rede não tem o portal da cliente: desmarque "Enviar à cliente" para anexar.' }
  }

  const admin = createAdminClient()

  // A unidade era conferida; o cliente, não — com a própria unidade e o id de um
  // cliente de outra rede, o documento ia para a ficha dele. Achado em
  // 2026-09-27. Antes do upload, para nada subir para quem não é desta rede.
  const cliente = await ler(admin
    .from('clients').select('id').eq('id', clientId).eq('tenant_id', ctx.tenantId!).maybeSingle(),
    'conferir o cliente do documento')
  if (!cliente) return { error: 'Cliente não encontrado.' }
  // D4 da 67ª (LG-15): pela ficha, a arquivada abre só para leitura. Pela tela do
  // atendimento (com `appointment_id`), o agendamento já marcado segue (CL-26).
  if (!appointmentId) { const arquivada = await recusaDaFichaArquivada(admin, ctx.tenantId!, clientId); if (arquivada) return { error: arquivada } }

  // Exame, laudo, foto clínica, receita e termo são prontuário (2026-10-03).
  const recusa = await recusaDoAnexo(ctx, category)
  if (recusa) return { error: recusa }

  // O atendimento vem do formulário: é desta cliente, desta rede e de uma
  // unidade ao alcance — senão a foto iria para o atendimento de outra pessoa.
  let unidadeDoAtendimento: string | null = null
  if (appointmentId) {
    const ag = await ler(admin.from('appointments').select('id, client_id, branch_id, professional_id, status, branches!inner(tenant_id)')
      .eq('id', appointmentId).maybeSingle(), 'conferir o atendimento do anexo')
    const redeDoAtendimento = (ag?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!ag || redeDoAtendimento !== ctx.tenantId || !alcancaOAgendamento(ctx, ag.branch_id as string, ag.professional_id as string | null)) return { error: 'Atendimento não encontrado.' }
    if (ag.client_id !== clientId) return { error: 'Este atendimento não é desta cliente.' }
    // Antes de iniciar, no cancelado e na falta, não (o Heitor, 17/12, fora da lista).
    if (!fotoDoAtendimentoAbre(ag.status as string)) return { error: RECUSA_DA_FOTO_FORA_DO_ATENDIMENTO }
    unidadeDoAtendimento = ag.branch_id as string
  }

  // A unidade do anexo (D5 da 13ª): a do ATENDIMENTO, quando é pela tela dele
  // — quem tem mais de uma unidade anexa na do atendimento, não na do endereço
  // (era o `.single()` pela sessão que derrubava a
  // tela com 500). Pela ficha, a do contexto vence a do formulário. Lida pelo
  // servidor, depois de conferidos a rede e o alcance; a recusa é mensagem.
  const unidadeDoAnexo = unidadeDoAtendimento ?? ctx.branchId ?? branchId
  const branch = await ler(admin
    .from('branches')
    .select('id')
    .eq('id', unidadeDoAnexo)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle(), 'conferir a unidade do anexo')
  if (!branch) return { error: 'Unidade não encontrada.' }
  const unidade = branch.id as string

  // Bucket PRIVADO (LGPD) — nunca público. Guardamos o path; servimos por signed URL.
  await ensurePrivateBucket(BUCKET)

  // Upload file
  const ext      = file.name.split('.').pop() ?? 'bin'
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
  const path     = `${unidade}/${clientId}/${safeName}`

  const arrayBuffer = await file.arrayBuffer()
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, arrayBuffer, { contentType: file.type, upsert: false })

  if (uploadError) return { error: `Falha no upload: ${uploadError.message}` }

  // Insert record — guardamos o PATH, não uma URL pública
  const { data: inserido, error: dbError } = await admin.from('client_documents').insert({
    client_id:   clientId,
    branch_id:   unidade,
    name,
    category,
    file_path:   path,
    file_name:   file.name,
    file_size:   file.size,
    mime_type:   file.type || `application/${ext}`,
    uploaded_by: ctx.internalUserId,
    appointment_id: appointmentId,
    momento,
  }).select('id').single()

  if (dbError) {
    // Desfaz o upload. `tentar`: o erro que importa é o do registro, que vai
    // para a tela; um arquivo que sobrar fica registrado no log para limpeza.
    await tentar(admin.storage.from(BUCKET).remove([path]), 'desfazer o upload do documento')
    return { error: `Erro ao salvar: ${dbError.message}` }
  }

  // A foto anexada pela tela do atendimento entra no histórico dele (J-36,
  // 2026-10-30). O texto é FIXO: o título é escrito pela profissional e pode
  // dizer o que a foto mostra, e o histórico aparece para quem tem só a agenda.
  // Acessório: falhar aqui não desfaz a foto (fica no log).
  if (appointmentId) {
    await logHistory(admin, appointmentId, ctx.internalUserId, ctx.userName || ctx.roleLabel || 'Equipe',
      'FOTO_CLINICA', 'Foto clínica anexada')
  }

  if (enviarACliente && inserido?.id) {
    const envio = await enviarDocumentoACliente(inserido.id as string, true)
    if (envio.error) return { error: `A foto foi anexada, mas não foi ao app: ${envio.error} Use "Enviar à cliente" na foto.` }
  }

  // Os dois portais mostram a mesma ficha: só o da unidade era revalidado, e
  // no /admin o documento anexado não aparecia até recarregar a página.
  revalidatePath(`/${slug}/clients/${clientId}`)
  revalidatePath(`/admin/clients/${clientId}`)
  if (appointmentId) {
    revalidatePath(`/${slug}/agenda/${appointmentId}`)
    revalidatePath(`/admin/agenda/${appointmentId}`)
  }
  return {}
}

/**
 * Envia (ou tira) um arquivo do app da cliente (decisão do Heitor, 2026-10-30):
 * o portal só lista o que a clínica ENVIOU (`enviado_em`). Quem pode é quem
 * pode mexer no anexo — o clínico é prontuário — e a unidade ao alcance.
 * Mandar algo ao paciente: o suporte não faz.
 */
export async function enviarDocumentoACliente(
  documentId: string,
  enviar: boolean,
): Promise<{ error?: string; ok?: true }> {
  const ctx = await getTenantContext()
  const travado = bloqueioDoSuporte(ctx, 'enviar documento ao cliente')
  if (travado) return { error: travado }
  if (typeof documentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(documentId)) return { error: 'Documento não encontrado.' }
  // Sem o portal no plano, a cliente não tem onde ver (C57a, F69): recusa em
  // vez de dizer "enviado". Tirar do app continua valendo.
  if (enviar && !temRecurso(ctx, 'portal')) return { error: 'O plano desta rede não tem o portal da cliente: não há onde a cliente ver o documento.' }

  const admin = createAdminClient()
  const doc = await ler(admin
    .from('client_documents')
    .select('id, branch_id, category, client_id, appointment_id, enviado_em, branches!inner(tenant_id, slug, name)')
    .eq('id', documentId)
    .is('apagado_em', null)
    .maybeSingle(), 'buscar o documento')
  if (!doc) return { error: 'Documento não encontrado.' }
  const unidade = doc.branches as unknown as { tenant_id: string; slug: string; name: string }
  if (unidade.tenant_id !== ctx.tenantId || !(await alcanceDoAnexo(ctx, admin, doc as { branch_id: string; appointment_id: string | null }))) return { error: 'Documento não encontrado.' }
  const recusa = await recusaDoAnexo(ctx, doc.category as string)
  if (recusa) return { error: recusa }

  const jaEnviado = doc.enviado_em != null
  if (enviar !== jaEnviado) {
    await gravar(admin.from('client_documents')
      .update(enviar
        ? { enviado_em: new Date().toISOString(), enviado_por: ctx.internalUserId, enviado_por_nome: ctx.userName || null }
        : { enviado_em: null, enviado_por: null, enviado_por_nome: null })
      .eq('id', documentId)
      .select('id'), enviar ? 'enviar o documento à cliente' : 'tirar o documento do app')

    // Aviso GENÉRICO: o push aparece na tela de bloqueio, e o nome do arquivo
    // pode dizer o procedimento ("Foto antes — toxina").
    // A10 da 18ª: a foto do atendimento diz que é foto (ainda sem o título).
    if (enviar) {
      const ehFoto = doc.category === 'foto_clinica'
      await notifyClient(admin, doc.client_id as string, {
        type:  'document_shared',
        title: ehFoto ? 'Foto nova' : 'Documento novo',
        body:  ehFoto
          ? `${unidade.name || 'A equipe'} enviou uma foto do seu atendimento.`
          : `${unidade.name || 'A equipe'} enviou um documento para você.`,
        // A13 da 21ª: abre a aba Documentos, onde a foto e o documento estão.
        data:  { link: linkDoDocumentoNoApp(unidade.slug) },
      })
    }
    // A8 da 17ª: a foto do atendimento enviada (ou tirada do app) entra no
    // histórico dele, como a anexada. Texto FIXO, sem o título da foto.
    if (doc.appointment_id && doc.category === 'foto_clinica') {
      const quem = ctx.userName || ctx.roleLabel || 'Equipe'
      await logHistory(admin, doc.appointment_id as string, ctx.internalUserId, quem,
        enviar ? 'FOTO_ENVIADA' : 'FOTO_TIRADA_DO_APP',
        enviar ? `Foto enviada à cliente por ${quem}` : `Foto tirada do app da cliente por ${quem}`)
    }
  }

  const clientId = doc.client_id as string
  revalidateTag(`client:${clientId}`, { expire: 0 })
  revalidatePath(`/${unidade.slug}/clients/${clientId}`)
  revalidatePath(`/admin/clients/${clientId}`)
  revalidatePath(`/${unidade.slug}/cliente/historico`)
  return { ok: true }
}

export async function deleteClientDocument(
  documentId: string,
  slug: string,
  clientId: string,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()

  const admin = createAdminClient()

  // Verify ownership via branch → tenant
  const doc = await ler(admin
    .from('client_documents')
    .select('id, file_path, branch_id, category, client_id, appointment_id, branches!inner(tenant_id)')
    .eq('id', documentId)
    .is('apagado_em', null)
    .maybeSingle(), 'buscar o documento')

  if (!doc) return { error: 'Documento não encontrado.' }

  const tenantId = (doc.branches as unknown as { tenant_id: string }).tenant_id
  // E a unidade onde o documento foi posto, ao alcance de quem apaga (§11).
  if (tenantId !== ctx.tenantId || !(await alcanceDoAnexo(ctx, admin, doc as { branch_id: string; appointment_id: string | null }))) return { error: 'Acesso negado.' }
  if (await recusaDoAnexo(ctx, doc.category as string)) return { error: 'Acesso negado.' }

  // Anexo CLÍNICO é prontuário, e prontuário não se deleta (§14): sai das
  // telas, e a linha e o arquivo ficam, com quem apagou e quando. O nome é o
  // do ctx — leva a marca "via suporte". O comum (RG, comprovante) se apaga.
  if (ehAnexoClinico(doc.category as string)) {
    await gravar(admin.from('client_documents')
      .update({ apagado_em: new Date().toISOString(), apagado_por: ctx.internalUserId, apagado_por_nome: ctx.userName || null })
      .eq('id', documentId).is('apagado_em', null)
      .select('id'), 'apagar o documento')
    // A foto do atendimento apagada deixa rastro no histórico dele (atend-02,
    // revisão do Heitor de 2026-11-02): a anexada já entrava. Texto FIXO com
    // QUEM apagou — sem o título, que pode dizer o que a foto mostra.
    if (doc.appointment_id && doc.category === 'foto_clinica') {
      const quem = ctx.userName || ctx.roleLabel || 'Equipe'
      await logHistory(admin, doc.appointment_id as string, ctx.internalUserId, quem,
        'FOTO_CLINICA_APAGADA', `Foto clínica apagada por ${quem}`)
    }
    revalidatePath(`/${slug}/clients/${clientId}`)
    revalidatePath(`/admin/clients/${clientId}`)
    if (doc.appointment_id) {
      revalidatePath(`/${slug}/agenda/${doc.appointment_id}`)
      revalidatePath(`/admin/agenda/${doc.appointment_id}`)
    }
    return {}
  }

  if (doc.file_path) {
    await gravar(admin.storage.from(BUCKET).remove([doc.file_path]), 'apagar o arquivo do documento')
  }

  await gravar(admin.from('client_documents').delete().eq('id', documentId), 'apagar o documento')

  revalidatePath(`/${slug}/clients/${clientId}`)
  revalidatePath(`/admin/clients/${clientId}`)
  return {}
}

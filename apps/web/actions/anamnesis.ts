'use server'

import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, alcancaOAgendamento, temRecurso } from '@/lib/auth'
import { faltaNaFichaDoProcedimento } from '@/lib/atendimento/obrigatorias'
import { createAdminClient } from '@/lib/supabase/admin'
import { emitirEventoClinico } from '@/lib/events/clinico'
import { EVENTOS } from '@estetica-os/types'
import { normalizeFormSchema } from '@/lib/anamnesis'
import { ANAMNESIS_BUCKET, ensurePrivateBucket, getSignedUrl, getSignedUrls } from '@/lib/storage'
import { ler, mensagemDoErro } from '@/lib/db'
import { retratarInjetaveis } from '@/lib/injetaveis/alcance'
import { corrigirRegistro } from '@/lib/prontuario/corrigir'
import { fichaParaCorrigir } from '@/lib/atendimento/ficha-do-registro'
import { logHistory } from '@/lib/appointments/avisos'


// A anamnese GERAL da cliente saiu daqui em 2026-10-20: é a ficha de
// pré-atendimento da rede (actions/pre-atendimento.ts, salvarAnamneseGeral).

// ─── Ficha de anamnese por procedimento (construtor) ──────────────────────────

/**
 * Upload de foto de um campo de anamnese para bucket PRIVADO.
 * Guarda-se o `path` na resposta; a `url` retornada é uma signed URL (1h) só para preview.
 */
export async function uploadAnamnesisPhoto(
  formData: FormData,
): Promise<{ error?: string; path?: string; url?: string }> {
  try {
    const ctx = await getTenantContext()
    // A foto é da ficha do atendimento, que é clínica: o Prontuário em
    // Gerenciar, e só ele (UM4, 2026-11-23).
    assertPermission(ctx, 'medical_records', 'MANAGE')

    const file          = formData.get('file') as File | null
    const appointmentId = (formData.get('appointment_id') as string | null)?.trim()
    if (!file || file.size === 0) return { error: 'Selecione uma imagem.' }
    if (!appointmentId)           return { error: 'Dados inválidos.' }
    if (!file.type.startsWith('image/')) return { error: 'Envie um arquivo de imagem.' }
    if (file.size > 15 * 1024 * 1024)    return { error: 'Imagem deve ter no máximo 15 MB.' }

    const admin = createAdminClient()

    // O agendamento ANTES do upload: a conferência era feita depois, e só
    // decidia se o evento saía — a foto de um agendamento de outra rede subia
    // do mesmo jeito. Agendamento que não é desta rede não recebe foto.
    const appt = await ler(admin
      .from('appointments')
      .select('client_id, branch_id, professional_id, branches!inner(tenant_id)')
      .eq('id', appointmentId)
      .maybeSingle(), 'buscar o agendamento')
    if ((appt?.branches as unknown as { tenant_id?: string } | null)?.tenant_id !== ctx.tenantId
      || !alcancaOAgendamento(ctx, appt?.branch_id as string, appt?.professional_id as string | null)) {
      return { error: 'Agendamento não encontrado.' }
    }

    await ensurePrivateBucket(ANAMNESIS_BUCKET)

    const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
    const path     = `${ctx.tenantId}/${appointmentId}/${safeName}`
    const buffer   = await file.arrayBuffer()
    const { error: upErr } = await admin.storage
      .from(ANAMNESIS_BUCKET)
      .upload(path, buffer, { contentType: file.type, upsert: false })
    if (upErr) return { error: `Falha no upload: ${upErr.message}` }

    // O agendamento (já conferido acima) carrega o cliente e a unidade do evento.
    await emitirEventoClinico(EVENTOS.FOTO_ENVIADA, appointmentId, ctx, {
      clientId:      (appt!.client_id as string | null) ?? null,
      agendamentoId: appointmentId,
      referencia:    file.name,
      branchId:      (appt!.branch_id as string | null) ?? null,
      // O path é único por upload — reenvio do mesmo arquivo gera outro path
      // (tem timestamp no nome) e é, de fato, outro envio.
      chave:         `foto.enviada:${path}`,
    })

    const url = await getSignedUrl(ANAMNESIS_BUCKET, path)
    return { path, url: url ?? undefined }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro no upload.' }
  }
}

/** Gera signed URLs (1h) para paths de fotos — só do próprio tenant. */
export async function signAnamnesisPhotos(paths: string[]): Promise<Record<string, string>> {
  try {
    const ctx = await getTenantContext()
    // Quem VÊ o prontuário vê a foto da ficha (ATD-P08; a ficha lida na aba
    // Prontuário) — de atendimento da rede.
    assertPermission(ctx, 'medical_records', 'VIEW')
    const own = (paths ?? []).filter(p => typeof p === 'string' && p.startsWith(`${ctx.tenantId}/`))
    // O caminho é `<rede>/<atendimento>/<arquivo>`: o atendimento diz a cliente.
    const atendimentos = [...new Set(own.map(p => p.split('/')[1]).filter(id => /^[0-9a-f-]{36}$/i.test(id ?? '')))] as string[]
    if (!atendimentos.length) return {}
    const admin = createAdminClient()
    const lidos = await ler(admin.from('appointments').select('id, client_id, branches!inner(tenant_id)')
      .in('id', atendimentos).eq('branches.tenant_id', ctx.tenantId!), 'conferir as fotos da ficha') as { id: string; client_id: string }[] | null
    const daRede = new Set((lidos ?? []).map(a => a.id))
    const vale = own.filter(p => daRede.has(p.split('/')[1] ?? ''))
    return await getSignedUrls(ANAMNESIS_BUCKET, vale)
  } catch {
    return {}
  }
}

/**
 * Salva as respostas de uma ficha do construtor (anamnese OU atendimento) no prontuário (entry).
 * Parametrizado pela ficha vinculada ao procedimento, tabela da ficha, coluna jsonb e chave do snapshot.
 */
/**
 * Salva as respostas da ficha do procedimento na entrada do prontuário.
 *
 * Era parametrizado por qual das DUAS fichas — "de anamnese" ou "de
 * atendimento" —, que eram a mesma coisa com dois nomes: os mesmos campos, o
 * mesmo construtor, o mesmo momento. Em 2026-09-25 a ficha passou a ser uma só
 * por procedimento; os parâmetros que escolhiam a tabela foram junto.
 */
export async function salvarFichaDoProcedimento(params: {
  appointmentId: string
  slug:          string
  answers:       Record<string, unknown>
}): Promise<{ error?: string; ok?: true }> {
  try {
    const ctx = await getTenantContext()
    // A ficha do procedimento é clínica, como a evolução (`saveDraftNotes`):
    // o Prontuário em Gerenciar, e só ele (UM4, 2026-11-23) — também para
    // corrigir o concluído ("Editar registro", `canEditRecords`).
    assertPermission(ctx, 'medical_records', 'MANAGE')

    const admin = createAdminClient()
    const appt = await ler(admin
      .from('appointments')
      .select('id, status, branch_id, client_id, professional_id, procedure_id, branches!inner(tenant_id)')
      .eq('id', params.appointmentId)
      .maybeSingle(), 'buscar o agendamento')

    const apptBranch = appt?.branches as unknown as { tenant_id: string } | null
    // A unidade do agendamento ao alcance (`alcancaOAgendamento`: a abrangência).
    if (!appt || apptBranch?.tenant_id !== ctx.tenantId || !alcancaOAgendamento(ctx, appt.branch_id as string, appt.professional_id as string | null)) {
      return { error: 'Agendamento não encontrado.' }
    }

    // O cancelado e a falta não tiveram atendimento: não há ficha a escrever.
    if (appt.status === 'CANCELLED' || appt.status === 'NO_SHOW') {
      return { error: 'Este agendamento foi cancelado ou a cliente não compareceu: não há ficha do atendimento a preencher.' }
    }

    // D6 da 47ª (PT-11, princípio 3): a correção do CONCLUÍDO grava sobre o
    // retrato do registro (as perguntas do dia), não sobre a ficha de hoje do
    // procedimento — que pode ter mudado ou ter sido trocada.
    const gravada = appt.status === 'COMPLETED'
      ? fichaParaCorrigir({ formData: (await ler(admin
          .from('medical_record_entries')
          .select('form_data')
          .eq('appointment_id', params.appointmentId)
          .maybeSingle(), 'buscar a ficha gravada do atendimento'))?.form_data ?? null, atual: null })
      : null

    let base = gravada
    if (!base) {
      // Ficha vinculada ao procedimento (para snapshot dos campos)
      const proc = await ler(admin
        .from('procedures')
        .select('form_id')
        .eq('id', appt.procedure_id)
        .maybeSingle(), 'buscar o procedimento')
      const formId = (proc?.form_id as string | null) ?? null
      if (!formId) return { error: 'Este procedimento não tem ficha vinculada.' }

      const form = await ler(admin
        .from('forms')
        .select('id, name, schema')
        .eq('id', formId)
        .eq('tenant_id', ctx.tenantId!)
        .maybeSingle(), 'buscar a ficha de atendimento')
      if (!form) return { error: 'Ficha não encontrada.' }
      base = { formId: form.id as string, name: form.name as string, rows: normalizeFormSchema(form.schema).rows }
    }

    const rows = base.rows

    // FI-07 (o Heitor, 2026-10-29: "tudo que for obrigatório é obrigatório e
    // barra qualquer progressão"): a obrigatória em branco barra o "Salvar
    // ficha" AQUI, não só na tela — a Conferência 2 (11/12) gravou a ficha
    // com a obrigatória vazia chamando a ação sem a tela. A mesma conta da
    // tela e do "Finalizar" (`oQueFaltaParaSeguir`): sem o recurso de
    // injetáveis, o planejador não barra.
    const falta = faltaNaFichaDoProcedimento(rows, params.answers ?? {}, { semInjetaveis: !temRecurso(ctx, 'injetaveis') })
    if (falta) return { error: falta.mensagem }

    // O planejador de injetáveis guarda o planejamento da cliente usado e o
    // RETRATO dos pontos dele agora, lido do banco (2026-10-29) — nunca os
    // pontos que o navegador mandou. Planejamento de outra cliente, de outra
    // rede ou fora do alcance: recusa.
    const retratadas = await retratarInjetaveis(admin, ctx, {
      rows, answers: params.answers ?? {}, clientId: (appt.client_id as string | null) ?? null, appointmentId: params.appointmentId,
    })
    if ('error' in retratadas) return { error: retratadas.error }

    const fichaNova = { formId: base.formId, name: base.name, rows, answers: retratadas.answers }

    // A correção do CONCLUÍDO guarda a versão de antes (bloco Prontuário,
    // PR2b): uma transação, `prontuario_corrigir_registro`. Sem mudança, nada.
    if (appt.status === 'COMPLETED') {
      const { versao } = await corrigirRegistro(admin, ctx, params.appointmentId, { ficha: fichaNova })
      if (versao) {
        await logHistory(admin, params.appointmentId, ctx.internalUserId, ctx.userName || ctx.roleLabel || 'Equipe', 'EDITED',
          'Ficha de atendimento corrigida (a versão de antes ficou guardada)')
      }
      revalidatePath(`/${params.slug}/agenda/${params.appointmentId}`)
      revalidatePath(`/admin/agenda/${params.appointmentId}`)
      return { ok: true }
    }

    // medical_records (get or create)
    let medRecord = await ler(admin
      .from('medical_records').select('id').eq('client_id', appt.client_id).maybeSingle(), 'buscar o prontuário do cliente')
    if (!medRecord) {
      const created = await ler(admin
        .from('medical_records').insert({ client_id: appt.client_id }).select('id').single(), 'abrir o prontuário do cliente')
      medRecord = created
    }
    if (!medRecord) return { error: 'Erro ao abrir o prontuário.' }

    // Merge preservando o restante da coluna jsonb existente
    const entry = await ler(admin
      .from('medical_record_entries')
      .select('form_data')
      .eq('appointment_id', params.appointmentId)
      .maybeSingle(), 'buscar a entrada do prontuário')
    const existing = (entry?.form_data as Record<string, unknown> | null) ?? {}

    const merged = {
      ...existing,
      ficha: fichaNova,
    }

    const { error } = await admin.from('medical_record_entries').upsert({
      medical_record_id: medRecord.id,
      appointment_id:    params.appointmentId,
      professional_id:   appt.professional_id,
      form_data:         merged,
    }, { onConflict: 'appointment_id' })

    if (error) return { error: `Erro ao salvar: ${error.message}` }

    // Sem chave de idempotência: a ficha é preenchida aos poucos, e cada
    // salvamento é um fato novo — a automação de "avisar o profissional que a
    // anamnese chegou" quer saber do último, não só do primeiro.
    await emitirEventoClinico(EVENTOS.ANAMNESE_RESPONDIDA, params.appointmentId, ctx, {
      clientId:      appt.client_id as string | null,
      agendamentoId: params.appointmentId,
      referencia:    'form_data',
    })

    revalidatePath(`/${params.slug}/agenda/${params.appointmentId}`)
    revalidatePath(`/admin/agenda/${params.appointmentId}`)
    return { ok: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

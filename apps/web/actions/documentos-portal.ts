'use server'

/**
 * O CLIENTE assinando pelo portal (ou pelo app, que é o portal).
 *
 * A identidade é a sessão dele (`SESSAO_PORTAL`): quem entrou com o e-mail e a
 * senha da conta. Só assina documento DELE — o id vem do navegador, e todo
 * export deste arquivo é endpoint público. A gravação é a mesma função dos
 * outros canais (`documento_assinar`), que confere o hash do que foi mostrado.
 */

import { getTenantContext, assertClient } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { sha256 } from '@/lib/documentos/renderizar'
import { atualizarClienteCore } from '@/lib/clients/atualizar'
import { nascimentoDigitado } from '@/lib/clientes/nascimento-no-app'
import {
  ipEAparelho, dadosDoAssinante, depoisDeAssinar, assinarJuntos, itensDaAssinatura, recusaDaImagem,
  COLUNAS_ASSINAVEIS, type DocumentoAssinavel,
} from '@/lib/documentos/assinar'

export async function assinarNoPortal(input: {
  id: string
  assinatura: string
  hashExibido: string
  aceite: string
}): Promise<{ error?: string; codigo?: string | null }> {
  try {
    const ctx = await getTenantContext()
    assertClient(ctx)
    if (typeof input?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.id)) return { error: 'Documento não encontrado.' }
    if (typeof input.assinatura !== 'string' || !input.assinatura.startsWith('data:image/png;base64,')) {
      return { error: 'Faça a sua assinatura antes de confirmar.' }
    }
    if (input.assinatura.length > 400_000) return { error: 'A imagem da assinatura ficou grande demais. Limpe e assine de novo.' }

    const admin = createAdminClient()
    const doc = await ler(admin.from('issued_documents').select(COLUNAS_ASSINAVEIS)
      .eq('id', input.id).eq('client_id', ctx.clientId!).maybeSingle(), 'buscar o documento')
    // De outro cliente: como se não existisse.
    if (!doc) return { error: 'Documento não encontrado.' }
    const d = doc as unknown as DocumentoAssinavel

    const [assinante, rede] = await Promise.all([dadosDoAssinante(d.client_id), ipEAparelho()])
    const r = await gravar(admin.rpc('documento_assinar', {
      p_doc:           d.id,
      p_tenant:        d.tenant_id,
      p_canal:         'PORTAL',
      p_identidade:    'SESSAO_PORTAL',
      p_hash_exibido:  input.hashExibido,
      p_png:           input.assinatura,
      p_png_sha256:    sha256(input.assinatura),
      p_nome:          assinante.nome,
      p_documento:     assinante.documento,
      p_ip:            rede.ip,
      p_ua:            rede.ua,
      p_conduzido_por: null,
      p_link:          null,
      p_scan_path:     null,
      p_scan_sha256:   null,
      p_aceite:        (input.aceite ?? '').slice(0, 300) || null,
    }), 'registrar a assinatura') as { codigo: string | null }

    await depoisDeAssinar(d, null)
    return { codigo: r.codigo }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * CA4/DC3 (leva 2): "Assinar todos" — os abertos da cliente, de uma vez, com
 * uma assinatura. Cada id tem de ser dela (`ctx.clientId`, a ficha da clínica
 * do endereço); o banco confere o hash de cada um.
 */
export async function assinarJuntosNoPortal(input: {
  itens: { id: string; hashExibido: string }[]
  assinatura: string
}): Promise<{ error?: string; documentos?: { id: string; codigo: string | null }[] }> {
  try {
    const ctx = await getTenantContext()
    assertClient(ctx)
    const itens = itensDaAssinatura(input?.itens)
    if (!itens) return { error: 'Abra os documentos de novo para assinar.' }
    const recusa = recusaDaImagem(input.assinatura)
    if (recusa) return { error: recusa }
    const admin = createAdminClient()
    const docs = (await ler(admin.from('issued_documents').select(COLUNAS_ASSINAVEIS)
      .in('id', itens.map(i => i.id)).eq('client_id', ctx.clientId!), 'buscar os documentos') ?? []) as unknown as DocumentoAssinavel[]
    // Algum não é dela: como se não existisse.
    if (docs.length !== itens.length) return { error: 'Documento não encontrado.' }
    const documentos = await assinarJuntos({
      docs, itens, canal: 'PORTAL', identidade: 'SESSAO_PORTAL', assinatura: input.assinatura,
      conduzidoPor: null, linkHash: null, ator: null,
    })
    return { documentos }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * A data de nascimento que falta para um documento dela, completada pelo app
 * (o Heitor, 17/12, fora da lista: "Corrigir"). Só a que FALTA (a que já está
 * no cadastro é da equipe) e só com um documento dela esperando por ela ("faltam
 * dados", com a data na lista). Grava pelo núcleo da ficha, como o "Contato e
 * endereço" do Perfil: o evento "dados alterados" e os documentos com "faltam
 * dados" montados de novo (D1 da 15ª).
 */
export async function completarMeuNascimento(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
): Promise<{ error?: string; success?: boolean }> {
  try {
    const ctx = await getTenantContext()
    assertClient(ctx)
    if (!ctx.clientId) return { error: 'Cadastro não encontrado.' }
    const digitado = nascimentoDigitado(String(formData.get('birth_date') ?? ''))
    if ('error' in digitado) return { error: digitado.error }

    const admin = createAdminClient()
    // A ficha é a da rede do ENDEREÇO (ctx.clientId, CLAUDE.md §5); a rede sai dela.
    const ficha = await ler(admin.from('clients').select('tenant_id, birth_date').eq('id', ctx.clientId).maybeSingle(),
      'buscar o cadastro da cliente') as { tenant_id: string; birth_date: string | null } | null
    if (!ficha) return { error: 'Cadastro não encontrado.' }
    if (ficha.birth_date) return { error: 'A data de nascimento já está no cadastro.' }
    const espera = await ler(admin.from('issued_documents').select('id')
      .eq('tenant_id', ficha.tenant_id).eq('client_id', ctx.clientId).eq('status', 'INCOMPLETO')
      .contains('missing_fields', ['cliente.nascimento']).limit(1), 'buscar o documento que pede a data de nascimento')
    if (!(espera ?? []).length) return { error: 'Nenhum documento esperando a data de nascimento.' }

    const r = await atualizarClienteCore(admin, { ...ctx, tenantId: ficha.tenant_id }, ctx.clientId, { birth_date: digitado.data })
    if (r.error) return { error: r.error }
    return { success: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

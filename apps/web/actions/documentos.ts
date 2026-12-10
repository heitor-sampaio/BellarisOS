'use server'

/**
 * Colher a assinatura de um termo ou contrato — pela EQUIPE, na clínica.
 *
 * Os quatro canais (clínica, papel, portal, link) terminam na mesma função do
 * banco, `documento_assinar`, que confere o hash do que foi mostrado e grava a
 * evidência numa transação. Aqui ficam os dois canais da equipe; o portal e o
 * link têm portas próprias (fases 5 e 6), porque quem chama é outro.
 *
 * Todo export é endpoint público: cada um confere a rede do documento, o
 * alcance da unidade e a cliente no escopo (`documentoAoAlcance`) antes de
 * tocar nele. Colher NÃO pede o módulo Documentos (o Heitor, 2026-11-16: ele é
 * o dos MODELOS; "É só uma questão de disponibilizar para o cliente assinar e
 * isso não representa risco"): colhe quem está com a cliente na tela
 * (`colheOsDocumentos`, lib/documentos/acesso.ts). Dispensar é de quem
 * responde pelos modelos.
 */

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { origemPublicaDe } from '@/lib/origem'
import { novoToken, telefoneParaWhatsApp, VALIDADE_DO_LINK_DIAS } from '@/lib/documentos/link'
import { conversaDoCliente, envioPelaConversaLigado } from '@/lib/documentos/link-pela-conversa'
import { enviarNaConversa } from '@/lib/inbox/enviar'
import { emitirEventoDeConversa } from '@/lib/events/conversa'
import { EVENTOS } from '@estetica-os/types'
import { getTenantContext, assertPermission, alcancaUnidade, can, podeReceber, temRecurso } from '@/lib/auth'
import { assertColheOsDocumentos, veOsDocumentos } from '@/lib/documentos/acesso'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro, tentar } from '@/lib/db'
import { quemVendeu } from '@/lib/vendas/equipe-da-venda'
import { recusaDasParcelasDaRede } from '@/lib/financeiro/crediario-da-rede'
import { TETO_DO_CREDIARIO } from '@/lib/financeiro/parcelas-do-crediario'
import { ensurePrivateBucket, DOCUMENTOS_ASSINADOS_BUCKET } from '@/lib/storage'
import { garantirRenderizado, sha256 } from '@/lib/documentos/renderizar'
import { prepararDocumentosDoPlano, contratoQueSeriaSubstituido } from '@/lib/documentos/plano'
import {
  ipEAparelho, dadosDoAssinante, depoisDeAssinar, assinarJuntos, itensDaAssinatura, recusaDaImagem,
  COLUNAS_ASSINAVEIS, type DocumentoAssinavel,
} from '@/lib/documentos/assinar'
import { documentosDoMomento, abertosNaTela } from '@/lib/documentos/momento'
import { notifyClient } from '@/lib/notifications/notify'
import { documentoParaExibir, resumirDocumentos, type ResumoDeDocumento } from '@/lib/documentos/leitura'
import { vezesNoCartao, maquininhaDoPagamento, fidelidadeDoContrato, type PagamentoDoPlano } from '@/lib/checkout/pagamento'
import { fidelidadeDaVenda } from '@/lib/fidelidade/na-venda'
import { recusaDasVezesDaRede } from '@/lib/financeiro/vezes-da-rede'
import { ROTULO_DO_CANAL } from '@/lib/documentos/situacao'
import { rotuloDoEventoDaTrilha } from '@/lib/documentos/evento-da-trilha'
import { precosDoPlano, descontoDoPlano } from '@/lib/checkout/desconto-do-plano'
import { EntradaDoDesconto, descontoEmReais, recusaDoDesconto } from '@/lib/vendas/desconto'
import { recusaDaEntradaDoPagamento } from '@/lib/checkout/lancamentos'
import { pagamentoValido } from '@/lib/checkout/pagamento-valido'
import type { DocumentoNaTela, JuntosNaAssinatura } from '@/components/shared/tela-de-assinatura'
import type { TenantContext } from '@estetica-os/types'
import { mensagemDoLink } from '@/lib/saudacao'
import { unidadeDoPortal } from '@/lib/clientes/unidade-do-portal'

type Resultado = { error?: string; codigo?: string | null }

/**
 * O documento, se for da rede da sessão e da unidade que ela alcança. É o
 * portão de toda action pelo id: abrir, colher, gerar link, reenviar,
 * dispensar, a trilha.
 */
async function documentoAoAlcance(ctx: TenantContext, id: string): Promise<DocumentoAssinavel | null> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const admin = createAdminClient()
  const doc = await ler(admin.from('issued_documents')
    .select(COLUNAS_ASSINAVEIS)
    .eq('id', id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o documento')
  if (!doc || !alcancaUnidade(ctx, (doc as unknown as DocumentoAssinavel).branch_id)) return null
  return doc as unknown as DocumentoAssinavel
}

// ─── Na clínica, na tela ─────────────────────────────────────────────────────

export async function assinarNaTela(input: {
  id: string
  assinatura: string
  hashExibido: string
  identidadeConferida: boolean
  aceite: string
}): Promise<Resultado> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const travado = bloqueioDoSuporte(ctx, 'colher assinatura')
    if (travado) return { error: travado }
    const doc = await documentoAoAlcance(ctx, input.id)
    if (!doc) return { error: 'Documento não encontrado.' }
    if (!input.identidadeConferida) return { error: 'Confira o documento de identidade do cliente antes de entregar o aparelho.' }
    if (typeof input.assinatura !== 'string' || !input.assinatura.startsWith('data:image/png;base64,')) {
      return { error: 'Faça a assinatura antes de confirmar.' }
    }
    if (input.assinatura.length > 400_000) return { error: 'A imagem da assinatura ficou grande demais. Limpe e assine de novo.' }

    const [assinante, rede] = await Promise.all([dadosDoAssinante(doc.client_id), ipEAparelho()])
    const admin = createAdminClient()
    const r = await gravar(admin.rpc('documento_assinar', {
      p_doc:           doc.id,
      p_tenant:        ctx.tenantId!,
      p_canal:         'CLINICA',
      p_identidade:    'PRESENCIAL',
      p_hash_exibido:  input.hashExibido,
      p_png:           input.assinatura,
      p_png_sha256:    sha256(input.assinatura),
      p_nome:          assinante.nome,
      p_documento:     assinante.documento,
      p_ip:            rede.ip,
      p_ua:            rede.ua,
      p_conduzido_por: ctx.internalUserId ?? null,
      p_link:          null,
      p_scan_path:     null,
      p_scan_sha256:   null,
      p_aceite:        (input.aceite ?? '').slice(0, 300) || null,
    }), 'registrar a assinatura') as { codigo: string | null }

    await depoisDeAssinar(doc, ctx)
    return { codigo: r.codigo }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * DC3 (leva 2): o aparelho entregue na clínica, com TODOS os abertos do
 * momento — a cliente lê cada um e assina uma vez. Cada id passa pelo mesmo
 * portão de `assinarNaTela` (rede, unidade, escopo), e o banco
 * confere que são de uma cliente só.
 */
export async function assinarJuntosNaTela(input: {
  itens: { id: string; hashExibido: string }[]
  assinatura: string
  identidadeConferida: boolean
}): Promise<{ error?: string; documentos?: { id: string; codigo: string | null }[] }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const travado = bloqueioDoSuporte(ctx, 'colher assinatura')
    if (travado) return { error: travado }
    const itens = itensDaAssinatura(input?.itens)
    if (!itens) return { error: 'Abra os documentos de novo para assinar.' }
    const docs: DocumentoAssinavel[] = []
    for (const i of itens) {
      const doc = await documentoAoAlcance(ctx, i.id)
      if (!doc) return { error: 'Documento não encontrado.' }
      docs.push(doc)
    }
    if (!input.identidadeConferida) return { error: 'Confira o documento de identidade do cliente antes de entregar o aparelho.' }
    const recusa = recusaDaImagem(input.assinatura)
    if (recusa) return { error: recusa }
    const documentos = await assinarJuntos({
      docs, itens, canal: 'CLINICA', identidade: 'PRESENCIAL', assinatura: input.assinatura,
      conduzidoPor: ctx.internalUserId ?? null, linkHash: null, ator: ctx,
    })
    return { documentos }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

// ─── Papel ───────────────────────────────────────────────────────────────────

/** Cabeçalhos aceitos na digitalização: o arquivo, não o nome dele. */
function tipoDaDigitalizacao(bytes: Buffer): { ext: string; mime: string } | null {
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' }
  if (bytes[0] === 0x89 && bytes.subarray(1, 4).toString('latin1') === 'PNG') return { ext: 'png', mime: 'image/png' }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' }
  return null
}

/**
 * O cliente assinou o documento IMPRESSO. A digitalização do papel é opcional
 * — muita clínica guarda o papel na pasta —, mas quando vem fica junto da
 * evidência, com o hash dela.
 */
export async function marcarAssinadoEmPapel(formData: FormData): Promise<Resultado> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const travado = bloqueioDoSuporte(ctx, 'registrar assinatura em papel')
    if (travado) return { error: travado }
    const doc = await documentoAoAlcance(ctx, formData.get('id') as string)
    if (!doc) return { error: 'Documento não encontrado.' }

    const admin = createAdminClient()
    let scan: { path: string; sha: string } | null = null
    const file = formData.get('digitalizacao')
    if (file instanceof File && file.size > 0) {
      if (file.size > 10 * 1024 * 1024) return { error: 'A digitalização passou de 10 MB.' }
      const bytes = Buffer.from(await file.arrayBuffer())
      const tipo = tipoDaDigitalizacao(bytes)
      if (!tipo) return { error: 'A digitalização tem de ser PDF, JPG ou PNG.' }
      const path = `${ctx.tenantId}/${doc.client_id}/${doc.id}/papel-${Date.now()}.${tipo.ext}`
      await ensurePrivateBucket(DOCUMENTOS_ASSINADOS_BUCKET)
      await gravar(admin.storage.from(DOCUMENTOS_ASSINADOS_BUCKET)
        .upload(path, bytes, { contentType: tipo.mime, upsert: false }), 'guardar a digitalização')
      scan = { path, sha: sha256(bytes) }
    }

    const [assinante, rede] = await Promise.all([dadosDoAssinante(doc.client_id), ipEAparelho()])
    const r = await gravar(admin.rpc('documento_assinar', {
      p_doc:           doc.id,
      p_tenant:        ctx.tenantId!,
      p_canal:         'PAPEL',
      p_identidade:    'PRESENCIAL',
      p_hash_exibido:  formData.get('hashExibido') as string,
      p_png:           null,
      p_png_sha256:    null,
      p_nome:          assinante.nome,
      p_documento:     assinante.documento,
      p_ip:            rede.ip,
      p_ua:            rede.ua,
      p_conduzido_por: ctx.internalUserId ?? null,
      p_link:          null,
      p_scan_path:     scan?.path ?? null,
      p_scan_sha256:   scan?.sha ?? null,
      p_aceite:        'Assinado no documento impresso',
    }), 'registrar a assinatura em papel') as { codigo: string | null }

    await depoisDeAssinar(doc, ctx)
    return { codigo: r.codigo }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

// ─── Checkout do plano ───────────────────────────────────────────────────────

/**
 * Os documentos do fechamento do plano, com o pagamento escolhido: um termo
 * por procedimento e o contrato de plano. Quem pode fechar o plano (prontuário
 * ou recebimento — o mesmo gate do checkout) prepara.
 */
export async function prepararDocumentosDoCheckout(
  planId: string, pagamento: unknown,
  /** O desconto do checkout (R$ ou %): o contrato cita o valor com ele. */
  desconto?: unknown,
  /** A resposta ao aviso do A45: só com ela o contrato assinado é substituído. */
  opcoes?: {
    substituirContrato?: boolean
    /**
     * A13 da 13ª: quem vendeu, guardado no plano já na documentação — reabrir
     * o checkout em outra aba o traz de volta (a comissão é do fechamento,
     * `plano_checkout`, que regrava o mesmo campo).
     */
    vendedorId?: string | null
    /** R97: os pontos e o voucher escolhidos na tela (o contrato diz o que eles pagam). */
    fidelidade?: unknown
  },
): Promise<{ itens?: ResumoDeDocumento[]; error?: string; substituiContrato?: { titulo: string; pagamento: string; combinado?: { pagamento: PagamentoDoPlano | null; desconto: number } } }> {
  try {
    const ctx = await getTenantContext()
    if (!can(ctx, 'medical_records', 'MANAGE') && !podeReceber(ctx)) throw semAcesso()
    if (!pagamentoValido(pagamento, TETO_DO_CREDIARIO)) return { error: 'Forma de pagamento inválida.' }
    // Até quantas vezes a clínica parcela no crédito (D-15): o servidor recusa acima.
    const recusaDasVezes = await recusaDasVezesDaRede(ctx.tenantId!, vezesNoCartao(pagamento), maquininhaDoPagamento(pagamento))
    if (recusaDasVezes) return { error: recusaDasVezes }
    // C38: o crediário até o limite da rede.
    const recusaDasParcelas = await recusaDasParcelasDaRede(ctx.tenantId!, pagamento)
    if (recusaDasParcelas) return { error: recusaDasParcelas }
    const d = EntradaDoDesconto.safeParse(desconto)
    if (!d.success) return { error: 'Desconto inválido.' }
    const admin = createAdminClient()
    const plano = await ler(admin.from('treatment_plans')
      .select('id, status, branch_id, client_id, branches!branch_id(tenant_id)')
      .eq('id', planId).maybeSingle(), 'buscar o plano')
    const rede = (plano?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!plano || rede !== ctx.tenantId || !alcancaUnidade(ctx, plano.branch_id as string)) return { error: 'Plano não encontrado.' }
    // O contrato do plano se colhe no RECEBER (no PDV), depois do aceite (PT1b).
    if (plano.status === 'DRAFT' || plano.status === 'PROPOSED') return { error: 'Aceite o plano antes de receber.' }
    if (plano.status !== 'ACCEPTED') return { error: 'Este plano não está aberto para receber.' }

    const precos = await precosDoPlano(planId)
    const doDesconto = descontoDoPlano(precos, d.data)
    if ('error' in doDesconto) return { error: doDesconto.error }
    // A entrada acima do total é recusada, não cortada (ven-02). O à vista dividido (D1 da 18ª)
    // se confere no receber, com os pontos e o voucher: o contrato só o escreve.
    const recusaDaEntrada = pagamento?.forma === 'AVISTA' && pagamento.outras?.length ? null
      : recusaDaEntradaDoPagamento(pagamento, Math.round((precos.subtotal - doDesconto.reais) * 100) / 100, 'do plano')
    if (recusaDaEntrada) return { error: recusaDaEntrada }
    // R97 (o Heitor, 10/12: "O contrato diz o voucher e os pontos"): os pontos e
    // o voucher escolhidos, conferidos como no fechamento (FD2a), entram no texto.
    const daFidelidade = await fidelidadeDaVenda({
      tenantId: ctx.tenantId!, clienteId: plano.client_id as string,
      vendido: Math.round((precos.subtotal - doDesconto.reais) * 100) / 100,
      escolha: (opcoes?.fidelidade ?? null) as Parameters<typeof fidelidadeDaVenda>[0]['escolha'], aVista: pagamento?.forma === 'AVISTA', admin,
    })
    if ('error' in daFidelidade) return { error: daFidelidade.error }
    const fidelidade = fidelidadeDoContrato(daFidelidade.dados)
    // O contrato já assinado para OUTRO pagamento: pergunta antes de substituir
    // (A45 da 5ª simulação). Sem a confirmação explícita, nada muda.
    if (opcoes?.substituirContrato !== true) {
      const troca = await contratoQueSeriaSubstituido(ctx.tenantId!, planId, pagamento, doDesconto.reais, fidelidade)
      if (troca) return { substituiContrato: troca }
    }
    if (opcoes && 'vendedorId' in opcoes) {
      const vendeu = await quemVendeu(ctx.tenantId!, ctx.internalUserId ?? null, { vendedorId: opcoes.vendedorId ?? null, semVendedor: true }, plano.branch_id as string)
      if ('error' in vendeu) return { error: vendeu.error }
      if ('vendedor' in vendeu) await gravar(admin.from('treatment_plans').update({ vendido_por: vendeu.vendedor })
        .eq('id', planId).eq('status', 'ACCEPTED').select('id'), 'guardar quem vendeu o plano')
    }
    const docs = await prepararDocumentosDoPlano(ctx.tenantId!, planId, pagamento, ctx.internalUserId ?? null, doDesconto.reais, fidelidade)
    return { itens: await resumirDocumentos(ctx.tenantId!, docs) }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * O pagamento combinado de um contrato do PROCEDIMENTO (atendimento avulso),
 * antes de o cliente assinar — decisão do Heitor, 2026-09-30. No plano o
 * pagamento vem do checkout; no avulso ele só é recebido depois do
 * atendimento, então quem colhe o define aqui para o contrato poder citá-lo.
 * Sem isso, o contrato que usa `pagamento.*` fica INCOMPLETO.
 *
 * `null` = "no atendimento" (a receber depois, sem prazo). Trocar é possível
 * até a assinatura: o texto é montado de novo, e o hash com ele.
 */
export async function definirPagamentoDoContrato(
  id: string, pagamento: unknown,
  /** O desconto combinado (R$ ou %), sobre o preço do atendimento. */
  desconto?: unknown,
): Promise<{ error?: string; ok?: true }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    if (!pagamentoValido(pagamento, TETO_DO_CREDIARIO)) return { error: 'Forma de pagamento inválida.' }
    // Até quantas vezes a clínica parcela no crédito (D-15): o servidor recusa acima.
    const recusaDasVezes = await recusaDasVezesDaRede(ctx.tenantId!, vezesNoCartao(pagamento), maquininhaDoPagamento(pagamento))
    if (recusaDasVezes) return { error: recusaDasVezes }
    const d = EntradaDoDesconto.safeParse(desconto)
    if (!d.success) return { error: 'Desconto inválido.' }
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const admin = createAdminClient()
    const linha = await ler(admin.from('issued_documents').select('kind').eq('id', doc.id).single(), 'buscar o tipo do documento')
    if (linha?.kind !== 'CONTRATO' || !doc.appointment_id) {
      return { error: 'Só o contrato do procedimento tem o pagamento definido aqui (o do plano vem do fechamento do plano).' }
    }
    if (!['A_GERAR', 'INCOMPLETO', 'PENDENTE'].includes(doc.status)) {
      return { error: 'Este contrato não está mais esperando assinatura: o pagamento dele não muda.' }
    }
    const ag = await ler(admin.from('appointments').select('price').eq('id', doc.appointment_id).single(), 'buscar o preço do atendimento')
    const preco = Number(ag?.price ?? 0)
    const recusa = recusaDoDesconto(preco, d.data)
    if (recusa) return { error: recusa }
    const recusaDaEntrada = recusaDaEntradaDoPagamento(pagamento, Math.round((preco - descontoEmReais(preco, d.data)) * 100) / 100, 'do atendimento')
    if (recusaDaEntrada) return { error: recusaDaEntrada }
    await garantirRenderizado(ctx.tenantId!, doc.id, {
      forcar: true, pagamento: { valor: pagamento, desconto: descontoEmReais(preco, d.data) },
    })
    revalidatePath('/admin/clients/[id]', 'page')
    revalidatePath('/[slug]/clients/[id]', 'page')
    return { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** Um documento inteiro, para assinar DENTRO de outra tela (o checkout). */
export async function documentoParaAssinar(id: string, opcoes: { juntos?: boolean } = {}): Promise<{ doc?: DocumentoNaTela; juntos?: JuntosNaAssinatura; error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const alvo = await documentoAoAlcance(ctx, id)
    if (!alvo) return { error: 'Documento não encontrado.' }
    const d = await documentoParaExibir(ctx.tenantId!, alvo.id, { montarDeNovo: true })
    if (!d) return { error: 'Documento não encontrado.' }
    // P3 da 37ª (PA-10: "junto do contrato de pacote, para uma assinatura só"):
    // o "Colher assinatura" da venda entrega o aparelho com o MOMENTO inteiro —
    // o contrato e os puxados do pacote —, como a tela de assinar da ficha.
    let juntos: JuntosNaAssinatura | undefined
    if (opcoes?.juntos === true && d.resumo.status === 'PENDENTE') {
      const momento = await documentosDoMomento(ctx.tenantId!, alvo)
      juntos = {
        documentos: await abertosNaTela(ctx.tenantId!, momento.abertos.map(x => x.id).filter(x => x !== alvo.id)),
        fora: momento.fora,
      }
    }
    return {
      juntos,
      doc: {
        id: d.resumo.id, titulo: d.resumo.titulo, tipo: d.resumo.tipo, status: d.resumo.status,
        faltando: d.resumo.faltando, codigo: d.resumo.codigo, motivo: d.resumo.motivo,
        cliente: { nome: d.cliente.nome, assinante: d.cliente.assinante }, conteudo: d.conteudo, pdfUrl: d.pdfUrl, imagens: d.imagens, assinatura: d.assinatura,
      },
    }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

// ─── Pedir pelo portal ───────────────────────────────────────────────────────

/**
 * Manda o documento para o portal do cliente: fica pendente lá, e um push
 * avisa. O texto é GENÉRICO de propósito — o título do documento pode dizer o
 * procedimento, e aviso na tela de bloqueio do celular é dado de saúde exposto.
 */
export async function pedirAssinaturaNoPortal(id: string): Promise<{ error?: string; ok?: true }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const travado = bloqueioDoSuporte(ctx, 'pedir assinatura ao cliente')
    if (travado) return { error: travado }
    // C57a (F69): sem o portal no plano, o aviso não sai (`notifyClient` pula
    // a clínica sem portal, calado) — e a tela dizia "Pedido enviado" e
    // gravava NOTIFICADO_PORTAL. Recusa antes, sem gravar nada.
    if (!temRecurso(ctx, 'portal')) {
      return { error: 'O plano desta rede não tem o portal da cliente. Colha na tela, por link ou no papel.' }
    }
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const montado = await garantirRenderizado(ctx.tenantId!, doc.id)
    if (montado?.status === 'INCOMPLETO') return { error: 'Faltam dados do cliente neste documento. Complete o cadastro antes de pedir a assinatura.' }
    if (montado?.status !== 'PENDENTE') return { error: 'Este documento não está esperando assinatura.' }

    const admin = createAdminClient()
    const cliente = await ler(admin.from('clients').select('auth_id, portal_ultima_unidade').eq('id', doc.client_id).single(), 'buscar o cliente')
    if (!cliente?.auth_id) {
      return { error: 'Esta ficha ainda não tem acesso ao portal. Colha a assinatura na tela.' }
    }
    // O portal do link: a unidade do DOCUMENTO, senão a do endereço de quem
    // pede, senão a do portal dela (a última usada, ou a primeira ativa).
    // Nunca a unidade em que a ficha nasceu: a cliente é da REDE (auditoria
    // das regras, 18/11; H16), e o portal de qualquer unidade abre a ficha.
    const [ativas, rede] = await Promise.all([
      ler(admin.from('branches').select('id, slug, name').eq('tenant_id', ctx.tenantId!).eq('is_active', true)
        .order('name').order('id'), 'buscar as unidades da rede') as Promise<{ id: string; slug: string; name: string }[] | null>,
      ler(admin.from('tenants').select('name').eq('id', ctx.tenantId!).single(), 'buscar a rede'),
    ])
    const pedida = [doc.branch_id, ctx.branchId].find(id => id && (ativas ?? []).some(u => u.id === id)) ?? null
    const unidade = unidadeDoPortal(pedida ?? ((cliente.portal_ultima_unidade as string | null) ?? null), ativas ?? [])
    if (!unidade?.slug) return { error: 'Não encontrei a unidade do portal desta ficha.' }

    await notifyClient(admin, doc.client_id, {
      type:  'document_to_sign',
      title: 'Documento para assinar',
      body:  `${(unidade.name as string) || (rede?.name as string) || 'A equipe'} pediu a sua assinatura em um documento.`,
      data:  { link: `/${unidade.slug}/cliente/documentos/${doc.id}` },
    })
    await gravar(admin.from('issued_document_events').insert({
      issued_document_id: doc.id, tenant_id: ctx.tenantId!, kind: 'NOTIFICADO_PORTAL', actor_user_id: ctx.internalUserId ?? null,
    }), 'registrar o pedido no portal')
    // D21 da 31ª (AD-04): o pedido é o que alguém FAZ e entra na Auditoria. O
    // evento acima fica fora dela (andamento); a marca no documento — tabela
    // auditada — é a linha "pedido no portal". O pedido já aconteceu (a
    // cliente foi avisada): a marca que falha vai ao log e não o desfaz (AD-10).
    await tentar(admin.from('issued_documents').update({ pedido_no_portal_em: new Date().toISOString() })
      .eq('id', doc.id).eq('tenant_id', ctx.tenantId!), 'marcar o pedido no portal no documento')
    return { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

// ─── Link público (e o WhatsApp mínimo) ──────────────────────────────────────

export interface LinkDeAssinatura {
  url:       string
  expiraEm:  string
  /** Mensagem pronta para colar — genérica, como a do portal. */
  mensagem:  string
  /** `wa.me` com a mensagem; sem o número quando o cadastro não tem um válido. */
  whatsapp:  string
  /** O que o cliente vai confirmar ao abrir. */
  pede:      'CPF' | 'NASCIMENTO'
  /** DC3: os títulos que vão no link (todos os abertos prontos do momento). */
  documentos: string[]
  /** DC3: os do mesmo momento com "faltam dados" — não vão, e a tela diz o que falta. */
  fora:      { titulo: string; faltando: string[] }[]
}

/**
 * Gera o link público de assinatura: uso único, 7 dias, e o cliente confirma
 * o CPF (ou a data de nascimento) antes de ver o documento. Gerar de novo
 * revoga o anterior — o token não fica no banco, então não se "mostra de
 * novo".
 *
 * O WhatsApp é o mínimo: a mensagem pronta e o `wa.me`. Não depende de caixa
 * conectada, janela de 24h nem provedor — quem envia é a pessoa, do aparelho.
 */
/**
 * Cria o link (revogando o anterior) e monta a mensagem. Não exportada: quem
 * chama já conferiu o módulo, a rede e a unidade do documento.
 */
async function criarLink(ctx: TenantContext, doc: DocumentoAssinavel): Promise<{ error: string } | { link: LinkDeAssinatura }> {
  // DC3/AG1 (leva 2): o link é do MOMENTO — vai com todos os abertos prontos
  // do agendamento (ou do pacote, ou do plano); o de "faltam dados" fica fora.
  const { abertos, fora } = await documentosDoMomento(ctx.tenantId!, doc)
  if (!abertos.some(d => d.id === doc.id)) {
    if (fora.some(f => f.id === doc.id)) return { error: 'Faltam dados do cliente neste documento. Complete o cadastro antes de enviar o link.' }
    return { error: 'Este documento não está esperando assinatura.' }
  }

  const admin = createAdminClient()
  const cliente = await ler(admin.from('clients').select('name, document, birth_date, phone').eq('id', doc.client_id).single(), 'buscar o cliente')
  const temCpf = ((cliente?.document as string | null) ?? '').replace(/\D/g, '').length > 0
  if (!temCpf && !cliente?.birth_date) {
    // Sem nada para conferir, o link valeria para quem o tivesse na mão.
    return { error: 'O cadastro do cliente não tem CPF nem data de nascimento, e o link precisa de um dos dois para conferir quem abre. Complete o cadastro ou colha na tela.' }
  }

  const { token, hash } = novoToken()
  const expiraEm = new Date(Date.now() + VALIDADE_DO_LINK_DIAS * 86_400_000).toISOString()
  await gravar(admin.rpc('documentos_link_criar', {
    p_docs: abertos.map(d => d.id), p_tenant: ctx.tenantId!, p_token_hash: hash, p_expira: expiraEm, p_ator: ctx.internalUserId ?? null,
  }), 'gerar o link de assinatura')

  const [unidade, rede] = await Promise.all([
    doc.branch_id ? ler(admin.from('branches').select('name').eq('id', doc.branch_id).maybeSingle(), 'buscar a unidade') : Promise.resolve(null),
    ler(admin.from('tenants').select('name').eq('id', ctx.tenantId!).single(), 'buscar a rede'),
  ])
  const remetente = (unidade?.name as string) || (rede?.name as string) || 'a equipe'
  const url = `${origemPublicaDe(await headers())}/assinar/${token}`
  // Genérica de propósito: a prévia do WhatsApp aparece na tela de bloqueio.
  const mensagem = mensagemDoLink({
    nome: cliente?.name as string | null,
    pedido: `${remetente} pediu a sua assinatura em ${abertos.length === 1 ? 'um documento' : `${abertos.length} documentos`}.`,
    acao: 'Para ler e assinar', temCpf, dias: VALIDADE_DO_LINK_DIAS, url,
  })
  const numero = telefoneParaWhatsApp(cliente?.phone as string | null)
  const whatsapp = `https://wa.me/${numero ?? ''}?text=${encodeURIComponent(mensagem)}`

  revalidatePath('/admin/clients/[id]', 'page')
  revalidatePath('/[slug]/clients/[id]', 'page')
  return {
    link: {
      url, expiraEm, mensagem, whatsapp, pede: temCpf ? 'CPF' : 'NASCIMENTO',
      documentos: abertos.map(d => d.title), fora: fora.map(f => ({ titulo: f.titulo, faltando: f.faltando })),
    },
  }
}

export async function gerarLinkDeAssinatura(id: string): Promise<{ error?: string; link?: LinkDeAssinatura }> {
  try {
    const ctx = await getTenantContext()
    // O link é um jeito de colher: de quem está com a cliente na tela (a ficha,
    // o atendimento, a janela, o passo Documentação do checkout — A8 da 11ª).
    assertColheOsDocumentos(ctx)
    // Gerar revoga o link que o cliente já tem nas mãos.
    const travado = bloqueioDoSuporte(ctx, 'gerar link de assinatura')
    if (travado) return { error: travado }
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    return await criarLink(ctx, doc)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Manda o link pela conversa do cliente no inbox — só com a opção da REDE
 * ligada (Configurações → Documentos).
 *
 * - Gera um link NOVO a cada envio: o token não fica no banco, então não há
 *   como reenviar o anterior.
 * - Sai pela caixa DA CONVERSA (`pelaCaixaDaConversa`), nunca pelo número
 *   próprio de quem clicou: o cliente tem de receber do número que conhece,
 *   e é ali que a janela de 24h dele está aberta. A janela é conferida por
 *   `enviarNaConversa`, o mesmo caminho do inbox e das automações.
 * - Quem manda não precisa de `crm`: não lê nada da conversa, só recebe
 *   "enviado" ou o motivo. É a rede, ao ligar a opção, que autoriza quem colhe
 *   a assinatura a mandar ESTA mensagem por ali.
 * - Falhou (janela fechada, caixa desconectada): o link já nasceu, e volta
 *   junto com o motivo — a tela oferece copiar e o WhatsApp do aparelho.
 */
export async function enviarLinkPelaConversa(id: string): Promise<{ error?: string; link?: LinkDeAssinatura; enviado?: true }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const travado = bloqueioDoSuporte(ctx, 'mandar mensagem ao cliente')
    if (travado) return { error: travado }
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    if (!(await envioPelaConversaLigado(ctx.tenantId!))) {
      return { error: 'O envio pela conversa está desligado nesta rede. Quem administra liga em Configurações → Documentos.' }
    }
    // Antes de gerar: sem conversa, não se revoga à toa o link que já existe.
    const conversa = await conversaDoCliente(ctx.tenantId!, doc.client_id)
    if (!conversa) {
      return { error: 'Esta ficha não tem conversa aberta no WhatsApp da rede. Use "Enviar link" para copiar ou abrir no WhatsApp do aparelho.' }
    }

    const criado = await criarLink(ctx, doc)
    if ('error' in criado) return criado

    const r = await enviarNaConversa(ctx.tenantId!, conversa, criado.link.mensagem,
      { id: ctx.internalUserId ?? null, nome: ctx.userName || null }, { pelaCaixaDaConversa: true })
    if (!r.ok) {
      return { error: `Não foi pela conversa: ${r.error ?? 'falha no envio.'} O link foi gerado — copie ou abra no WhatsApp do aparelho.`, link: criado.link }
    }

    const admin = createAdminClient()
    await gravar(admin.from('issued_document_events').insert({
      issued_document_id: doc.id, tenant_id: ctx.tenantId!, kind: 'LINK_ENVIADO_CONVERSA',
      actor_user_id: ctx.internalUserId ?? null, channel: 'LINK', details: { conversa },
    }), 'registrar o envio pela conversa')
    // O mesmo fato que a resposta da equipe no inbox emite.
    await emitirEventoDeConversa(EVENTOS.CONVERSA_MENSAGEM_ENVIADA, conversa, ctx.tenantId!, {
      texto: criado.link.mensagem, mensagemId: r.mensagemId!, ctx,
    })
    return { link: criado.link, enviado: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** Revoga o link ativo do documento (mandado para a pessoa errada, por exemplo). */
export async function revogarLinkDeAssinatura(id: string): Promise<Resultado> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const admin = createAdminClient()
    await gravar(admin.rpc('documento_link_criar', {
      p_doc: doc.id, p_tenant: ctx.tenantId!, p_token_hash: null, p_expira: null, p_ator: ctx.internalUserId ?? null,
    }), 'revogar o link de assinatura')
    revalidatePath('/admin/clients/[id]', 'page')
    revalidatePath('/[slug]/clients/[id]', 'page')
    return {}
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

// ─── Dispensar e montar de novo ──────────────────────────────────────────────

/**
 * Dispensar cumpre a exigência sem assinatura, com motivo registrado. É a saída
 * para um modelo mal configurado não travar a agenda da rede — e é de quem
 * responde pelos modelos (os Modelos de documento em Gerenciar; o Heitor,
 * 2026-11-16: o "excluir" da permissão): quem só colhe não tira a exigência.
 */
export async function dispensarDocumento(id: string, motivo: string): Promise<Resultado> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'documents', 'MANAGE')
    const travado = bloqueioDoSuporte(ctx, 'dispensar documento')
    if (travado) return { error: travado }
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const admin = createAdminClient()
    await gravar(admin.rpc('documento_dispensar', {
      p_doc: doc.id, p_tenant: ctx.tenantId!, p_motivo: (motivo ?? '').slice(0, 500), p_ator: ctx.internalUserId ?? null,
    }), 'dispensar o documento')
    revalidatePath('/admin/clients/[id]', 'page')
    revalidatePath('/[slug]/clients/[id]', 'page')
    return {}
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** Monta o texto de novo — depois de completar o cadastro do cliente. */
export async function montarDocumentoDeNovo(id: string): Promise<Resultado & { faltando?: number }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const novo = await garantirRenderizado(ctx.tenantId!, doc.id, { forcar: true })
    return { faltando: novo?.status === 'INCOMPLETO' ? 1 : 0 }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * D2 da 49ª (DA-07: "quem a quer no documento pendente o substitui"): o
 * documento que espera a assinatura passa para a versão atual do modelo. O de
 * antes fica SUBSTITUIDO, com o link revogado, e o novo nasce na versão nova,
 * com o mesmo pagamento combinado (`documento_substituir_pela_versao_nova`).
 * É um jeito de colher, como montar de novo: quem colhe substitui (decisão do
 * Claude, 29/11, pela regra de 16/11 — colher não pede o módulo).
 */
export async function substituirPelaVersaoNova(id: string): Promise<Resultado & { novoId?: string }> {
  try {
    const ctx = await getTenantContext()
    assertColheOsDocumentos(ctx)
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const admin = createAdminClient()
    const novoId = await gravar(admin.rpc('documento_substituir_pela_versao_nova', {
      p_doc: doc.id, p_tenant: ctx.tenantId!, p_ator: ctx.internalUserId ?? null,
    }), 'substituir o documento pela versão nova') as unknown as string
    // A substituição já valeu: se a montagem falhar aqui, a próxima tela monta o novo (toda tela chama garantirRenderizado).
    await garantirRenderizado(ctx.tenantId!, novoId).catch(() => null)
    revalidatePath('/admin/clients/[id]', 'page')
    revalidatePath('/[slug]/clients/[id]', 'page')
    return { novoId }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

// ─── A trilha de um documento (a tela de Documentos) ─────────────────────────

export interface TrilhaDoDocumento {
  titulo:     string
  eventos:    { quando: string; rotulo: string; quem: string | null }[]
  assinatura: { nome: string; canal: string; identidade: string; em: string } | null
  codigo:     string | null
}

/**
 * Cada passo do documento, do mais antigo ao mais novo: emitido, montado,
 * link gerado ou revogado, pedido no portal, identidade conferida, assinado,
 * PDF. Só leitura, de quem vê a cliente (`veOsDocumentos`), da rede e da unidade ao alcance. O CPF
 * de quem assinou não sai daqui.
 */
export async function trilhaDoDocumento(id: string): Promise<{ trilha?: TrilhaDoDocumento; error?: string }> {
  try {
    const ctx = await getTenantContext()
    if (!veOsDocumentos(ctx)) throw semAcesso()
    const doc = await documentoAoAlcance(ctx, id)
    if (!doc) return { error: 'Documento não encontrado.' }
    const admin = createAdminClient()
    const [linha, eventos, assinaturas] = await Promise.all([
      ler(admin.from('issued_documents').select('title, verification_code').eq('id', doc.id).single(), 'buscar o documento'),
      ler(admin.from('issued_document_events').select('kind, details, actor_user_id, actor_is_client, created_at')
        .eq('issued_document_id', doc.id).order('created_at').order('id').limit(200), 'buscar a trilha do documento'),
      ler(admin.from('document_signatures').select('signer_name, channel, identity_method, signed_at')
        .eq('issued_document_id', doc.id).order('signed_at', { ascending: false }).limit(1), 'buscar a assinatura'),
    ])
    const atores = [...new Set((eventos ?? []).map(e => e.actor_user_id as string | null).filter((x): x is string => !!x))]
    const nomes = atores.length
      ? new Map(((await ler(admin.from('users').select('id, name').eq('tenant_id', ctx.tenantId!).in('id', atores), 'buscar quem agiu')) ?? [])
          .map(u => [u.id as string, u.name as string]))
      : new Map<string, string>()
    const IDENTIDADE: Record<string, string> = {
      PRESENCIAL: 'documento conferido pela equipe', SESSAO_PORTAL: 'sessão do cliente no portal',
      CPF: 'CPF informado pelo cliente', NASCIMENTO: 'data de nascimento informada', LEGADO: 'assinatura anterior aos modelos',
    }
    const a = assinaturas?.[0]
    return {
      trilha: {
        titulo: linha!.title as string,
        codigo: (linha!.verification_code as string | null) ?? null,
        eventos: (eventos ?? []).map(e => ({
          quando: e.created_at as string,
          // A4 da 49ª (DD-02): o passo "faltam dados" diz o que faltava.
          rotulo: rotuloDoEventoDaTrilha(e.kind as string, e.details),
          quem:   e.actor_is_client ? 'Cliente' : e.actor_user_id ? nomes.get(e.actor_user_id as string) ?? null : null,
        })),
        assinatura: a ? {
          nome: a.signer_name as string, canal: ROTULO_DO_CANAL[a.channel as string] ?? (a.channel as string),
          identidade: IDENTIDADE[a.identity_method as string] ?? (a.identity_method as string), em: a.signed_at as string,
        } : null,
      },
    }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

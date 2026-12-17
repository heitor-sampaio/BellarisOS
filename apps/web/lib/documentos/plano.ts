import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, tentar } from '@/lib/db'
import { redeTemRecurso } from '@estetica-os/nucleo/lib/planos/da-rede'
import { pagamentoNormalizado, mesmoPagamento, frasesDoPagamento, pagamentoDoRetrato, descontoDoRetrato, type PagamentoDoPlano, type FidelidadeDoContrato } from '@/lib/checkout/pagamento'
import { garantirRenderizado, COLUNAS_DO_DOCUMENTO, type DocumentoEmitido } from './renderizar'
import { documentoDaCliente, type DadosDoDocumento } from './valores'

/**
 * Os documentos do plano: um termo por procedimento distinto (e os outros
 * documentos), que nascem ao salvar o plano (DC4), e o contrato de plano da
 * rede (§9.4.1), que nasce no PDV depois de escolhido o pagamento — ele o
 * cita. A regra do "não recebe sem o contrato assinado" é conferida aqui,
 * ANTES do primeiro lançamento de dinheiro. O gatilho no plano é a segunda linha.
 */

type Contrato = Pick<DocumentoEmitido, 'id' | 'title' | 'template_version_id'> & { payment_snapshot: unknown }

/**
 * Os contratos ASSINADOS cujo texto cita o pagamento (`uses_payment`): os do
 * plano (o contrato de plano, sem atendimento) ou os do atendimento (o contrato
 * do procedimento, o mais novo primeiro). Uma leitura só para o checkout do
 * plano e o receber da comanda no PDV (`lib/pdv/contrato-do-atendimento.ts`).
 */
export async function contratosAssinadosComPagamento(
  tenantId: string, de: { planoId: string } | { atendimentoId: string },
): Promise<Contrato[]> {
  const admin = createAdminClient()
  const base = admin.from('issued_documents')
    .select('id, title, template_version_id, payment_snapshot')
    .eq('tenant_id', tenantId).eq('status', 'ASSINADO')
  const assinados = 'planoId' in de
    ? await ler(base.eq('treatment_plan_id', de.planoId).is('appointment_id', null)
      .eq('kind', 'CONTRATO_PLANO'), 'buscar o contrato assinado do plano')
    : await ler(base.eq('appointment_id', de.atendimentoId).eq('kind', 'CONTRATO')
      .not('payment_snapshot', 'is', null).order('created_at', { ascending: false }), 'buscar o contrato assinado do atendimento')
  const versoes = [...new Set((assinados ?? []).map(d => d.template_version_id as string | null).filter((x): x is string => !!x))]
  if (!versoes.length) return []
  const comPagamento = await ler(admin.from('document_template_versions')
    .select('id').in('id', versoes).eq('uses_payment', true), 'conferir quais contratos citam o pagamento')
  const citam = new Set((comPagamento ?? []).map(v => v.id as string))
  return ((assinados ?? []) as Contrato[]).filter(d => d.template_version_id && citam.has(d.template_version_id))
}

/**
 * O contrato assinado que o pagamento escolhido SUBSTITUIRIA (A45 da 5ª
 * simulação: virava SUBSTITUIDO sem aviso, e quem operava só via "Colher
 * assinatura" de novo). O checkout pergunta antes; sem a confirmação, nada se
 * troca. Devolve o título e o pagamento assinado, por extenso — e o combinado
 * em si, para o "Manter o pagamento combinado" voltar a tela a ele (A5 da 54ª).
 */
export async function contratoQueSeriaSubstituido(
  tenantId: string, planId: string, pagamento: PagamentoDoPlano | null, desconto = 0,
  /** R97: o voucher e os pontos do recebimento, parte do combinado. */
  fidelidade: FidelidadeDoContrato | null = null,
): Promise<{ titulo: string; pagamento: string; combinado: { pagamento: PagamentoDoPlano | null; desconto: number } } | null> {
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return null
  const normalizado = pagamentoNormalizado(pagamento, desconto, fidelidade)
  const c = (await contratosAssinadosComPagamento(tenantId, { planoId: planId })).find(x => !mesmoPagamento(x.payment_snapshot, normalizado))
  if (!c) return null
  const assinado = pagamentoDoRetrato(c.payment_snapshot)
  const descontoAssinado = descontoDoRetrato(c.payment_snapshot)
  return {
    titulo: c.title, pagamento: frasesDoPagamento(assinado, descontoAssinado),
    combinado: { pagamento: assinado, desconto: descontoAssinado },
  }
}

/**
 * O contrato de plano JÁ ASSINADO e o pagamento que ele diz (A36 da 9ª
 * simulação): reabrir o checkout zerava o pagamento na tela ("Receber no
 * atendimento") e mantinha o "Assinado". O checkout parte dele e diz que mudar
 * as condições pede um contrato novo. Nulo: nenhum assinado que cite o pagamento.
 */
export async function contratoAssinadoDoPlano(
  tenantId: string, planId: string,
): Promise<{ titulo: string; pagamento: PagamentoDoPlano | null; desconto: number; frase: string } | null> {
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return null
  const c = (await contratosAssinadosComPagamento(tenantId, { planoId: planId }))[0]
  if (!c) return null
  const pagamento = pagamentoDoRetrato(c.payment_snapshot)
  const desconto = descontoDoRetrato(c.payment_snapshot)
  return { titulo: c.title, pagamento, desconto, frase: frasesDoPagamento(pagamento, desconto) }
}

/**
 * O contrato de plano emitido e AINDA NÃO assinado, e o pagamento que ele cita
 * (o Heitor, 17/12, fora da lista: "Corrigir" — reabrir o Pagamento do plano
 * voltava sem a forma escolhida, com o contrato esperando a assinatura). O
 * checkout parte dele, como parte do assinado (A36 da 9ª). Nulo: nenhum em
 * aberto com o pagamento guardado.
 */
export async function contratoEmAbertoDoPlano(
  tenantId: string, planId: string,
): Promise<{ pagamento: PagamentoDoPlano | null; desconto: number } | null> {
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return null
  const aberto = await ler(createAdminClient().from('issued_documents').select('payment_snapshot')
    .eq('tenant_id', tenantId).eq('treatment_plan_id', planId).is('appointment_id', null)
    .eq('kind', 'CONTRATO_PLANO').in('status', ['A_GERAR', 'INCOMPLETO', 'PENDENTE'])
    .not('payment_snapshot', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  'buscar o contrato do plano em aberto') as { payment_snapshot: unknown } | null
  if (!aberto) return null
  return { pagamento: pagamentoDoRetrato(aberto.payment_snapshot), desconto: descontoDoRetrato(aberto.payment_snapshot) }
}

/**
 * A35 da 9ª: o contrato do plano vai sem o documento da cliente? A rede tem um
 * contrato de plano ativo e a ficha não tem CPF, passaporte nem RNE. Só aviso
 * (princípio 2; cli-09, o Heitor, 2026-11-02: "contrato sem documento da
 * cliente vale menos") — o contrato padrão não trava por ele, e a rede decide.
 */
export async function contratoSemDocumentoDaCliente(
  tenantId: string, cliente: Pick<DadosDoDocumento['cliente'], 'document' | 'documento_tipo' | 'documento_numero' | 'birth_date' | 'responsavel_nome' | 'responsavel_cpf'> | null,
): Promise<boolean> {
  // O documento que o contrato vai citar: da menor com responsável, o CPF dele (o Heitor, 17/12, fora da lista).
  if (!cliente || documentoDaCliente(cliente, new Date()).cpf || cliente.documento_numero?.trim()) return false
  return redeTemContratoDePlano(tenantId)
}

/** A rede emite contrato de plano no PDV: tem os documentos no plano e um contrato de plano ativo. */
export async function redeTemContratoDePlano(tenantId: string): Promise<boolean> {
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return false
  const contrato = await ler(createAdminClient().from('document_templates').select('id')
    .eq('tenant_id', tenantId).eq('kind', 'CONTRATO_PLANO').eq('is_active', true).limit(1), 'conferir o contrato de plano da rede')
  return (contrato ?? []).length > 0
}

/**
 * Os documentos do plano nascem na CRIAÇÃO (DC4, o Heitor, 2026-11-13:
 * "concordo" — "o do pacote e o do plano, na venda/na criação"; "os documentos
 * nascem na criação e se assinam de uma vez"): os termos e os outros documentos
 * puxados dos procedimentos (o contrato de plano não: ele nasce no PDV, com a
 * forma — PT1c). O plano grava sozinho a cada mudança (R78), e a emissão sai no
 * ponto final da edição, não a cada gravação automática (decisão do Claude,
 * 02/12, revisão da R78): ao sair do editor (`encerrarEdicaoDoPlano`), no
 * "Cliente vai pensar", no gerar da avaliação, no ligar a cliente, no
 * Excluir/Incluir de novo e no aceite (o banco). O banco cancela o aberto que
 * saiu do plano e emite o que entrou (`documentos_emitir_do_plano`); plano sem
 * cliente, ou fechado, não emite. O plano já está salvo: falhar aqui não o
 * desfaz — o aceite emite de novo (`documentos_bloqueiam_plano`).
 */
export async function emitirDocumentosDoPlano(tenantId: string, planId: string): Promise<void> {
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return
  await tentar(createAdminClient().rpc('documentos_emitir_do_plano', { p_plano: planId, p_com_contrato: false }),
    'emitir os documentos do plano salvo')
}

/**
 * Emite o que falta, troca o contrato já assinado com OUTRO pagamento (ele
 * fica substituído, com a assinatura, como prova) e monta o texto com o
 * pagamento escolhido. Devolve os documentos do plano.
 */
export async function prepararDocumentosDoPlano(
  tenantId: string, planId: string, pagamento: PagamentoDoPlano | null, ator: string | null,
  /** O desconto do checkout, em reais — parte do combinado que o contrato cita. */
  desconto = 0,
  /** R97: o voucher e os pontos do recebimento, que o contrato cita. */
  fidelidade: FidelidadeDoContrato | null = null,
): Promise<DocumentoEmitido[]> {
  // Termos e contratos fora do plano da rede: o fechamento segue sem documento.
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return []
  const admin = createAdminClient()
  await gravar(admin.rpc('documentos_emitir_do_plano', { p_plano: planId }), 'emitir os documentos do plano')

  const normalizado = pagamentoNormalizado(pagamento, desconto, fidelidade)
  for (const c of await contratosAssinadosComPagamento(tenantId, { planoId: planId })) {
    if (!mesmoPagamento(c.payment_snapshot, normalizado)) {
      await gravar(admin.rpc('documento_substituir', { p_doc: c.id, p_tenant: tenantId, p_ator: ator }),
        'substituir o contrato assinado com outro pagamento')
    }
  }

  const docs = await ler(admin.from('issued_documents').select(COLUNAS_DO_DOCUMENTO)
    .eq('tenant_id', tenantId).eq('treatment_plan_id', planId).is('appointment_id', null)
    .not('status', 'in', '(CANCELADO,SUBSTITUIDO)')
    .order('kind').order('title'), 'listar os documentos do plano')

  const abertos = ['A_GERAR', 'INCOMPLETO', 'PENDENTE']
  return Promise.all(((docs ?? []) as unknown as DocumentoEmitido[]).map(async d =>
    abertos.includes(d.status)
      ? (await garantirRenderizado(tenantId, d.id, { forcar: true, pagamento: { valor: pagamento, desconto, fidelidade } })) ?? d
      : d,
  ))
}

/**
 * A recusa do checkout, ou null. Emite antes de conferir: quem chama a action
 * direto, sem ter passado pela documentação, não escapa por "ainda não havia
 * documento".
 */
export async function recusaDosDocumentosDoPlano(
  tenantId: string, planId: string, pagamento: PagamentoDoPlano | null, desconto = 0,
  /** R97: o voucher e os pontos do recebimento: o contrato assinado os cita. */
  fidelidade: FidelidadeDoContrato | null = null,
): Promise<string | null> {
  // Sem o módulo, ninguém assinaria nem dispensaria: não trava o checkout.
  if (!(await redeTemRecurso(tenantId, 'documentos'))) return null
  const admin = createAdminClient()
  await gravar(admin.rpc('documentos_emitir_do_plano', { p_plano: planId }), 'emitir os documentos do plano')
  const pendentes = await ler(admin.rpc('documentos_pendentes_do_plano', { p_plano: planId }), 'conferir os documentos do plano')
  // PT1c (o Heitor, 13/11: "primeiro colhe assinatura, depois paga"): o que
  // segura o dinheiro é o contrato de plano (assinado ou dispensado); os
  // termos se assinam quando a cliente quiser.
  const travam = ((pendentes ?? []) as { title: string; kind: string }[]).filter(p => p.kind === 'CONTRATO_PLANO')
  if (travam.length) return `Falta assinar: ${travam.map(t => t.title).join(', ')}.`

  const normalizado = pagamentoNormalizado(pagamento, desconto, fidelidade)
  const divergente = (await contratosAssinadosComPagamento(tenantId, { planoId: planId }))
    .find(c => !mesmoPagamento(c.payment_snapshot, normalizado))
  if (divergente) {
    return 'A forma de pagamento ou o desconto são diferentes dos do contrato assinado. Volte à documentação para o cliente assinar o contrato com o pagamento de agora.'
  }
  return null
}

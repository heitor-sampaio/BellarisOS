import 'server-only'
import { concordarComOGenero, type SexoDaFicha } from '@/lib/documentos/concordancia'
import { createHash } from 'node:crypto'
import { itensDoPlanoNoDocumento } from '@/lib/documentos/itens-do-plano'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { interpolar, formaCanonica, textoDoDocumento, type DocumentoDoModelo } from './arvore'
import { converterDocumentoDoEditor } from './editor/converter'
import { marcacaoParaEditor } from './editor/da-marcacao'
import { variavelObrigatoria } from './variaveis'
import type { TipoDeDocumento } from './situacao'
import { valoresDoDocumento, validadeDoPacote, type DadosDoDocumento } from './valores'
import { fusoValido } from '@/lib/unidades/fuso'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { gerarCodigoDeVerificacao } from './codigo'
import { montagemMudou } from './montagem-mudou'
import {
  valoresDoPagamento, pagamentoNormalizado, pagamentoDoRetrato, descontoDoRetrato, fidelidadeDoRetrato,
  type PagamentoDoPlano, type FidelidadeDoContrato,
} from '@/lib/checkout/pagamento'

/**
 * Monta o texto de um documento emitido e grava.
 *
 * O gatilho do agendamento só cria a linha (A_GERAR): ele não sabe pôr ponto
 * em CPF nem escrever a data por extenso. Toda tela que MOSTRA um documento
 * chama `garantirRenderizado` antes — a ficha, a sessão, a tela de assinar.
 *
 * Enquanto não é assinado, o documento pode ser montado de novo (o cadastro do
 * cliente foi completado, virou o dia): o hash conferido na assinatura garante
 * que foi assinado exatamente o que foi mostrado.
 */

export type StatusDoDocumento = 'A_GERAR' | 'INCOMPLETO' | 'PENDENTE' | 'ASSINADO' | 'DISPENSADO' | 'CANCELADO' | 'SUBSTITUIDO'

export interface DocumentoEmitido {
  id:                  string
  tenant_id:           string
  branch_id:           string | null
  client_id:           string
  template_id:         string | null
  template_version_id: string | null
  appointment_id:      string | null
  treatment_plan_id:   string | null
  /** O pacote vendido (PC2, leva 2): os documentos da venda do pacote. */
  client_package_id:   string | null
  /**
   * O pacote do CATÁLOGO do contrato colhido antes da venda (PC2, auditoria de
   * 2026-11-18): o pacote vendido ainda não existe; a venda o adota.
   */
  service_package_id?: string | null
  procedure_id:        string | null
  kind:                TipoDeDocumento
  source:              'EDITOR' | 'ARQUIVO'
  title:               string
  moment:              string
  enforcement:         'BLOQUEIA' | 'AVISA'
  status:              StatusDoDocumento
  content:             string | null
  content_sha256:      string | null
  missing_fields:      string[]
  verification_code:   string | null
  signed_at:           string | null
  closed_reason:       string | null
  payment_snapshot:    unknown
  created_at:          string
  /**
   * D6 da 12ª: as variáveis OPCIONAIS que saíram vazias nesta montagem. Não se
   * grava — só vem no documento que `garantirRenderizado` acabou de montar.
   */
  vazias?:             string[]
}

export const COLUNAS_DO_DOCUMENTO =
  'id, tenant_id, branch_id, client_id, template_id, template_version_id, appointment_id, treatment_plan_id, client_package_id, service_package_id, procedure_id, ' +
  'kind, source, title, moment, enforcement, status, content, content_sha256, missing_fields, ' +
  'verification_code, signed_at, closed_reason, payment_snapshot, created_at'

const ABERTOS: StatusDoDocumento[] = ['A_GERAR', 'INCOMPLETO', 'PENDENTE']

export function sha256(texto: string | Buffer): string {
  return createHash('sha256').update(texto).digest('hex')
}

/**
 * O que um documento do FECHAMENTO do plano acrescenta: os procedimentos, as
 * sessões, o total — e, no termo, quais procedimentos do plano usam este termo.
 */
async function dadosDoPlano(doc: DocumentoEmitido, desconto: number) {
  const admin = createAdminClient()
  const sessoes = await ler(admin.from('treatment_plan_sessions')
    .select('id, sort_order, treatment_plan_session_procedures(price, preco_tabela, procedure_id, sort_order, procedures(name, consent_template_id))')
    .eq('plan_id', doc.treatment_plan_id!).order('sort_order'), 'buscar as sessões do plano')
  type Linha = { price: number | string; preco_tabela: number | string | null; procedure_id: string; sort_order: number | null; procedures: { name: string; consent_template_id: string | null } | null }
  // D2 da 67ª (DP-07, VD-10): cada linha pelo preço VENDIDO, o líquido rateado
  // pela tabela (`preco_tabela`, o de antes do desconto; antes do checkout é o
  // próprio `price`), na ordem do plano. As linhas somam o total do contrato.
  const linhas = ((sessoes ?? []) as unknown as { treatment_plan_session_procedures: Linha[] }[])
    .flatMap(s => [...(s.treatment_plan_session_procedures ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)))
    .map(sp => ({
      procedimentoId: sp.procedure_id, nome: sp.procedures?.name ?? 'Procedimento',
      termo: sp.procedures?.consent_template_id ?? null, tabela: Number(sp.preco_tabela ?? sp.price) || 0,
    }))
  const { itens, subtotal, total } = itensDoPlanoNoDocumento(linhas, desconto)
  return {
    plano: { itens: itens.map(i => ({ nome: i.nome, sessoes: i.sessoes, valor: i.valor })), total, sessoes: (sessoes ?? []).length },
    subtotal,
    procedimentosDoTermo: doc.kind === 'TERMO' ? itens.filter(i => i.termo === doc.template_id).map(i => i.nome) : null,
  }
}

/**
 * O que um documento da VENDA de um pacote acrescenta (PC2, leva 2): o pacote
 * como foi vendido — as sessões que nasceram na venda (não o catálogo de
 * hoje), a validade, o preço antes do desconto e a responsável, se houver —
 * e, no termo, os procedimentos do pacote que usam este termo.
 */
async function dadosDoPacote(doc: DocumentoEmitido, fuso: string) {
  if (!doc.client_package_id && doc.service_package_id) return dadosDoPacoteAVender(doc, fuso)
  const admin = createAdminClient()
  const [vendido, sessoes] = await Promise.all([
    ler(admin.from('client_packages')
      .select('price, preco_tabela, desconto, expires_at, responsavel_id, service_packages(name, validity_days)')
      .eq('id', doc.client_package_id!).maybeSingle(), 'buscar o pacote vendido do documento'),
    ler(admin.from('package_sessions')
      .select('procedure_id, procedures(name, consent_template_id, outros_documentos)')
      .eq('client_package_id', doc.client_package_id!).order('session_number'), 'buscar as sessões do pacote do documento'),
  ])
  type Sessao = { procedure_id: string | null; procedures: { name: string; consent_template_id: string | null; outros_documentos: string[] | null } | null }
  const porProcedimento = new Map<string, { nome: string; sessoes: number; usa: boolean }>()
  for (const s of (sessoes ?? []) as unknown as Sessao[]) {
    const chave = s.procedure_id ?? 'sem'
    const atual = porProcedimento.get(chave) ?? {
      nome: s.procedures?.name ?? 'Procedimento', sessoes: 0,
      usa: !!doc.template_id && (s.procedures?.consent_template_id === doc.template_id || (s.procedures?.outros_documentos ?? []).includes(doc.template_id)),
    }
    atual.sessoes += 1
    porProcedimento.set(chave, atual)
  }
  const itens = [...porProcedimento.values()]
  const catalogo = (vendido?.service_packages as unknown as { name: string; validity_days: number | null } | null) ?? null
  // O preço de ANTES do desconto: o desconto entra uma vez só, pelo combinado do pagamento.
  const subtotal = Number(vendido?.preco_tabela ?? vendido?.price ?? 0) || 0
  return {
    subtotal,
    responsavelId: (vendido?.responsavel_id as string | null | undefined) ?? null,
    pacote: {
      nome: catalogo?.name ?? 'Pacote',
      itens: itens.map(i => ({ nome: i.nome, sessoes: i.sessoes })),
      sessoes: itens.reduce((t, i) => t + i.sessoes, 0),
      validade: validadeDoPacote(catalogo?.validity_days ?? null, (vendido?.expires_at as string | null) ?? null, fuso),
      total: subtotal,
    },
    procedimentosDoTermo: doc.kind === 'TERMO' || doc.kind === 'DOCUMENTO' ? itens.filter(i => i.usa).map(i => i.nome) : null,
  }
}

/**
 * O contrato colhido ANTES da venda (PC2, auditoria de 2026-11-18: "primeiro
 * colhe assinatura, depois paga"): o pacote vendido ainda não existe — os
 * dados saem do catálogo (o nome, o preço da tabela, os itens e a validade,
 * contada a partir de hoje). Ninguém atende ainda: a profissional sai vazia.
 */
async function dadosDoPacoteAVender(doc: DocumentoEmitido, fuso: string) {
  const admin = createAdminClient()
  const [pacote, itens] = await Promise.all([
    ler(admin.from('service_packages').select('name, price, validity_days')
      .eq('id', doc.service_package_id!).eq('tenant_id', doc.tenant_id).maybeSingle(), 'buscar o pacote do contrato'),
    ler(admin.from('service_package_items').select('quantity, sort_order, procedures(name)')
      .eq('tenant_id', doc.tenant_id).eq('package_id', doc.service_package_id!).order('sort_order'), 'buscar os itens do pacote do contrato'),
  ])
  type Item = { quantity: number; procedures: { name: string } | null }
  const linhas = ((itens ?? []) as unknown as Item[]).map(i => ({ nome: i.procedures?.name ?? 'Procedimento', sessoes: Number(i.quantity) || 0 }))
  const dias = (pacote?.validity_days as number | null | undefined) ?? null
  const expira = dias ? new Date(Date.now() + dias * 86_400_000).toISOString() : null
  const subtotal = Number(pacote?.price ?? 0) || 0
  return {
    subtotal,
    responsavelId: null as string | null,
    pacote: {
      nome: (pacote?.name as string | undefined) ?? 'Pacote',
      itens: linhas,
      sessoes: linhas.reduce((t, i) => t + i.sessoes, 0),
      validade: validadeDoPacote(dias, expira, fuso),
      total: subtotal,
    },
    procedimentosDoTermo: null as string[] | null,
  }
}

/** Tudo que as variáveis de um documento podem pedir. `desconto` em reais. */
async function dadosDoDocumento(
  doc: DocumentoEmitido, pagamento: PagamentoDoPlano | null, definido: boolean, desconto: number,
  /** R97: o voucher e os pontos da venda, que o contrato cita na forma de pagamento. */
  fidelidade: FidelidadeDoContrato | null = null,
): Promise<DadosDoDocumento> {
  const admin = createAdminClient()
  const [cliente, rede, unidade, procedimento, agendamento] = await Promise.all([
    ler(admin.from('clients')
      .select('name, document, documento_tipo, documento_numero, birth_date, phone, email, zip_code, address, address_number, address_complement, neighborhood, city, state, gender, responsavel_nome, responsavel_cpf, responsavel_parentesco, responsavel_telefone')
      .eq('id', doc.client_id).eq('tenant_id', doc.tenant_id).single(), 'buscar o cliente do documento'),
    ler(admin.from('tenants').select('name, document, phone, email').eq('id', doc.tenant_id).single(), 'buscar a rede do documento'),
    doc.branch_id
      ? ler(admin.from('branches').select('name, document, address, city, state, phone, fuso')
          .eq('id', doc.branch_id).eq('tenant_id', doc.tenant_id).maybeSingle(), 'buscar a unidade do documento')
      : Promise.resolve(null),
    doc.procedure_id
      ? ler(admin.from('procedures').select('name').eq('id', doc.procedure_id).maybeSingle(), 'buscar o procedimento do documento')
      : Promise.resolve(null),
    doc.appointment_id
      ? ler(admin.from('appointments').select('scheduled_at, price, professional_id')
          .eq('id', doc.appointment_id).maybeSingle(), 'buscar o agendamento do documento')
      : Promise.resolve(null),
  ])
  let profissional: string | null = null
  let profissionalRegistro: string | null = null
  // A5 da 11ª: no termo do plano (sem agendamento), a profissional é a do plano.
  let profissionalId = (agendamento?.professional_id as string | null | undefined) ?? null
  if (!profissionalId && doc.treatment_plan_id && !doc.appointment_id) {
    const plano = await ler(admin.from('treatment_plans').select('professional_id')
      .eq('id', doc.treatment_plan_id).maybeSingle(), 'buscar a profissional do plano do documento')
    profissionalId = (plano?.professional_id as string | null) ?? null
  }
  // F62: no relógio da unidade do documento; sem unidade, o comum da rede.
  const fuso = unidade ? fusoValido((unidade as { fuso?: string | null }).fuso) : await fusoDaRede(doc.tenant_id)
  // PC2: no documento da venda do pacote, quem atende é a responsável da venda (se houver).
  const doPacote = (doc.client_package_id || doc.service_package_id) && !doc.appointment_id ? await dadosDoPacote(doc, fuso) : null
  if (!profissionalId && doPacote) profissionalId = doPacote.responsavelId
  if (profissionalId) {
    const u = await ler(admin.from('users').select('name, registro_conselho').eq('id', profissionalId).eq('tenant_id', doc.tenant_id).maybeSingle(), 'buscar o profissional')
    profissional = (u?.name as string) ?? null
    profissionalRegistro = (u?.registro_conselho as string | null) ?? null
  }
  // O total do plano é o que o cliente paga: o subtotal menos o desconto (as linhas já vendidas).
  const doPlanoComSubtotal = doc.treatment_plan_id && !doc.appointment_id ? await dadosDoPlano(doc, desconto) : null
  const subtotal = doPlanoComSubtotal?.subtotal ?? 0
  const doPlano = doPlanoComSubtotal ? { plano: doPlanoComSubtotal.plano, procedimentosDoTermo: doPlanoComSubtotal.procedimentosDoTermo } : null
  // O total do pacote é o que o cliente paga: o preço de tabela menos o desconto.
  if (doPacote) doPacote.pacote.total = Math.round((doPacote.subtotal - Math.min(desconto, doPacote.subtotal)) * 100) / 100
  return {
    ...(doPlano ?? {}),
    ...(doPacote ? { pacote: doPacote.pacote, procedimentosDoTermo: doPacote.procedimentosDoTermo } : {}),
    pagamento:    doPlano && doc.kind === 'CONTRATO_PLANO'
      ? valoresDoPagamento(pagamento, subtotal, desconto, fidelidade)
      // O contrato de pacote: o pagamento da venda (PC2), sobre o preço de tabela.
      : doPacote && doc.kind === 'CONTRATO_PACOTE'
        ? (definido ? valoresDoPagamento(pagamento, doPacote.subtotal, desconto, fidelidade) : {})
      // Contrato do procedimento: sobre o valor do atendimento, e só depois de
      // a recepção definir. Sem isso as variáveis ficam vazias — e a
      // obrigatória (`pagamento.forma`) deixa o documento INCOMPLETO.
      : doc.kind === 'CONTRATO' && agendamento
        ? (definido ? valoresDoPagamento(pagamento, Number(agendamento.price), desconto, fidelidade) : {})
        : null,
    agora:        new Date(),
    fuso,
    cliente:      cliente as DadosDoDocumento['cliente'],
    rede:         rede as DadosDoDocumento['rede'],
    unidade:      (unidade as DadosDoDocumento['unidade']) ?? null,
    procedimento: (procedimento as DadosDoDocumento['procedimento']) ?? null,
    agendamento:  agendamento
      ? { scheduled_at: agendamento.scheduled_at as string, price: agendamento.price as number, profissional }
      : null,
    profissional,
    profissionalRegistro,
  }
}

/**
 * ⚠️ Com `abortSignal` de propósito: dentro de uma renderização o React
 * MEMORIZA `fetch` GET idênticos. A releitura depois de montar o documento é a
 * mesma URL da leitura de antes — sem o sinal, ela devolvia a resposta velha
 * (A_GERAR, sem texto) e a tela de assinar abria vazia. Fetch com sinal não é
 * memorizado.
 */
async function lerDocumento(tenantId: string, docId: string): Promise<DocumentoEmitido | null> {
  const admin = createAdminClient()
  const linha = await ler(admin.from('issued_documents').select(COLUNAS_DO_DOCUMENTO)
    .eq('id', docId).eq('tenant_id', tenantId).abortSignal(new AbortController().signal).maybeSingle(), 'buscar o documento')
  return (linha as unknown as DocumentoEmitido | null) ?? null
}

/**
 * Garante que o documento tem o texto montado. `forcar` monta de novo mesmo o
 * que já está PENDENTE — é o que a tela de assinar faz, para o cliente assinar
 * com os dados de agora.
 */
export async function garantirRenderizado(
  tenantId: string, docId: string,
  opcoes: {
    forcar?: boolean
    /** O pagamento escolhido no checkout (e o desconto, em reais). Sem ele, vale o retrato já guardado. */
    pagamento?: { valor: PagamentoDoPlano | null; desconto?: number; fidelidade?: FidelidadeDoContrato | null }
  } = {},
): Promise<DocumentoEmitido | null> {
  const doc = await lerDocumento(tenantId, docId)
  if (!doc || !ABERTOS.includes(doc.status)) return doc
  if (doc.status === 'PENDENTE' && !opcoes.forcar) return doc
  if (!doc.template_version_id) return doc

  const admin = createAdminClient()
  const versao = await ler(admin.from('document_template_versions')
    .select('source, body_markup, body_doc, file_sha256, file_name')
    .eq('id', doc.template_version_id).eq('tenant_id', tenantId).single(), 'buscar a versão do modelo')
  if (!versao) return doc

  let conteudo: string | null = null
  let texto: string
  let hash: string
  let faltando: string[] = []
  let vazias: string[] = []

  if (versao.source === 'EDITOR') {
    const pagamento = opcoes.pagamento ? opcoes.pagamento.valor : pagamentoDoRetrato(doc.payment_snapshot)
    // "Definido" é diferente de "nada agora": no contrato do procedimento, sem
    // retrato nenhum o pagamento ainda não foi combinado e o documento espera.
    const definido = !!opcoes.pagamento || doc.payment_snapshot != null
    const desconto = opcoes.pagamento ? (opcoes.pagamento.desconto ?? 0) : descontoDoRetrato(doc.payment_snapshot)
    const fidelidade = opcoes.pagamento ? (opcoes.pagamento.fidelidade ?? null) : fidelidadeDoRetrato(doc.payment_snapshot)
    const dados = await dadosDoDocumento(doc, pagamento, definido, desconto, fidelidade)
    const valores = valoresDoDocumento(dados)
    // "fui informada(o)" na forma do sexo da ficha (A50); sem o dado, como está.
    // A menor sem responsável NÃO trava o documento (decisão 2 do Heitor,
    // 2026-11-05: "avisar, não barrar"): o responsável sai vazio e a tela avisa.
    // PC2: na venda do pacote sem responsável, ninguém atende ainda — a
    // profissional sai vazia (e a tela diz), em vez de travar o documento
    // (princípios 2 e 4: não chutar um nome, avisar).
    const semQuemAtende = !!(doc.client_package_id || doc.service_package_id) && !dados.profissional
    const r = interpolar(documentoDaVersao(versao, tenantId), v => valores[v] ?? null,
      v => !variavelObrigatoria(v) || (semQuemAtende && v.startsWith('profissional.')),
      t => concordarComOGenero(t, dados.cliente.gender as SexoDaFicha))
    conteudo = formaCanonica(r.documento)
    texto = textoDoDocumento(r.documento)
    hash = sha256(conteudo)
    faltando = r.faltando
    vazias = r.vazias
  } else {
    // O PDF enviado vai como está: o hash do documento é o hash do arquivo.
    texto = `Documento em PDF: ${versao.file_name ?? 'arquivo'}`
    hash = versao.file_sha256 as string
  }

  // A35 da 16ª: montado igual ao guardado, nada se grava (nem um código novo).
  const status = faltando.length ? 'INCOMPLETO' : 'PENDENTE'
  // O retrato do pagamento vai junto do texto que o cita (A20c da 25ª: igual ao gravado, não é mudança).
  const retrato = opcoes.pagamento ? pagamentoNormalizado(opcoes.pagamento.valor, opcoes.pagamento.desconto ?? 0, opcoes.pagamento.fidelidade) : null
  if (!montagemMudou(doc, { status, hash, faltando, pagamento: retrato })) return { ...doc, vazias }

  await gravar(admin.rpc('documento_registrar_texto', {
    p_doc:      doc.id,
    p_tenant:   tenantId,
    p_status:   status,
    p_conteudo: conteudo,
    p_texto:    texto,
    p_sha256:   hash,
    p_faltando: faltando,
    p_codigo:   gerarCodigoDeVerificacao(),
    p_pagamento: retrato,
  }), 'montar o documento')

  const montado = await lerDocumento(tenantId, docId)
  return montado ? { ...montado, vazias } : montado
}

/**
 * A árvore do modelo de uma versão do EDITOR: o JSON do editor rico
 * (`body_doc`) ou, nas versões antigas, a marcação leve convertida para ele —
 * as duas passam pelo MESMO conversor, a porta única do que se assina. A
 * versão foi validada ao salvar; falhar aqui é dado corrompido, e para.
 */
export function documentoDaVersao(
  versao: { body_doc?: unknown; body_markup?: unknown }, tenantId: string,
): DocumentoDoModelo {
  const entrada = versao.body_doc ?? marcacaoParaEditor(String(versao.body_markup ?? ''))
  const r = converterDocumentoDoEditor(entrada, { tenantId })
  if ('erro' in r) throw new Error(`O modelo do documento não pôde ser montado: ${r.erro}`)
  return r.documento
}

/** Monta os que ainda não foram montados (ou ficaram incompletos) de uma lista. */
export async function renderizarPendentes(tenantId: string, docs: DocumentoEmitido[]): Promise<DocumentoEmitido[]> {
  return Promise.all(docs.map(async d => (
    d.status === 'A_GERAR' || d.status === 'INCOMPLETO'
      ? (await garantirRenderizado(tenantId, d.id)) ?? d
      : d
  )))
}

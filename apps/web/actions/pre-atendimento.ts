'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { z } from 'zod'
import { headers } from 'next/headers'
import { getTenantContext, assertPermission, assertRecurso, alcancaOAgendamento, vistaPessoal, can } from '@/lib/auth'
import { semAcesso } from '@/lib/sem-acesso'
import { dayKeyTZ } from '@/lib/datetime'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { origemPublicaDe } from '@/lib/origem'
import { novoToken, telefoneParaWhatsApp, VALIDADE_DO_LINK_DIAS } from '@/lib/documentos/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { EntradaDoEnvioDaFicha } from '@/lib/configuracoes/prazos-da-rede'
import { normalizeFormSchema, validateFormSchema, flattenFields } from '@/lib/anamnesis'
import { TIPOS_FORA_DO_PRE_ATENDIMENTO } from '@/lib/anamnese-geral'
import { gravarAnamneseGeral, preAtendimentoPendente, dadosDaOfertaNoApp, expirarAFichaDaCliente, fichaDePreAtendimento } from '@/lib/pre-atendimento/ficha'
import { faltaNaAnamnese } from '@/lib/atendimento/obrigatorias'
import { fichaDeSaudeVencida, fichaDeSaudeValidaAte } from '@/lib/pre-atendimento/validade'
import { obrigatoriasDaFichaDeSaudeQueFaltam } from '@/lib/atendimento/obrigatorias-no-servidor'
import { conversaDoCliente, envioPelaConversaLigado } from '@/lib/documentos/link-pela-conversa'
import { enviarNaConversa } from '@/lib/inbox/enviar'
import { emitirEventoDeConversa } from '@/lib/events/conversa'
import { EVENTOS } from '@estetica-os/types'
import { mensagemDoLink } from '@/lib/saudacao'
import { cifrarSegredos, decifrarSegredos, chaveDoAmbiente } from '@/lib/integracoes/cofre'
import { fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'

/**
 * O pré-atendimento pela equipe (2026-10-20, decisões do Heitor): a ficha
 * universal da rede, o envio ao agendar e a anamnese do atendimento.
 *
 * A ficha e o envio são da REDE (uma ficha por rede): mudam só a Admin da
 * rede com `forms: MANAGE` (18/11, `recusaDaConfigDaRede`), como as demais
 * configurações da rede toda. Personalizar a ficha é do plano (`fichas`).
 */

type Resultado = { ok: true } | { error: string }

const ROTULO_FORA: Record<string, string> = { photo: 'foto', injectable_map: 'planejador de injetáveis' }

export async function salvarFichaDePreAtendimento(input: { id?: string; name: string; schema: unknown }): Promise<Resultado> {
  const ctx = await getTenantContext()
  // A ficha de saúde é configuração da rede toda: só a Admin da rede (o
  // Heitor, 18/11: "só pela conta admin"; era quem tinha "A rede inteira").
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'forms', 'MANAGE')
  assertRecurso(ctx, 'fichas')

  const nome = String(input?.name ?? '').trim().slice(0, 120) || 'Ficha de saúde'
  const schema = normalizeFormSchema(input?.schema)
  const invalido = validateFormSchema(schema)
  if (invalido) return { error: invalido }
  const fora = flattenFields(schema).find(f => TIPOS_FORA_DO_PRE_ATENDIMENTO.includes(f.type))
  if (fora) return { error: `A cliente responde a ficha pelo celular: campo de ${ROTULO_FORA[fora.type] ?? fora.type} não entra na ficha de saúde ("${fora.label}").` }

  const admin = createAdminClient()
  const atualizadas = await gravar(admin.from('forms')
    .update({ name: nome, schema, updated_at: new Date().toISOString() })
    .eq('tenant_id', ctx.tenantId!).eq('tipo', 'PRE_ATENDIMENTO').select('id'), 'salvar a ficha de saúde') as { id: string }[] | null
  if (!atualizadas?.length) return { error: 'A ficha de saúde da rede não foi encontrada.' }
  revalidatePath('/admin/settings')
  return { ok: true }
}

export async function definirEnvioDoPreAtendimento(input: unknown): Promise<Resultado> {
  const ctx = await getTenantContext()
  // D8 da 67ª: a recusa antes da trava. Cargos e Fichas só vão até Ver na matriz; quem lê a aba
  // e chama a action recebe { error } (useActionState), não a tela de erro.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'forms', 'MANAGE')
  // O Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser
  // feito." Acima de 36 meses a tela avisa e aqui se grava; só o impossível
  // se recusa (lib/configuracoes/prazos-da-rede.ts).
  const dados = EntradaDoEnvioDaFicha.safeParse(input)
  if (!dados.success) return { error: dados.error.issues.find(i => i.path[0] === 'validadeMeses')?.message ?? 'Dados inválidos.' }

  await gravar(createAdminClient().from('tenants')
    .update({ pre_atendimento_envio: dados.data.envio, pre_atendimento_validade_meses: dados.data.validadeMeses })
    .eq('id', ctx.tenantId!), 'salvar o envio da ficha de saúde')
  revalidatePath('/admin/settings')
  return { ok: true }
}

const EntradaDaAnamnese = z.object({ clientId: z.string().uuid(), respostas: z.record(z.string(), z.unknown()) })

/** A equipe responde (ou corrige) a anamnese da cliente — na sessão, na clínica. */
export async function salvarAnamneseGeral(input: unknown): Promise<Resultado> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'medical_records', 'MANAGE')
  const dados = EntradaDaAnamnese.safeParse(input)
  if (!dados.success) return { error: 'Dados inválidos.' }

  // A cliente é desta rede: com o id de uma cliente de OUTRA rede, seria
  // escrever a anamnese de saúde dela.
  const admin = createAdminClient()
  const cliente = await ler(admin.from('clients').select('id')
    .eq('id', dados.data.clientId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'conferir a cliente da ficha de saúde')
  if (!cliente) return { error: 'Cliente não encontrada.' }

  // FI-07 (o Heitor, 2026-10-29): a ficha de saúde não se envia vazia nem com
  // obrigatória em branco, também pela equipe — no SERVIDOR, com as perguntas
  // da ficha ATUAL da rede (a conta do link, do app e do "Finalizar"). Até a
  // Conferência 2 (11/12) só a tela barrava.
  const fichaAtual = await fichaDePreAtendimento(admin, ctx.tenantId!)
  const falta = faltaNaAnamnese(fichaAtual.rows, dados.data.respostas)
  if (falta) return { error: falta.mensagem }

  await gravarAnamneseGeral(admin, {
    tenantId: ctx.tenantId!, clientId: dados.data.clientId, respostas: dados.data.respostas,
    origem: 'EQUIPE', porUsuario: ctx.internalUserId,
  })
  expirarAFichaDaCliente(dados.data.clientId)
  revalidatePath('/admin/clients')
  revalidatePath('/admin/agenda')
  return { ok: true }
}

// ─── O pré-atendimento de um agendamento: a situação e o link ───────────────

/**
 * O agendamento lido por id, conferido: da rede e ao alcance da unidade. Na
 * vista pessoal da agenda (SM2), só o do próprio profissional.
 */
async function agendamentoAoAlcance(ctx: Awaited<ReturnType<typeof getTenantContext>>, appointmentId: string) {
  if (!z.string().uuid().safeParse(appointmentId).success) return null
  const admin = createAdminClient()
  const ap = await ler(admin.from('appointments').select('id, client_id, branch_id, professional_id, branches!inner(tenant_id)')
    .eq('id', appointmentId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o agendamento') as
    { id: string; client_id: string | null; branch_id: string; professional_id: string | null } | null
  if (!ap || !alcancaOAgendamento(ctx, ap.branch_id, ap.professional_id)) return null
  const pessoal = vistaPessoal(ctx, 'agenda')
  if (pessoal && ap.professional_id !== pessoal) return null
  return ap
}

export interface SituacaoDoPreAtendimento {
  /** NAO_ENVIADA: nada pendente nem respondido para este agendamento — a equipe manda à mão (A49). */
  estado: 'PENDENTE' | 'RESPONDIDO' | 'NAO_ENVIADA' | null
  modo?: 'COMPLETO' | 'CONFIRMAR'
  respondidoEm?: string | null
  /** O cadastro tem CPF ou nascimento — sem um dos dois, não há link. */
  podeLink: boolean
  /** A cliente do agendamento — para o atalho ao cadastro quando falta CPF e nascimento. */
  clienteId?: string
  /** A rede manda o link também pela conversa do inbox (a chave dos documentos). */
  pelaConversa?: boolean
  /** Já há um link valendo (não usado, não revogado, no prazo): até quando. */
  linkValidoAte?: string | null
  /** A22 da 9ª: o link valendo se mostra de novo (guardado cifrado; os de antes, não). */
  linkDeNovo?: boolean
  /**
   * Sem CPF nem nascimento, quem edita a cliente completa o nascimento ali
   * mesmo (A12 da 10ª: a cliente do Agendar, só com nome e telefone).
   */
  podeCompletarNascimento?: boolean
  /** O atalho "Editar o cadastro": só a quem edita a cliente (Clientes em Gerenciar — CLAUDE.md §14). */
  podeEditarCadastro?: boolean
  /**
   * A6 da 17ª: a ficha pendente já foi ao app da cliente (o aviso "Antes do
   * seu atendimento", que sai ao agendar): quando. Nulo = nenhum aviso saiu.
   */
  noAppEm?: string | null
  /**
   * A1 da 26ª: sem ficha mandada para este agendamento, a da cliente que ainda
   * VALE (a última resposta com conteúdo, dentro da validade da rede).
   */
  fichaValida?: { respondidaEm: string; validaAte: string | null } | null
  /**
   * A5 da 45ª (FI-07, princípio 7): sem ficha mandada para este agendamento, a
   * ficha GRAVADA da cliente deixa obrigatória da ficha atual em branco — o
   * "Finalizar" vai barrar. Só o sim ou o não (nada das respostas): o cartão
   * diz "Ficha de saúde pendente" antes, também a quem não manda a ficha.
   */
  fichaDeSaudePendente?: boolean
}

/**
 * Na janela do agendamento: a ficha da cliente está pendente (a dela, mesmo
 * que aberta por outro horário) ou respondida para este agendamento. Só o
 * estado — nada das respostas, que são do prontuário.
 */
export async function situacaoDoPreAtendimento(appointmentId: string): Promise<SituacaoDoPreAtendimento | { error: string }> {
  const ctx = await getTenantContext()
  if (!can(ctx, 'agenda', 'VIEW') && !vistaPessoal(ctx, 'agenda')) throw semAcesso()
  const ap = await agendamentoAoAlcance(ctx, appointmentId)
  if (!ap) return { error: 'Agendamento não encontrado.' }
  if (!ap.client_id) return { estado: null, podeLink: false }
  const admin = createAdminClient()
  const [pendente, deste, cliente, pelaConversa] = await Promise.all([
    ler(admin.from('pre_atendimentos').select('modo').eq('client_id', ap.client_id).eq('tenant_id', ctx.tenantId!)
      .eq('status', 'PENDENTE').maybeSingle(), 'buscar a ficha de saúde pendente'),
    // A ficha gravada vazia não é respondida (D2 da simulação de 2026-10-28).
    ler(admin.from('pre_atendimentos').select('respondido_em').eq('appointment_id', ap.id).eq('status', 'RESPONDIDO').neq('respostas', '{}')
      .order('respondido_em', { ascending: false }).limit(1).maybeSingle(), 'buscar a ficha de saúde do agendamento'),
    ler(admin.from('clients').select('document, birth_date, auth_id').eq('id', ap.client_id).maybeSingle(), 'buscar a cliente'),
    envioPelaConversaLigado(ctx.tenantId!),
  ])
  const podeLink = ((cliente?.document as string | null) ?? '').replace(/\D/g, '').length > 0 || !!cliente?.birth_date
  const podeCompletarNascimento = !podeLink && can(ctx, 'clients', 'MANAGE') && can(ctx, 'agenda', 'MANAGE')
  const cadastro = { podeEditarCadastro: can(ctx, 'clients', 'MANAGE') }
  if (pendente) {
    // O link que já está valendo: gerar outro o cancela, e a tela precisa dizer
    // (2026-10-21; a simulação viu o anterior ser revogado em silêncio).
    const { data: pre } = await admin.from('pre_atendimentos').select('id, created_at').eq('client_id', ap.client_id)
      .eq('tenant_id', ctx.tenantId!).eq('status', 'PENDENTE').maybeSingle()
    // A6 da 17ª (princípio 3): o aviso que levou ESTA ficha ao app (o de depois
    // dela nascer). A janela dizia só "pendente" e "Enviar a ficha", e a
    // recepção não sabia que a cliente já a tinha no app.
    const noApp = pre ? await ler(admin.from('client_notifications').select('created_at')
      .eq('client_id', ap.client_id).eq('type', 'pre_atendimento').gte('created_at', pre.created_at as string)
      .order('created_at', { ascending: true }).limit(1).maybeSingle(), 'buscar o aviso da ficha de saúde') as { created_at: string } | null : null
    const valendo = pre ? await ler(admin.from('pre_atendimento_links').select('expires_at, token_cifrado')
      .eq('pre_atendimento_id', pre.id as string).is('revoked_at', null).is('used_at', null)
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      'buscar o link da ficha') as { expires_at: string; token_cifrado: string | null } | null : null
    return {
      estado: 'PENDENTE', modo: pendente.modo as 'COMPLETO' | 'CONFIRMAR', podeLink, podeCompletarNascimento, ...cadastro, pelaConversa, clienteId: ap.client_id as string,
      linkValidoAte: valendo?.expires_at ?? null, linkDeNovo: !!valendo?.token_cifrado,
      // A10 da 25ª (princípio 3): "Mandada ao app" só para quem tem o acesso ao app.
      noAppEm: cliente?.auth_id ? (noApp?.created_at ?? null) : null,
    }
  }
  // D16 da 41ª (FI-14, "sempre"): respondida para este agendamento, a janela
  // ainda manda (o botão abre outra para ele) — com o que o envio precisa.
  if (deste) {
    // D7 da 47ª (FI-08, AT-03): respondida numa versão sem a obrigatória de
    // agora, ela conta como pendente — a mesma conta do "Finalizar".
    const fichaDeSaudePendente = (await obrigatoriasDaFichaDeSaudeQueFaltam(admin, ctx.tenantId!, ap.client_id as string)).length > 0
    return {
      estado: 'RESPONDIDO', respondidoEm: deste.respondido_em as string | null, podeLink, podeCompletarNascimento, ...cadastro,
      pelaConversa, clienteId: ap.client_id as string, fichaDeSaudePendente,
    }
  }
  // Nenhuma ficha mandada (o envio automático da rede desligado, ou respondida
  // há pouco): a equipe manda à mão daqui (A49 da 6ª simulação).
  // A1 da 26ª: a cliente com ficha válida — a janela diz até quando, em vez de "não foi enviada".
  const oferta = await dadosDaOfertaNoApp(admin, ctx.tenantId!, ap.client_id as string)
  const fichaValida = oferta.ultimaResposta && !fichaDeSaudeVencida(oferta.ultimaResposta, oferta.validadeMeses)
    ? { respondidaEm: oferta.ultimaResposta, validaAte: fichaDeSaudeValidaAte(oferta.ultimaResposta, oferta.validadeMeses) }
    : null
  const fichaDeSaudePendente = (await obrigatoriasDaFichaDeSaudeQueFaltam(admin, ctx.tenantId!, ap.client_id as string)).length > 0
  return { estado: 'NAO_ENVIADA', podeLink, podeCompletarNascimento, ...cadastro, pelaConversa, clienteId: ap.client_id as string, fichaValida, fichaDeSaudePendente }
}

/**
 * O nascimento da cliente do agendamento, completado na janela (A12 da 10ª
 * simulação, 2026-11-10): a cliente criada pelo Agendar (só nome e telefone)
 * não recebia a ficha — o link confirma o CPF ou o nascimento, e a janela só
 * levava ao cadastro. Quem edita a cliente (as Clientes em Gerenciar) e manda a
 * ficha (a Agenda em Gerenciar) completa aqui. Só PREENCHE o vazio: o
 * nascimento que já existe se muda no cadastro.
 */
export async function completarNascimentoDaCliente(appointmentId: string, nascimento: string): Promise<{ error: string } | { ok: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'agenda', 'MANAGE')
    assertPermission(ctx, 'clients', 'MANAGE')
    if (typeof nascimento !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(nascimento) || Number.isNaN(new Date(`${nascimento}T12:00:00Z`).getTime())) {
      return { error: 'Informe a data de nascimento.' }
    }
    if (nascimento < '1900-01-01') return { error: 'Confira o ano da data de nascimento.' }
    const ap = await agendamentoAoAlcance(ctx, appointmentId)
    if (!ap?.client_id) return { error: 'Agendamento não encontrado.' }
    // O "hoje" da unidade do agendamento (F62b).
    if (nascimento > dayKeyTZ(new Date(), await fusoDaUnidade(ctx.tenantId, ap.branch_id))) return { error: 'A data de nascimento não pode ser no futuro.' }
    const admin = createAdminClient()
    const gravada = await gravar(admin.from('clients').update({ birth_date: nascimento })
      .eq('id', ap.client_id).eq('tenant_id', ctx.tenantId!).is('birth_date', null).select('id'), 'gravar o nascimento da cliente')
    if (!gravada?.length) return { error: 'A cliente já tem a data de nascimento: confira no cadastro.' }
    revalidateTag(`clients:${ctx.tenantId!}`, { expire: 0 })
    return { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

export interface LinkDoPreAtendimento {
  url:      string
  expiraEm: string
  /** Mensagem pronta para colar — genérica: a prévia aparece na tela de bloqueio. */
  mensagem: string
  /** `wa.me` com a mensagem; sem o número quando o cadastro não tem um válido. */
  whatsapp: string
}

/**
 * Gera o link da ficha pendente da cliente deste agendamento: 7 dias, e ela
 * confirma o CPF (ou o nascimento) antes de ver as perguntas. Gerar de novo
 * revoga o anterior — o token não fica no banco. O WhatsApp é o mínimo: a
 * mensagem pronta e o `wa.me`, enviados do aparelho de quem clicou.
 */
export async function gerarLinkDoPreAtendimento(appointmentId: string): Promise<{ error: string } | { link: LinkDoPreAtendimento }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'agenda', 'MANAGE')
    const travado = bloqueioDoSuporte(ctx, 'mandar a ficha de saúde')
    if (travado) return { error: travado }
    const ap = await agendamentoAoAlcance(ctx, appointmentId)
    if (!ap?.client_id) return { error: 'Agendamento não encontrado.' }
    return await criarLinkDaFicha(ctx, { ...ap, client_id: ap.client_id })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Manda o link da ficha pela conversa do inbox da cliente (2026-10-21): a
 * MESMA chave do link de assinatura (`documentos_link_pela_conversa`,
 * Configurações → Documentos), a mesma conversa (a que ela usou por último) e
 * a mesma regra — a conversa se acha ANTES de gerar, para não revogar à toa o
 * link que ela já tem. Não saiu (janela de 24h fechada, caixa fora do ar): o
 * link volta para copiar.
 */
export async function enviarFichaPelaConversa(appointmentId: string): Promise<{ error: string; link?: LinkDoPreAtendimento } | { link: LinkDoPreAtendimento; enviado: true }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'agenda', 'MANAGE')
    const travado = bloqueioDoSuporte(ctx, 'mandar a ficha de saúde')
    if (travado) return { error: travado }
    const ap = await agendamentoAoAlcance(ctx, appointmentId)
    if (!ap?.client_id) return { error: 'Agendamento não encontrado.' }
    if (!(await envioPelaConversaLigado(ctx.tenantId!))) {
      return { error: 'O envio pela conversa está desligado nesta rede. Quem administra liga em Configurações → Documentos.' }
    }
    const conversa = await conversaDoCliente(ctx.tenantId!, ap.client_id)
    if (!conversa) {
      return { error: 'Esta ficha não tem conversa aberta no WhatsApp da rede. Use "Enviar a ficha" para copiar ou abrir no WhatsApp do aparelho.' }
    }

    const criado = await criarLinkDaFicha(ctx, { ...ap, client_id: ap.client_id })
    if ('error' in criado) return criado

    const r = await enviarNaConversa(ctx.tenantId!, conversa, criado.link.mensagem,
      { id: ctx.internalUserId ?? null, nome: ctx.userName || null }, { pelaCaixaDaConversa: true })
    if (!r.ok) {
      return { error: `Não foi pela conversa: ${r.error ?? 'falha no envio.'} O link foi gerado — copie ou abra no WhatsApp do aparelho.`, link: criado.link }
    }
    // O mesmo fato que a resposta da equipe no inbox emite.
    await emitirEventoDeConversa(EVENTOS.CONVERSA_MENSAGEM_ENVIADA, conversa, ctx.tenantId!, {
      texto: criado.link.mensagem, mensagemId: r.mensagemId!, ctx,
    })
    return { link: criado.link, enviado: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * O link novo da ficha pendente (revoga o anterior), com a mensagem pronta.
 * Sem pendente — o envio automático da rede desligado, ou a ficha respondida
 * há pouco —, abre um para ESTE agendamento na hora (A49 da 6ª simulação: a
 * ficha não tinha caminho manual). O padrão da rede não muda.
 */
async function criarLinkDaFicha(
  ctx: Awaited<ReturnType<typeof getTenantContext>>,
  ap: { id: string; client_id: string; branch_id: string },
): Promise<{ error: string } | { link: LinkDoPreAtendimento }> {
  const admin = createAdminClient()
  const cliente = await ler(admin.from('clients').select('name, document, birth_date, phone').eq('id', ap.client_id).single(), 'buscar a cliente')
  const temCpf = ((cliente?.document as string | null) ?? '').replace(/\D/g, '').length > 0
  if (!temCpf && !cliente?.birth_date) {
    // Sem nada para conferir, o link (com dado de saúde) valeria para quem o tivesse na mão.
    return { error: 'O cadastro da cliente não tem CPF nem data de nascimento, e o link precisa de um dos dois para conferir quem abre. Complete o cadastro.' }
  }
  let pendente = await preAtendimentoPendente(admin, ap.client_id)
  if (!pendente) {
    await gravar(admin.rpc('pre_atendimento_abrir_manual', { p_tenant: ctx.tenantId!, p_appointment: ap.id }), 'abrir a ficha de saúde')
    pendente = await preAtendimentoPendente(admin, ap.client_id)
  }
  if (!pendente || pendente.tenantId !== ctx.tenantId) return { error: 'A cliente não tem ficha de saúde esperando resposta.' }

  const { token, hash } = novoToken()
  const expiraEm = new Date(Date.now() + VALIDADE_DO_LINK_DIAS * 86_400_000).toISOString()
  await gravar(admin.rpc('pre_atendimento_link_criar', {
    p_pre: pendente.id, p_tenant: ctx.tenantId!, p_token_hash: hash, p_expira: expiraEm, p_ator: ctx.internalUserId ?? null,
  }), 'gerar o link da ficha')
  // A22 da 9ª: o token, CIFRADO pelo cofre, para a equipe copiar de novo
  // enquanto vale. Sem a chave do cofre no ambiente, o link sai e só não se
  // mostra de novo (nunca em texto no banco).
  if (chaveDoAmbiente()) {
    await gravar(admin.from('pre_atendimento_links').update({ token_cifrado: cifrarSegredos({ token }).token })
      .eq('token_hash', hash).eq('tenant_id', ctx.tenantId!), 'guardar o link da ficha')
  }
  return { link: await montarLinkDaFicha(ap, cliente, token, expiraEm, temCpf) }
}

/** O link da ficha com a mensagem pronta e o wa.me — o novo e o que se mostra de novo (A22). */
async function montarLinkDaFicha(
  ap: { branch_id: string },
  cliente: { name?: unknown; phone?: unknown } | null,
  token: string, expiraEm: string, temCpf: boolean,
): Promise<LinkDoPreAtendimento> {
  const admin = createAdminClient()
  const unidade = await ler(admin.from('branches').select('name').eq('id', ap.branch_id).maybeSingle(), 'buscar a unidade')
  const remetente = (unidade?.name as string) || 'A equipe'
  const url = `${origemPublicaDe(await headers())}/pre-atendimento/${token}`
  // A prévia aparece na tela de bloqueio do celular: nada de saúde (nem no
  // nome da ficha — PR3 trocou "pré-atendimento" por "ficha de saúde" no que
  // se lê DENTRO do link, não aqui).
  const mensagem = mensagemDoLink({
    nome: cliente?.name as string | null, pedido: `${remetente} mandou uma ficha para você responder.`,
    acao: 'Para responder', temCpf, dias: VALIDADE_DO_LINK_DIAS, url,
  })
  const numero = telefoneParaWhatsApp(cliente?.phone as string | null)
  return { url, expiraEm, mensagem, whatsapp: `https://wa.me/${numero ?? ''}?text=${encodeURIComponent(mensagem)}` }
}

/**
 * A22 da 9ª simulação (2026-11-07): o link da ficha que AINDA VALE, de novo —
 * o mesmo, sem gerar outro (gerar cancela o anterior, e a recepção que o
 * perdia gerava vários). Só a equipe com a agenda em Gerenciar, no
 * agendamento ao alcance; o suporte não manda.
 */
export async function linkDaFichaDeNovo(appointmentId: string): Promise<{ error: string } | { link: LinkDoPreAtendimento }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'agenda', 'MANAGE')
    const travado = bloqueioDoSuporte(ctx, 'mandar a ficha de saúde')
    if (travado) return { error: travado }
    const ap = await agendamentoAoAlcance(ctx, appointmentId)
    if (!ap?.client_id) return { error: 'Agendamento não encontrado.' }
    const admin = createAdminClient()
    const pendente = await preAtendimentoPendente(admin, ap.client_id)
    if (!pendente || pendente.tenantId !== ctx.tenantId) return { error: 'A cliente não tem ficha de saúde esperando resposta.' }
    const valendo = await ler(admin.from('pre_atendimento_links').select('expires_at, token_cifrado')
      .eq('pre_atendimento_id', pendente.id).eq('tenant_id', ctx.tenantId!).is('revoked_at', null).is('used_at', null)
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    'buscar o link da ficha') as { expires_at: string; token_cifrado: string | null } | null
    if (!valendo?.token_cifrado) return { error: 'Este link não se mostra de novo (é de antes desta função, ou já não vale). Gere outro.' }
    const { token } = decifrarSegredos({ token: valendo.token_cifrado })
    const cliente = await ler(admin.from('clients').select('name, document, phone').eq('id', ap.client_id).single(), 'buscar a cliente')
    const temCpf = ((cliente?.document as string | null) ?? '').replace(/\D/g, '').length > 0
    return { link: await montarLinkDaFicha(ap, cliente, token as string, valendo.expires_at, temCpf) }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

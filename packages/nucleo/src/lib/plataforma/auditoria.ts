import { createAdminClient } from '../supabase/admin'
import { gravar } from '../db'
import type { PlatformContext } from './contexto'

/**
 * O que a plataforma fez, e onde — `platform_audit_log`, que só acrescenta.
 *
 * É o registro que a rede vê em Configurações → Suporte ("o suporte abriu o
 * painel da sua rede", "reenviou o acesso da Ana"), menos
 * `REGISTROS_SO_DA_PLATAFORMA`, e o que responde "quem fez isto" dentro da
 * plataforma. `dados` nunca leva segredo.
 */
export type TipoDeRegistroDaPlataforma =
  | 'rede.visualizada'
  | 'acesso.reenviado'
  | 'membro.reativado'
  | 'plano.alterado'
  | 'equipe.criada'
  | 'equipe.convite_reenviado'
  | 'equipe.desativada'
  | 'equipe.reativada'
  | 'mfa.redefinido'
  | 'sessao.aberta'
  | 'sessao.encerrada'
  | 'chamado.visualizado'
  | 'chamado.respondido'
  | 'chamado.autorizacao_pedida'
  | 'chamado.nota_interna'
  | 'chamado.assumido'
  | 'chamado.situacao'
  | 'rede.criada'
  | 'rede.editada'
  | 'rede.desligada'
  | 'rede.religada'
  | 'rede.interna'
  | 'rede.interna_desfeita'
  | 'rede.suspensa_automatico'
  | 'rede.reativada_pagamento'
  | 'assinatura.alterada'
  | 'assinatura.em_atraso'
  | 'assinatura.plano_aplicado'
  | 'assinatura.adicional'
  | 'assinatura.condicao'
  | 'assinatura.condicao_vencida'
  | 'assinatura.cortesia_pausada'
  | 'assinatura.cortesia_religada'
  | 'assinatura.cortesia_sem_cobranca'
  | 'assinatura.teste_estendido'
  | 'assinatura.em_dia'
  | 'assinatura.cancelada'
  | 'assinatura.reaberta'
  | 'assinatura.cobranca_ativada'
  | 'assinatura.sincronizada'
  | 'assinatura.contestacao'
  | 'assinatura.pela_rede'
  | 'assinatura.agendado_aplicado'
  | 'assinatura.agendado_com_erro'
  | 'assinatura.cobranca_religada'
  | 'assinatura.cobranca_encerrada_pelo_cron'
  | 'assinatura.proporcional_orfao_removido'
  | 'assinatura.escolha_do_plano'
  | 'plano.salvo'
  | 'plataforma.configurada'
  | 'teste.anotado'
  | 'teste.anotacao_editada'
  | 'teste.anotacao_apagada'
  | 'webhook.criado'
  | 'webhook.editado'
  | 'webhook.apagado'
  | 'webhook.reenviado'
  | 'webhook.teste'
  | 'custo.lancado'
  | 'custo.editado'
  | 'custo.apagado'
  | 'emails.editado'
  | 'emails.original'
  | 'emails.ligados'
  | 'emails.desligados'
  | 'emails.prova'
  | 'conversas.conectado'
  | 'conversas.desconectado'
  | 'conversas.removido'
  | 'conversas.rede'

/**
 * Os registros que ficam SÓ no sistema: a rede não os vê em Configurações →
 * Suporte. O acompanhamento do teste grátis é o follow-up comercial da
 * plataforma (o Heitor, 02/12/2026: "esconde da rede, fica só no sistema").
 */
export const REGISTROS_SO_DA_PLATAFORMA: readonly TipoDeRegistroDaPlataforma[] = [
  'teste.anotado', 'teste.anotacao_editada', 'teste.anotacao_apagada',
  // Os webhooks do sistema (09/12/2026) avisam o marketing da plataforma: a rede não vê.
  'webhook.reenviado',
  // As Conversas do Sistema (01/01/2027) são da plataforma: a rede não vê a quem a conversa foi ligada.
  'conversas.rede',
]

export async function registrarNaPlataforma(
  ctx: Pick<PlatformContext, 'staffId'>,
  kind: TipoDeRegistroDaPlataforma,
  alvo: { tenantId?: string | null; targetUserId?: string | null; dados?: Record<string, unknown> } = {},
): Promise<void> {
  await gravar(createAdminClient().from('platform_audit_log').insert({
    staff_id:       ctx.staffId,
    tenant_id:      alvo.tenantId ?? null,
    kind,
    target_user_id: alvo.targetUserId ?? null,
    dados:          alvo.dados ?? {},
  }), 'registrar a ação da plataforma')
}

/**
 * "O suporte abriu o painel da sua rede" — uma vez a cada meia hora por
 * pessoa, para o registro dizer quem olhou sem virar um por clique.
 */
export async function registrarVisitaDaRede(ctx: Pick<PlatformContext, 'staffId'>, tenantId: string): Promise<void> {
  const meiaHora = new Date(Date.now() - 30 * 60_000).toISOString()
  const { data, error } = await createAdminClient().from('platform_audit_log').select('id')
    .eq('tenant_id', tenantId).eq('staff_id', ctx.staffId).eq('kind', 'rede.visualizada')
    .gte('at', meiaHora).limit(1)
  if (error) throw new Error(`Não consegui conferir o registro de visita: ${error.message}`)
  if (!(data ?? []).length) await registrarNaPlataforma(ctx, 'rede.visualizada', { tenantId })
}

/**
 * O mesmo, por CHAMADO (SI-07): quem abriu qual, uma vez a cada meia hora. Sem ele, dois chamados da
 * mesma rede ficavam num registro só ("Abriu o painel da rede"), que nem dizia que era um chamado.
 */
export async function registrarVisitaDoChamado(
  ctx: Pick<PlatformContext, 'staffId'>, chamado: { id: string; numero: number; redeId: string },
): Promise<void> {
  const meiaHora = new Date(Date.now() - 30 * 60_000).toISOString()
  const { data, error } = await createAdminClient().from('platform_audit_log').select('id')
    .eq('tenant_id', chamado.redeId).eq('staff_id', ctx.staffId).eq('kind', 'chamado.visualizado')
    .eq('dados->>chamado_id', chamado.id).gte('at', meiaHora).limit(1)
  if (error) throw new Error(`Não consegui conferir o registro de visita do chamado: ${error.message}`)
  if (!(data ?? []).length) {
    await registrarNaPlataforma(ctx, 'chamado.visualizado', { tenantId: chamado.redeId, dados: { chamado_id: chamado.id, numero: chamado.numero } })
  }
}

/** Rótulos para a tela (o painel e a aba Suporte da clínica). */
export const ROTULO_DO_REGISTRO: Record<TipoDeRegistroDaPlataforma, string> = {
  'rede.visualizada':   'Abriu o painel da rede',
  'acesso.reenviado':   'Reenviou o acesso',
  'membro.reativado':   'Reativou o membro',
  'plano.alterado':     'Alterou o plano',
  'equipe.criada':      'Cadastrou na equipe da plataforma',
  'equipe.convite_reenviado': 'Reenviou o convite da equipe da plataforma',
  'equipe.desativada':  'Desativou na equipe da plataforma',
  'equipe.reativada':   'Reativou na equipe da plataforma',
  'mfa.redefinido':     'Redefiniu a verificação em duas etapas',
  'sessao.aberta':      'Entrou na conta (modo suporte)',
  'sessao.encerrada':   'Saiu da conta (modo suporte)',
  'chamado.visualizado': 'Abriu o chamado',
  'chamado.respondido': 'Respondeu o chamado',
  'chamado.autorizacao_pedida': 'Pediu autorização de acesso pelo chamado',
  'chamado.nota_interna': 'Gravou nota interna no chamado',
  'chamado.assumido':   'Assumiu o chamado',
  'chamado.situacao':   'Mudou a situação do chamado',
  'rede.criada':        'Criou a rede',
  'rede.editada':       'Editou os dados da rede',
  'rede.desligada':     'Desligou a rede',
  'rede.religada':      'Religou a rede',
  'rede.interna':       'Tirou a rede da conta do Uso (rede interna)',
  'rede.interna_desfeita': 'Pôs a rede de volta na conta do Uso',
  'rede.suspensa_automatico': 'Rede suspensa por atraso (automático)',
  'rede.reativada_pagamento': 'Rede reativada pelo pagamento (automático)',
  'assinatura.alterada':        'Alterou o plano ou o valor da assinatura',
  'assinatura.em_atraso':       'A assinatura ficou em atraso (automático)',
  'assinatura.plano_aplicado':   'Aplicou a versão atual do plano à rede',
  'assinatura.adicional':        'Mudou um adicional da assinatura (WhatsApp extra, Copilot)',
  'assinatura.condicao':         'Deu ou tirou cortesia ou desconto na assinatura',
  'assinatura.condicao_vencida': 'Uma cortesia ou um desconto chegou ao fim (automático)',
  'assinatura.cortesia_pausada': 'Cobrança pausada: a rede não tem nada a pagar (automático)',
  'assinatura.cortesia_religada': 'Cobrança religada depois da cortesia (automático)',
  'assinatura.cortesia_sem_cobranca': 'A cortesia acabou e a cobrança NÃO religou — ligar à mão (automático)',
  'assinatura.teste_estendido': 'Estendeu o período de teste',
  'assinatura.em_dia':          'Marcou a assinatura como em dia',
  'assinatura.cancelada':       'Cancelou a assinatura',
  'assinatura.reaberta':        'Reabriu a assinatura',
  'assinatura.cobranca_ativada': 'Ativou a cobrança no Asaas',
  'assinatura.sincronizada':    'Sincronizou a cobrança com o Asaas',
  'assinatura.contestacao':     'Estorno ou contestação de um pagamento (automático)',
  // Os da rede e do cron que a tela mostrava com o nome técnico (o Heitor, 17/12:
  // "pode ... corrigir os rótulos da assinatura").
  'assinatura.pela_rede':       'Mudou a assinatura pela Assinatura da rede',
  'assinatura.agendado_aplicado': 'A mudança agendada da assinatura passou a valer (automático)',
  'assinatura.agendado_com_erro': 'A mudança agendada da assinatura não se aplicou (automático)',
  'assinatura.cobranca_religada': 'Cobrança religada: o cancelamento agendado saiu (automático)',
  'assinatura.cobranca_encerrada_pelo_cron': 'Cobrança encerrada no Asaas: a assinatura foi cancelada (automático)',
  'assinatura.proporcional_orfao_removido': 'Cobrança do proporcional removida: a troca mudou antes de ser guardada (automático)',
  // O plano menor (R120, o Heitor, 17/12): a Admin da rede escolheu o que fica, e o resto foi desativado.
  'assinatura.escolha_do_plano': 'Escolheu o que fica no plano e desativou o resto',
  'plano.salvo':        'Salvou um plano do catálogo',
  'plataforma.configurada': 'Alterou as configurações da plataforma',
  'teste.anotado':      'Anotou o acompanhamento do período de teste',
  'teste.anotacao_editada': 'Editou uma anotação do acompanhamento do período de teste',
  'teste.anotacao_apagada': 'Apagou uma anotação do acompanhamento do período de teste',
  'webhook.criado':     'Criou um webhook do sistema',
  'webhook.editado':    'Editou um webhook do sistema',
  'webhook.apagado':    'Apagou um webhook do sistema',
  'webhook.reenviado':  'Reenviou um envio de webhook que falhou',
  'webhook.teste':      'Enviou um teste de webhook',
  'custo.lancado':      'Lançou um custo da plataforma',
  'custo.editado':      'Editou um custo da plataforma',
  'custo.apagado':      'Apagou um custo da plataforma',
  'emails.editado':     'Editou um e-mail do teste grátis',
  'emails.original':    'Voltou um e-mail do teste grátis ao original',
  'emails.ligados':     'Ligou os e-mails do teste grátis',
  'emails.desligados':  'Desligou os e-mails do teste grátis',
  'emails.prova':       'Enviou a si mesmo um teste dos e-mails do teste grátis',
  'conversas.conectado':    'Abriu a conexão do WhatsApp das Conversas',
  'conversas.desconectado': 'Desconectou o WhatsApp das Conversas',
  'conversas.removido':     'Removeu o WhatsApp das Conversas',
  'conversas.rede':         'Trocou a rede de uma conversa do WhatsApp',
}

/**
 * O tipo do registro da mudança AUTOMÁTICA da situação da assinatura (o
 * pagamento, a regra do cron). A passagem para o atraso era
 * `assinatura.alterada`, que se lê "Alterou o plano ou o valor da assinatura"
 * (o Heitor, 17/12, fora da lista): agora é o fato, `assinatura.em_atraso`.
 */
export function tipoDaMudancaAutomatica(para: string): TipoDeRegistroDaPlataforma {
  return para === 'suspended' ? 'rede.suspensa_automatico'
    : para === 'active' ? 'rede.reativada_pagamento'
    : para === 'past_due' ? 'assinatura.em_atraso'
    : 'assinatura.alterada'
}

type DadosDoRegistro = Record<string, unknown> | null | undefined

const ROTULO_DO_PEDIDO_DA_REDE: Record<string, string> = {
  escolha:  'Escolheu o plano da assinatura',
  sobe:     'Trocou de plano',
  desce:    'Pediu para descer de plano',
  cancela:  'Pediu o cancelamento da assinatura',
  desfaz:   'Desfez a mudança agendada da assinatura',
}

/**
 * O rótulo do registro para a tela. O registro de antes de 17/12 da passagem
 * automática para o atraso (`assinatura.alterada`, sem ADMIN, para `past_due`)
 * diz o fato, como o de agora.
 */
export function rotuloDoRegistro(kind: string, dados: DadosDoRegistro): string {
  const origem = dados?.origem
  if (kind === 'assinatura.alterada' && dados?.para === 'past_due' && (origem === 'regra' || origem === 'pagamento')) {
    return ROTULO_DO_REGISTRO['assinatura.em_atraso']
  }
  // O pedido da rede diz o que ela pediu (o tipo de `private.assinatura_rede_decidir`).
  const pedido = typeof dados?.tipo === 'string' ? ROTULO_DO_PEDIDO_DA_REDE[dados.tipo] : undefined
  if (kind === 'assinatura.pela_rede' && pedido) return pedido
  const rotulo = ROTULO_DO_REGISTRO[kind as TipoDeRegistroDaPlataforma] ?? kind
  return kind.startsWith('emails.') && typeof dados?.numero === 'number' ? `${rotulo} (e-mail ${dados.numero})` : rotulo
}

/**
 * Quem fez (o Heitor, 17/12, fora da lista): a pessoa da plataforma pelo nome;
 * o que a própria rede pediu (origem `clinica`), pelo nome de quem pediu; o
 * que o sistema fez sozinho, "automático". Configurações → Suporte dizia
 * "Suporte" no automático, e o sistema dizia "automático" no da rede.
 */
export function autorDoRegistro(r: { platform_staff: { name: string } | null; dados?: DadosDoRegistro }): string {
  if (r.platform_staff?.name) return r.platform_staff.name
  const ator = r.dados?.ator as { nome?: unknown } | undefined
  if (r.dados?.origem === 'clinica' && typeof ator?.nome === 'string' && ator.nome.trim()) return ator.nome.trim()
  return 'automático'
}

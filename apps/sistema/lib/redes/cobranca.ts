import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, lerTodas, tentar } from '@estetica-os/nucleo/lib/db'
import {
  garantirCliente, criarAssinatura, atualizarValorDaAssinatura, removerAssinatura, cobrancasDaAssinatura, atualizarCliente,
  encerrarAssinaturaEm, removerCobranca, cobrancaPelaReferencia,
  type CobrancaDoAsaas,
} from '@/lib/asaas/cliente'
import { depoisDaMudanca, lerAssinatura, registrarAutomatico, type AssinaturaLida, type Expirar } from '@estetica-os/nucleo/lib/redes/assinatura'
import { lerAdicionais, pendentesNoAsaas, type AdicionaisContratados } from '@estetica-os/nucleo/lib/planos/adicionais'
import { tagDaRede } from '@estetica-os/nucleo/lib/redes/cache'
import { aplicarEscolhaNoAppDaRede } from '@estetica-os/nucleo/lib/plataforma/escolha-no-app-da-rede'
import { avisarQuemAdministraARede } from '@estetica-os/nucleo/lib/suporte/avisos'
import { oQueMudouNosAdicionais } from '@/lib/redes/texto-do-agendado'

/**
 * A COBRANÇA da assinatura de uma rede — o que fala com o Asaas. Só a
 * administração do sistema (o /sistema, o webhook do Asaas e o cron
 * `assinaturas`) carrega este arquivo. A leitura e o "depois da mudança"
 * moram em `lib/redes/assinatura.ts`.
 */

/** "BellarisOS — plano Pro + 2 conexões de WhatsApp + Copilot": o que a fatura diz que cobra. */
function descricaoDaAssinatura(planoNome: string | null, adicionais: AdicionaisContratados = {}): string {
  const extras: string[] = []
  const w = adicionais.whatsapp?.quantidade ?? 0
  if (w) extras.push(w === 1 ? '1 conexão de WhatsApp' : `${w} conexões de WhatsApp`)
  if (adicionais.copilot) extras.push('Copilot')
  return `BellarisOS${planoNome ? ` — plano ${planoNome}` : ''}${extras.map(e => ` + ${e}`).join('')}`
}

/** O dia de hoje em São Paulo (AAAA-MM-DD): o dia das faturas. */
export function hojeEmSP(): string {
  return diaEmSP(new Date())
}

/** O dia (AAAA-MM-DD) de um instante no fuso de São Paulo. */
export function diaEmSP(instante: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(instante))
}

/**
 * A PRÓXIMA fatura (desenho de 2026-12-09): o valor que o Asaas deve cobrar no
 * próximo vencimento. Com uma descida agendada, já é o menor (o retrato só
 * muda na data); com um cancelamento agendado, zero. É `valor_proximo_centavos`,
 * mantido pelo gatilho; o plano e os adicionais da descrição seguem o agendado.
 */
interface ProximaFatura { valorCentavos: number; cancelarAgendado: boolean; planoId: string | null; adicionais: AdicionaisContratados }

async function lerProximaFatura(tenantId: string): Promise<ProximaFatura | null> {
  const s = await ler(createAdminClient().from('tenant_subscriptions')
    .select('valor_proximo_centavos, valor_total_centavos, plan_id, adicionais, agendado')
    .eq('tenant_id', tenantId).maybeSingle(), 'ler a próxima fatura') as {
      valor_proximo_centavos: number | null; valor_total_centavos: number | null; plan_id: string | null; adicionais: unknown
      agendado: { plan_id?: string; adicionais?: unknown; cancelar?: boolean } | null
    } | null
  if (!s) return null
  const ag = s.agendado && typeof s.agendado === 'object' ? s.agendado : null
  return {
    valorCentavos: s.valor_proximo_centavos ?? s.valor_total_centavos ?? 0,
    cancelarAgendado: ag?.cancelar === true,
    planoId: ag?.plan_id ?? s.plan_id,
    adicionais: lerAdicionais(ag && 'adicionais' in ag ? ag.adicionais : s.adicionais),
  }
}

async function descricaoDaProxima(p: ProximaFatura): Promise<string> {
  const plano = p.planoId
    ? await ler(createAdminClient().from('platform_plans').select('nome').eq('id', p.planoId).maybeSingle(), 'ler o plano') as { nome: string } | null
    : null
  return descricaoDaAssinatura(plano?.nome ?? null, p.adicionais)
}

/** Estorno e contestação: o dinheiro voltou depois de pago — a plataforma precisa saber. */
const EVENTOS_DE_CONTESTACAO = new Set([
  'PAYMENT_REFUNDED', 'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE',
  'PAYMENT_AWAITING_CHARGEBACK_REVERSAL', 'PAYMENT_RECEIVED_IN_CASH_UNDONE',
])

/** Aplica uma cobrança do Asaas (webhook ou reconciliação). */
export async function aplicarCobranca(cobranca: CobrancaDoAsaas | Record<string, unknown>, evento: string, expirar: Expirar) {
  const r = await gravar(createAdminClient().rpc('assinatura_aplicar_cobranca', { p_payment: cobranca, p_evento: evento }),
    'aplicar a cobrança') as { tenant_id?: string; antes?: string; depois?: string; ignorado?: string } | null
  // O primeiro pagamento no teste (adiantado): o plano escolhido passa a valer
  // já (desenho de 2026-12-09). A reivindicação da linha está no banco: o
  // evento repetido não acha mais nada a aplicar.
  if (r?.tenant_id && r.antes === 'trial' && r.depois === 'active') {
    try {
      await aplicarAgendadas({ tenantId: r.tenant_id, antecipar: true }, 'pagamento', expirar)
    } catch (e) {
      // Sem a antecipação, o plano vale no fim do teste (o cron aplica). Fica registrado.
      const motivo = (e as Error).message
      console.error('[assinatura] aplicar o plano escolhido no pagamento:', r.tenant_id, motivo)
      await registrarAutomatico('assinatura.agendado_com_erro', r.tenant_id, { erro: motivo, origem: 'pagamento' })
    }
  }
  if (r?.tenant_id && r.depois) await depoisDaMudanca(r.tenant_id, r.antes ?? null, r.depois, 'pagamento', expirar)
  // Estorno/contestação: fica no registro da rede e na auditoria do /sistema
  // (a situação não muda sozinha — quem decide é o admin).
  if (r?.tenant_id && EVENTOS_DE_CONTESTACAO.has(evento)) {
    try {
      await registrarAutomatico('assinatura.contestacao', r.tenant_id, {
        evento, cobranca: (cobranca as { id?: string }).id ?? null, valor: (cobranca as { value?: number }).value ?? null,
      })
    } catch (e) { console.error('[assinatura] registro da contestação:', (e as Error).message) }
  }
  return r
}

/**
 * Liga a cobrança no Asaas: o cliente (procurado antes de criar) e a
 * assinatura mensal, com o valor RETRATADO na rede e o primeiro vencimento
 * escolhido (o fim do teste, em geral).
 */
export async function ativarCobranca(tenantId: string, primeiroVencimento: string): Promise<void> {
  const a = await lerAssinatura(tenantId)
  if (!a) throw new Error('Rede não encontrada.')
  if (!a.assinatura) throw new Error('Defina o plano da rede antes de ativar a cobrança.')
  if (a.assinatura.cobranca === 'ativa' && a.assinatura.asaasSubscriptionId) throw new Error('A cobrança já está ativa.')
  const proxima = await lerProximaFatura(tenantId)
  if (!proxima || proxima.valorCentavos <= 0) throw new Error('A assinatura está com valor zero.')
  const admin = createAdminClient()
  // TRAVA: dois cliques (ou duas abas) não criam duas assinaturas — cobraria
  // em dobro. Quem marca `ativando_em` primeiro leva; a marca vence em 2 min
  // (uma tentativa que caiu no meio não trava para sempre).
  const doisMinutos = new Date(Date.now() - 2 * 60_000).toISOString()
  const { data: trava, error: eTrava } = await admin.from('tenant_subscriptions')
    .update({ ativando_em: new Date().toISOString() })
    .eq('tenant_id', tenantId).neq('cobranca', 'ativa')
    .or(`ativando_em.is.null,ativando_em.lt.${doisMinutos}`)
    .select('tenant_id')
  if (eTrava) throw new Error(`Não consegui reservar a ativação: ${eTrava.message}`)
  if (!trava?.length) throw new Error('A cobrança já está sendo ligada (ou já está ativa).')
  try {
    await ligarNoAsaas(tenantId, a, proxima, primeiroVencimento)
  } finally {
    await tentar(admin.from('tenant_subscriptions').update({ ativando_em: null }).eq('tenant_id', tenantId), 'soltar a trava da ativação')
  }
}

async function ligarNoAsaas(tenantId: string, a: AssinaturaLida, proxima: ProximaFatura, primeiroVencimento: string): Promise<void> {
  if (!a.assinatura) return
  const admin = createAdminClient()
  const cliente = a.assinatura.asaasCustomerId ?? await garantirCliente({
    id: a.rede.id, nome: a.rede.nome, documento: a.rede.documento, email: a.rede.email, telefone: a.rede.telefone,
  })
  // O id do cliente fica gravado já: se a assinatura falhar, a próxima
  // tentativa não cria outro cliente.
  await gravar(admin.from('tenant_subscriptions').update({ asaas_customer_id: cliente, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId).select('tenant_id').single(), 'guardar o cliente do Asaas')
  // O TOTAL da próxima fatura (plano + adicionais), e anotado como levado.
  const sub = await criarAssinatura({
    cliente, valorCentavos: proxima.valorCentavos, vencimento: primeiroVencimento,
    descricao: await descricaoDaProxima(proxima), redeId: tenantId,
  })
  await gravar(admin.from('tenant_subscriptions').update({
    asaas_subscription_id: sub.id, cobranca: 'ativa', cancelada_em: null, proximo_vencimento: primeiroVencimento,
    valor_no_asaas_centavos: proxima.valorCentavos,
    updated_at: new Date().toISOString(),
  }).eq('tenant_id', tenantId).select('tenant_id').single(), 'guardar a assinatura do Asaas')
}

/**
 * Leva ao Asaas o valor novo da assinatura — o TOTAL da PRÓXIMA fatura, plano
 * + adicionais (`valor_proximo_centavos`: com uma descida agendada, já o
 * menor) — quando a cobrança está ligada, e anota o que levou
 * (`valor_no_asaas_centavos`). Falhou: a anotação fica velha, e o cron do
 * sistema tenta de novo (`levarValoresPendentes`). Chamado pelo sistema e, a
 * pedido da clínica, por `/api/interno/levar-valor`.
 *
 * Com um cancelamento agendado (a próxima fatura é zero) e a assinatura ainda
 * ligada, é a remoção que não chegou ao Asaas: remove agora.
 */
export async function levarValorAoAsaas(tenantId: string): Promise<void> {
  // Duas levadas ao mesmo tempo (a clínica e o admin, ou o cron) podem chegar
  // ao Asaas fora de ordem: a de valor VELHO por último. Por isso, depois de
  // levar, relê o total — mudou no meio, leva de novo — e só anota o valor
  // levado se o total ainda for ele (um update condicional).
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const a = await lerAssinatura(tenantId)
    const proxima = await lerProximaFatura(tenantId)
    if (!a?.assinatura || !proxima) return
    // Pausada por cortesia e voltou a ter valor (a cortesia acabou, a clínica
    // contratou algo): a cobrança volta sozinha (verificação de 2026-10-07).
    if (a.assinatura.cobranca === 'cortesia') {
      if (proxima.valorCentavos > 0) await religarDepoisDaCortesia(tenantId)
      return
    }
    if (!a.assinatura.asaasSubscriptionId || a.assinatura.cobranca !== 'ativa') return
    if (proxima.cancelarAgendado) {
      await removerAssinaturaDaRede(tenantId)
      return
    }
    const total = proxima.valorCentavos
    // Nada a cobrar: o Asaas não cobra R$ 0. Com plano, é a rede de cortesia —
    // a cobrança PAUSA (não é cancelamento) e volta sozinha. Sem plano, é erro
    // de quem definiu o valor: aparece, não some em silêncio.
    if (total <= 0) {
      if (!a.assinatura.planoId) throw new Error('A assinatura ficou sem plano e sem valor: o Asaas não cobra R$ 0,00. Defina o valor ou cancele a assinatura.')
      await pausarPorCortesia(tenantId, a.assinatura.asaasSubscriptionId)
      return
    }
    await atualizarValorDaAssinatura(a.assinatura.asaasSubscriptionId, total, await descricaoDaProxima(proxima))
    const anotada = await gravar(createAdminClient().from('tenant_subscriptions').update({ valor_no_asaas_centavos: total })
      .eq('tenant_id', tenantId).eq('valor_proximo_centavos', total).select('tenant_id'), 'anotar o valor levado ao Asaas') as unknown[] | null
    if ((anotada ?? []).length) return
  }
  // Três voltas e o total ainda mudando: fica pendente, e o cron leva.
  console.error('[cobranca] o total mudou durante a levada ao Asaas; fica para o cron:', tenantId)
}

/**
 * A reserva do cron: as assinaturas ligadas cujo total mudou e não chegou ao
 * Asaas (o pedido da clínica que falhou, o Asaas fora do ar). Devolve quantas
 * levou; a que falha de novo fica para a próxima passagem.
 */
export async function levarValoresPendentes(): Promise<number> {
  // As ligadas e as pausadas por cortesia (que religam se voltaram a ter valor).
  // O que se compara é a PRÓXIMA fatura (`valor_proximo_centavos`): a descida
  // agendada já vai ao Asaas, e o cancelamento agendado (zero) remove. A rede
  // cancelada fica de fora: a cobrança dela se encerra, não muda de valor
  // (`encerrarCobrancasDeCanceladas`).
  const ligadas = await lerTodas((de, ate) => createAdminClient().from('tenant_subscriptions')
    .select('tenant_id, cobranca, valor_proximo_centavos, valor_no_asaas_centavos, tenants!inner(plan_status)')
    .in('cobranca', ['ativa', 'cortesia']).neq('tenants.plan_status', 'canceled')
    .order('tenant_id').range(de, ate), 'buscar as assinaturas ligadas') as
    { tenant_id: string; cobranca: string; valor_proximo_centavos: number; valor_no_asaas_centavos: number | null }[]
  let levadas = 0
  const linhas = ligadas.map(l => ({ ...l, valor_total_centavos: l.valor_proximo_centavos }))
  for (const tenantId of pendentesNoAsaas(linhas)) {
    try { await levarValorAoAsaas(tenantId); levadas++ } catch (e) {
      console.error('[cobranca] levar o valor pendente:', tenantId, (e as Error).message)
    }
  }
  return levadas
}

/**
 * A rede de cortesia (nada a pagar): a assinatura no Asaas sai (lá não se
 * cobra R$ 0) e a cobrança fica 'cortesia' — uma PAUSA: sem cancelada_em (não
 * entra em "canceladas no mês"), sem próximo vencimento.
 */
async function pausarPorCortesia(tenantId: string, asaasSubscriptionId: string): Promise<void> {
  await removerAssinatura(asaasSubscriptionId)
  await gravar(createAdminClient().from('tenant_subscriptions').update({
    cobranca: 'cortesia', asaas_subscription_id: null, proximo_vencimento: null, valor_no_asaas_centavos: null,
    updated_at: new Date().toISOString(),
  }).eq('tenant_id', tenantId).select('tenant_id'), 'pausar a cobrança pela cortesia')
  await registrarAutomatico('assinatura.cortesia_pausada', tenantId, { asaasSubscriptionId })
}

/**
 * A cortesia acabou (ou a clínica contratou algo pago): liga a cobrança de
 * novo, com o primeiro vencimento daqui a 3 dias; com um mês pago que vai
 * além disso, no fim dele (os dias pagos não se cobram outra vez). Não deu
 * (sem CPF/CNPJ, o Asaas recusou): a cobrança vira "sem cobrança" — o painel
 * conta — e fica registrado; o erro sobe para quem pediu ver.
 */
async function religarDepoisDaCortesia(tenantId: string): Promise<void> {
  const vencimento = await primeiroVencimentoSemDobra(tenantId, diaEmSP(new Date(Date.now() + 3 * 86_400_000)))
  try {
    await ativarCobranca(tenantId, vencimento)
    await registrarAutomatico('assinatura.cortesia_religada', tenantId, { primeiroVencimento: vencimento })
  } catch (e) {
    const motivo = (e as Error).message
    await gravar(createAdminClient().from('tenant_subscriptions').update({ cobranca: 'sem_cobranca', updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId).eq('cobranca', 'cortesia').select('tenant_id'), 'marcar a rede sem cobrança')
    await registrarAutomatico('assinatura.cortesia_sem_cobranca', tenantId, { motivo })
    throw new Error(`A cortesia acabou, mas a cobrança não religou: ${motivo}`)
  }
}

/**
 * O primeiro vencimento de uma cobrança que religa: o `minimo` pedido, ou o
 * fim do mês já pago, o que vier depois (`assinatura_fim_do_ciclo_pago`).
 */
async function primeiroVencimentoSemDobra(tenantId: string, minimo: string): Promise<string> {
  const fim = await ler(createAdminClient().rpc('assinatura_fim_do_ciclo_pago', { p_tenant: tenantId, p_hoje: hojeEmSP() }),
    'ler o fim do mês pago') as string | null
  return fim && fim > minimo ? fim : minimo
}

/**
 * A equipe do sistema refez a assinatura (`definirAssinatura`) de uma rede
 * com o cancelamento agendado: o agendado saiu, então a rede segue, e a
 * cobrança que o cancelamento tinha tirado do Asaas volta. O primeiro
 * vencimento é a data em que o cancelamento valeria (o fim do mês pago), como
 * no desfazer da rede. Sem nada a cobrar (cortesia), a cobrança só deixa de
 * estar cancelada. Devolve se religou.
 */
export async function religarSeOCancelamentoSaiu(
  tenantId: string,
  antes: { agendado: unknown; agendado_vale_em: string | null; cobranca: string } | null,
): Promise<boolean> {
  const cancelava = !!antes?.agendado && typeof antes.agendado === 'object' && (antes.agendado as { cancelar?: unknown }).cancelar === true
  if (!cancelava || antes!.cobranca !== 'cancelada') return false
  const admin = createAdminClient()
  const agora = await ler(admin.from('tenant_subscriptions').select('cobranca, agendado, tenants!inner(plan_status)').eq('tenant_id', tenantId).maybeSingle(),
    'ler a assinatura') as { cobranca: string; agendado: unknown; tenants: { plan_status: string } } | null
  if (!agora || agora.cobranca !== 'cancelada' || agora.agendado || agora.tenants.plan_status === 'canceled') return false
  const proxima = await lerProximaFatura(tenantId)
  if (!proxima || proxima.valorCentavos <= 0) {
    await gravar(admin.from('tenant_subscriptions').update({ cobranca: 'sem_cobranca', cancelada_em: null, updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId).eq('cobranca', 'cancelada').select('tenant_id'), 'tirar a cobrança de cancelada')
    return true
  }
  const hoje = hojeEmSP()
  const valeEm = antes!.agendado_vale_em ? diaEmSP(antes!.agendado_vale_em) : hoje
  const vencimento = await primeiroVencimentoSemDobra(tenantId, valeEm > hoje ? valeEm : hoje)
  await ativarCobranca(tenantId, vencimento)
  await registrarAutomatico('assinatura.cobranca_religada', tenantId, { primeiroVencimento: vencimento, motivo: 'o cancelamento agendado saiu' })
  return true
}

/**
 * A rede cancelou (no teste ou em dia): a assinatura sai do Asaas já (não gera
 * a próxima fatura; as em aberto somem lá) e a cobrança fica 'cancelada', sem
 * o id. A situação da rede vira `canceled` só na data, pelo cron. Com a
 * cobrança assim, desfazer o cancelamento religa (`assinatura_rede_pedir`).
 */
export async function removerAssinaturaDaRede(tenantId: string): Promise<void> {
  const a = await lerAssinatura(tenantId)
  const id = a?.assinatura?.asaasSubscriptionId
  if (!id || a?.assinatura?.cobranca !== 'ativa') return
  await removerAssinatura(id)
  await gravar(createAdminClient().from('tenant_subscriptions').update({
    cobranca: 'cancelada', asaas_subscription_id: null, cancelada_em: new Date().toISOString(),
    proximo_vencimento: null, valor_no_asaas_centavos: null, updated_at: new Date().toISOString(),
  }).eq('tenant_id', tenantId).eq('asaas_subscription_id', id).select('tenant_id'), 'marcar a assinatura removida')
}

/**
 * A rede cancelou EM ATRASO: o acesso acabou, mas a dívida não. A assinatura
 * não é removida (o DELETE apagaria as vencidas): ela recebe a data limite de
 * hoje (`endDate`), e só as faturas em aberto que ainda não venceram saem. A
 * vencida segue no Asaas, cobrável. A cobrança fica 'cancelada' com o id (o
 * pagamento da vencida ainda chega pelo webhook).
 */
export async function encerrarMantendoVencidas(tenantId: string): Promise<void> {
  const a = await lerAssinatura(tenantId)
  const id = a?.assinatura?.asaasSubscriptionId
  if (!id || a?.assinatura?.cobranca !== 'ativa') return
  const hoje = hojeEmSP()
  await encerrarAssinaturaEm(id, hoje)
  for (const c of await cobrancasDaAssinatura(id)) {
    if (!c.deleted && c.status === 'PENDING' && c.dueDate >= hoje) await removerCobranca(c.id)
  }
  await gravar(createAdminClient().from('tenant_subscriptions').update({
    cobranca: 'cancelada', cancelada_em: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('tenant_id', tenantId).eq('asaas_subscription_id', id).select('tenant_id'), 'marcar a assinatura encerrada')
}

/**
 * A reserva do cron para o cancelamento que não chegou ao Asaas: a rede já
 * está `canceled`, a cobrança ainda 'ativa' e `cancelada_em` gravado (o
 * cancelamento pela rede e o agendado aplicado gravam; ligar a cobrança de
 * novo, pelo sistema, zera). Encerra mantendo as vencidas, e registra cada uma.
 * Devolve quantas encerrou.
 */
export async function encerrarCobrancasDeCanceladas(): Promise<number> {
  const linhas = await ler(createAdminClient().from('tenant_subscriptions')
    .select('tenant_id, asaas_subscription_id, tenants!inner(plan_status)')
    .eq('cobranca', 'ativa').not('asaas_subscription_id', 'is', null).not('cancelada_em', 'is', null)
    .eq('tenants.plan_status', 'canceled')
    .limit(50), 'buscar as canceladas com a cobrança ligada') as { tenant_id: string; asaas_subscription_id: string }[] | null
  let encerradas = 0
  for (const l of linhas ?? []) {
    try {
      await encerrarMantendoVencidas(l.tenant_id)
      encerradas++
    } catch (e) {
      console.error('[cobranca] encerrar a cobrança da cancelada:', l.tenant_id, (e as Error).message)
      continue
    }
    try {
      await registrarAutomatico('assinatura.cobranca_encerrada_pelo_cron', l.tenant_id, { asaasSubscriptionId: l.asaas_subscription_id })
    } catch (e) { console.error('[cobranca] registrar o encerramento:', l.tenant_id, (e as Error).message) }
  }
  return encerradas
}

/** O texto do sino quando o agendado não se aplica: o erro do banco fica no registro. */
const AVISO_DO_AGENDADO_COM_ERRO = 'Não conseguimos aplicar a mudança agendada da sua assinatura. A equipe do BellarisOS já foi avisada.'

/**
 * O mesmo erro, para o mesmo agendado, já foi registrado e avisado (o último
 * registro do agendado desta rede é ele)? O agendado que o banco não aplica
 * volta a cada hora: o registro e o sino só na primeira vez.
 */
async function erroJaRegistrado(tenantId: string, erro: string, agendado: unknown): Promise<boolean> {
  const ultimo = await ler(createAdminClient().from('platform_audit_log').select('kind, dados')
    .eq('tenant_id', tenantId).in('kind', ['assinatura.agendado_com_erro', 'assinatura.agendado_aplicado'])
    .order('at', { ascending: false }).limit(1).maybeSingle(), 'ler o último registro do agendado') as
    { kind: string; dados: { erro?: string; agendado?: unknown } | null } | null
  return ultimo?.kind === 'assinatura.agendado_com_erro' && ultimo.dados?.erro === erro
    && JSON.stringify(ultimo.dados?.agendado ?? null) === JSON.stringify(agendado ?? null)
}

/**
 * Aplica a mudança AGENDADA (`assinaturas_aplicar_agendadas`): o cron, na data,
 * e o primeiro pagamento no teste (`antecipar`). Para cada rede aplicada: o
 * cache expira, fica registrado, e a Admin da rede é avisada no sino quando o
 * plano muda ("Seu plano agora é o Essencial."), quando o cancelamento chega
 * ao fim e quando algo não se aplicou (um texto fixo no sino, uma vez por
 * erro; o erro do banco fica no registro).
 */
export async function aplicarAgendadas(
  p: { tenantId?: string; antecipar?: boolean },
  origem: 'regra' | 'pagamento', expirar: Expirar,
): Promise<{ tenantId: string; de: string | null; para: string | null; erro: string | null }[]> {
  const admin = createAdminClient()
  // O retrato de ANTES (o plano e o agendado), para saber se o plano mudou:
  // só os que vão se aplicar agora (a rede pedida, ou os que chegaram à data;
  // 5 minutos de folga para o relógio do banco), em páginas.
  const folga = new Date(Date.now() + 5 * 60_000).toISOString()
  const antes = new Map((await lerTodas((de, ate) => {
    let c = admin.from('tenant_subscriptions').select('tenant_id, plan_id, adicionais, agendado').not('agendado', 'is', null)
    c = p.tenantId ? c.eq('tenant_id', p.tenantId) : c.lte('agendado_vale_em', folga)
    return c.order('tenant_id').range(de, ate)
  }, 'ler os agendados') as { tenant_id: string; plan_id: string | null; adicionais: unknown; agendado: Record<string, unknown> | null }[])
    .map(l => [l.tenant_id, l]))
  const linhas = await gravar(admin.rpc('assinaturas_aplicar_agendadas', {
    p_tenant: p.tenantId ?? null, p_antecipar: p.antecipar ?? false,
  }), 'aplicar os agendados') as { tenant_id: string; de: string | null; para: string | null; erro: string | null }[] | null

  const feitas = []
  for (const l of linhas ?? []) {
    feitas.push({ tenantId: l.tenant_id, de: l.de, para: l.para, erro: l.erro })
    try { await expirar(tagDaRede(l.tenant_id)) } catch (e) { console.error('[assinatura] cache da rede:', (e as Error).message) }
    try {
      const ag = antes.get(l.tenant_id)
      if (l.erro) {
        console.error('[assinatura] agendado com erro:', l.tenant_id, l.erro)
        if (!await erroJaRegistrado(l.tenant_id, l.erro, ag?.agendado ?? null)) {
          await registrarAutomatico('assinatura.agendado_com_erro', l.tenant_id, { erro: l.erro, aplicado: l.para !== null, agendado: ag?.agendado ?? null, origem })
          await avisarQuemAdministraARede(l.tenant_id, { title: 'Mudança na assinatura', body: AVISO_DO_AGENDADO_COM_ERRO })
        }
      }
      if (l.para === null) continue
      // A descida com a escolha do que fica (R122-2, o Heitor, 17/12): o app da rede desativa o
      // resto ('/api/interno/escolha-do-plano'). Falhou, o portão dele leva a Admin da rede à escolha.
      const escolha = ag?.agendado?.escolha
      if (escolha && typeof escolha === 'object') {
        const falha = await aplicarEscolhaNoAppDaRede(l.tenant_id, escolha)
        if (falha) console.error('[assinatura] a escolha do plano menor:', l.tenant_id, falha)
      }
      await registrarAutomatico('assinatura.agendado_aplicado', l.tenant_id, { de: l.de, para: l.para, agendado: ag?.agendado ?? null, origem })
      if (l.de !== l.para) await depoisDaMudanca(l.tenant_id, l.de, l.para, origem, expirar)
      if (l.para === 'canceled' && l.de !== 'canceled') {
        await avisarQuemAdministraARede(l.tenant_id, { title: 'Assinatura cancelada', body: 'A assinatura do BellarisOS terminou.' })
      }
      const planoNovo = typeof ag?.agendado?.plan_id === 'string' ? ag.agendado.plan_id : null
      // A escolha do teste já gravou o plano: ele passa a valer agora, e avisa igual.
      const daEscolha = ag?.agendado?.de_escolha === true && !ag.agendado.cancelar
      if ((planoNovo && planoNovo !== ag?.plan_id) || daEscolha) {
        const t = await ler(admin.from('tenants').select('plan_name').eq('id', l.tenant_id).maybeSingle(), 'ler o plano da rede') as { plan_name: string | null } | null
        if (t?.plan_name) await avisarQuemAdministraARede(l.tenant_id, { title: 'Plano alterado', body: `Seu plano agora é o ${t.plan_name}.` })
      } else if (ag?.agendado && 'adicionais' in ag.agendado && !planoNovo && !ag.agendado.cancelar) {
        const d = await ler(admin.from('tenant_subscriptions').select('adicionais').eq('tenant_id', l.tenant_id).maybeSingle(), 'ler os adicionais') as { adicionais: unknown } | null
        const texto = oQueMudouNosAdicionais(ag.adicionais as never, d?.adicionais as never)
        if (texto) await avisarQuemAdministraARede(l.tenant_id, { title: 'Assinatura alterada', body: texto })
      }
    } catch (e) {
      // Acessório: o agendado já está aplicado no banco.
      console.error('[assinatura] depois do agendado:', l.tenant_id, (e as Error).message)
    }
  }
  return feitas
}

/** A assinatura foi encerrada/inativada NO Asaas (pelo painel de lá). */
export async function assinaturaEncerradaNoAsaas(asaasSubscriptionId: string): Promise<void> {
  await gravar(createAdminClient().from('tenant_subscriptions').update({
    cobranca: 'cancelada', cancelada_em: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('asaas_subscription_id', asaasSubscriptionId).neq('cobranca', 'cancelada'), 'marcar a assinatura encerrada no Asaas')
}

/** Os dados da rede mudaram: o cliente no Asaas acompanha (se existe). */
export async function levarDadosAoAsaas(tenantId: string): Promise<void> {
  const a = await lerAssinatura(tenantId)
  if (!a?.assinatura?.asaasCustomerId) return
  await atualizarCliente(a.assinatura.asaasCustomerId, {
    nome: a.rede.nome, documento: a.rede.documento, email: a.rede.email, telefone: a.rede.telefone,
  })
}

/** Encerra a cobrança no Asaas (as cobranças em aberto somem lá). */
export async function encerrarCobranca(tenantId: string, junto: Record<string, unknown> = {}): Promise<void> {
  const a = await lerAssinatura(tenantId)
  if (a?.assinatura?.asaasSubscriptionId && a.assinatura.cobranca === 'ativa') {
    await removerAssinatura(a.assinatura.asaasSubscriptionId)
  }
  await gravar(createAdminClient().from('tenant_subscriptions').update({
    cobranca: 'cancelada', cancelada_em: new Date().toISOString(), updated_at: new Date().toISOString(), ...junto,
  }).eq('tenant_id', tenantId).select('tenant_id'), 'marcar a cobrança como cancelada')
}

/**
 * Reconcilia as faturas com o Asaas (o botão do admin e a reserva do cron):
 * as da assinatura e a avulsa do proporcional pendente (procurada pela
 * referência, a chave da troca), que sai de pendente quando paga.
 */
export async function sincronizarCobranca(tenantId: string, expirar: Expirar): Promise<number> {
  const a = await lerAssinatura(tenantId)
  const s = await ler(createAdminClient().from('tenant_subscriptions').select('proporcional_pendente').eq('tenant_id', tenantId).maybeSingle(),
    'ler o proporcional') as { proporcional_pendente: { chave?: string; asaas_payment_id?: string | null } | null } | null
  const chave = s?.proporcional_pendente?.asaas_payment_id ? s.proporcional_pendente.chave : undefined
  if (!a?.assinatura?.asaasSubscriptionId && !chave) throw new Error('A rede não tem cobrança no Asaas.')
  let n = 0
  if (a?.assinatura?.asaasSubscriptionId) {
    const id = a.assinatura.asaasSubscriptionId
    const cobrancas = await cobrancasDaAssinatura(id)
    for (const c of cobrancas) await aplicarCobranca({ ...c, subscription: c.subscription ?? id }, 'SINCRONIZACAO', expirar)
    n += cobrancas.length
  }
  if (chave) {
    const avulsa = await cobrancaPelaReferencia(chave)
    if (avulsa) { await aplicarCobranca({ ...avulsa, externalReference: avulsa.externalReference ?? chave }, 'SINCRONIZACAO', expirar); n++ }
  }
  return n
}

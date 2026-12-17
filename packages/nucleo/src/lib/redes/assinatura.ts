import 'server-only'
import { lerRecursos, adicionalCabeNoPlano, ADICIONAIS, type RecursosDoPlano, type OfertaDosAdicionais } from '../planos/recursos'
import { lerAdicionais, type AdicionaisContratados } from '../planos/adicionais'
import { lerCondicoes, type Condicoes } from '../planos/condicoes'
import { createAdminClient } from '../supabase/admin'
import { gravar, ler } from '../db'
import { tagDaRede } from './cache'
import { avisarQuemAdministraARede } from '../suporte/avisos'
import { rotuloDaSituacao } from './situacao'
import { tipoDaMudancaAutomatica, type TipoDeRegistroDaPlataforma } from '../plataforma/auditoria'

/**
 * A ASSINATURA de uma rede — a LEITURA (a clínica e a plataforma) e o que vem
 * depois de a situação mudar. O que fala com o Asaas mora em
 * `lib/redes/cobranca.ts`, que só a administração do sistema carrega: a
 * clínica não tem a chave nem o código da cobrança.
 *
 * Quem escreve a situação (`tenants.plan_status`) é a cobrança:
 *  - `assinatura_aplicar_cobranca` (banco) — cada cobrança do Asaas, recalculando
 *    a situação POR ESTADO (eventos chegam fora de ordem e repetidos);
 *  - `assinaturas_aplicar_regras` (banco, cron) — teste vencido e carência.
 * Depois de cada mudança, `depoisDaMudanca` expira o cache da rede (o portão
 * vale na próxima tela), avisa quem administra a rede e registra.
 */
/** Expira uma tag — aqui e, se for o caso, no processo que guarda o cache (ver expirar-no-app-da-rede). */
export type Expirar = (tag: string) => void | Promise<void>

export interface AssinaturaLida {
  rede: {
    id: string; nome: string; documento: string | null; email: string; telefone: string | null
    ativa: boolean; desligadaMotivo: string | null; planStatus: string | null; planName: string | null
    trialEndsAt: string | null; emAtrasoDesde: string | null; createdAt: string
  }
  assinatura: {
    planoId: string | null; valorCentavos: number
    /** 'cortesia': pausada porque nada se cobra (a rede de cortesia); volta sozinha quando houver valor. */
    cobranca: 'sem_cobranca' | 'ativa' | 'cancelada' | 'cortesia'
    asaasCustomerId: string | null; asaasSubscriptionId: string | null; proximoVencimento: string | null
    /** O RETRATO do que o plano inclui (lib/planos/recursos.ts); null = tudo liberado. */
    recursos: RecursosDoPlano | null
    /** O contratado além do plano (lib/planos/adicionais.ts), com o preço retratado. */
    adicionais: AdicionaisContratados
    /** Cortesia e desconto por item (lib/planos/condicoes.ts, 2026-10-07). */
    condicoes: Condicoes
    /** A mensalidade: cada item (o plano e os adicionais) já com a condição dele. É o que o Asaas cobra. */
    totalCentavos: number
    /** O que foi levado ao Asaas por último; diferente do total = pendente (o cron do sistema leva). */
    valorNoAsaasCentavos: number | null
    /** A próxima fatura: o total de agora, ou o do agendado (a descida) quando há um. */
    valorProximoCentavos: number
    /**
     * O que a REDE agendou para si (descida, adicional a menos, cancelamento ou o
     * plano escolhido no teste), com a data em que vale. `planoNome` é o plano que
     * passa a valer (null: só os adicionais mudam).
     */
    agendado: {
      planoNome: string | null; cancelar: boolean; motivo: string | null; valeEm: string
      /** É o plano escolhido no teste (ainda não vale): não se desfaz, e a tela diz só "Plano Pro a partir de 18/12". */
      escolha: boolean
    } | null
    /** A cobrança de dias já usados (subida no mês pago); `url` é a fatura, quando o Asaas já a criou. */
    proporcionalPendente: { valorCentavos: number; url: string | null } | null
    /**
     * O que o plano oferece HOJE à parte (o do catálogo, não o do retrato:
     * oferecer num plano vale para quem já o assina), só o que cabe no retrato.
     */
    oferta: OfertaDosAdicionais
  } | null
  faturas: {
    id: string; valorCentavos: number; vencimento: string; situacao: string; pagoEm: string | null
    url: string | null; removida: boolean
  }[]
}

export async function lerAssinatura(tenantId: string): Promise<AssinaturaLida | null> {
  const admin = createAdminClient()
  const [t, s, f] = await Promise.all([
    ler(admin.from('tenants')
      .select('id, name, document, email, phone, is_active, desligada_motivo, plan_status, plan_name, trial_ends_at, em_atraso_desde, created_at')
      .eq('id', tenantId).maybeSingle(), 'buscar a rede'),
    ler(admin.from('tenant_subscriptions')
      .select('plan_id, valor_centavos, cobranca, asaas_customer_id, asaas_subscription_id, proximo_vencimento, recursos, adicionais, condicoes, valor_total_centavos, valor_no_asaas_centavos, valor_proximo_centavos, agendado, agendado_vale_em, proporcional_pendente')
      .eq('tenant_id', tenantId).maybeSingle(), 'buscar a assinatura'),
    ler(admin.from('subscription_invoices')
      .select('id, valor_centavos, vencimento, situacao, pago_em, invoice_url, removida')
      .eq('tenant_id', tenantId).order('vencimento', { ascending: false }).limit(24), 'buscar as faturas'),
  ])
  if (!t) return null
  // A oferta de adicionais é a do plano no CATÁLOGO (2026-10-07).
  const doCatalogo = s?.plan_id
    ? await ler(admin.from('platform_plans').select('recursos').eq('id', s.plan_id).maybeSingle(), 'ler a oferta do plano') as { recursos: unknown } | null
    : null
  // O agendado: o plano que vale na data (o da própria linha, quando é a escolha do teste).
  const ag = (s?.agendado ?? null) as { plan_id?: string | null; cancelar?: boolean; motivo?: string | null; de_escolha?: boolean } | null
  const idDoPlanoAgendado = ag?.plan_id ?? (ag?.de_escolha && !ag.cancelar ? s?.plan_id : null) ?? null
  const planoAgendado = idDoPlanoAgendado
    ? await ler(admin.from('platform_plans').select('nome').eq('id', idDoPlanoAgendado).maybeSingle(), 'ler o plano agendado') as { nome: string } | null
    : null
  const pp = (s?.proporcional_pendente ?? null) as { valor_centavos?: number; invoice_url?: string | null } | null
  const retrato = s ? lerRecursos(s.recursos) : null
  const ofertado = lerRecursos(doCatalogo?.recursos ?? null)?.adicionais ?? {}
  const oferta: OfertaDosAdicionais = {}
  if (retrato) for (const a of ADICIONAIS) if (ofertado[a.chave] && adicionalCabeNoPlano(retrato, a.chave)) oferta[a.chave] = ofertado[a.chave]
  return {
    rede: {
      id: t.id, nome: t.name, documento: t.document, email: t.email, telefone: t.phone,
      ativa: t.is_active !== false, desligadaMotivo: t.desligada_motivo, planStatus: t.plan_status,
      planName: t.plan_name, trialEndsAt: t.trial_ends_at, emAtrasoDesde: t.em_atraso_desde, createdAt: t.created_at,
    },
    assinatura: s ? {
      planoId: s.plan_id, valorCentavos: s.valor_centavos, cobranca: s.cobranca,
      asaasCustomerId: s.asaas_customer_id, asaasSubscriptionId: s.asaas_subscription_id,
      proximoVencimento: s.proximo_vencimento, recursos: retrato, oferta,
      adicionais: lerAdicionais(s.adicionais), condicoes: lerCondicoes(s.condicoes), totalCentavos: s.valor_total_centavos ?? s.valor_centavos,
      valorNoAsaasCentavos: s.valor_no_asaas_centavos ?? null,
      valorProximoCentavos: s.valor_proximo_centavos ?? s.valor_total_centavos ?? s.valor_centavos,
      agendado: ag && s.agendado_vale_em
        ? {
            planoNome: planoAgendado?.nome ?? null, cancelar: ag.cancelar === true, motivo: ag.motivo ?? null,
            valeEm: s.agendado_vale_em, escolha: ag.de_escolha === true,
          }
        : null,
      proporcionalPendente: pp && typeof pp.valor_centavos === 'number'
        ? { valorCentavos: pp.valor_centavos, url: pp.invoice_url ?? null }
        : null,
    } : null,
    faturas: ((f ?? []) as { id: string; valor_centavos: number; vencimento: string; situacao: string; pago_em: string | null; invoice_url: string | null; removida: boolean }[])
      .map(x => ({ id: x.id, valorCentavos: x.valor_centavos, vencimento: x.vencimento, situacao: x.situacao,
        pagoEm: x.pago_em, url: x.invoice_url, removida: x.removida })),
  }
}

/** A fatura em aberto mais antiga, com link — o "Pagar" da clínica. */
export function faturaEmAberto(a: AssinaturaLida | null): AssinaturaLida['faturas'][number] | null {
  const abertas = (a?.faturas ?? []).filter(f => !f.removida && (f.situacao === 'PENDING' || f.situacao === 'OVERDUE'))
  return abertas.sort((x, y) => x.vencimento.localeCompare(y.vencimento))[0] ?? null
}

/** Registro automático (sem pessoa da plataforma): pagamento, regra do cron. */
export async function registrarAutomatico(kind: TipoDeRegistroDaPlataforma, tenantId: string, dados: Record<string, unknown>) {
  await gravar(createAdminClient().from('platform_audit_log').insert({ staff_id: null, tenant_id: tenantId, kind, dados }),
    'registrar a mudança automática da assinatura')
}

/**
 * O que vem DEPOIS de a situação mudar: o cache da rede expira (o portão
 * barra ou libera já na próxima tela), quem administra a rede é avisado, e as
 * mudanças automáticas ficam registradas. Acessório: falhar aqui não desfaz a
 * mudança, que já está gravada.
 */
export async function depoisDaMudanca(tenantId: string, de: string | null, para: string, origem: 'pagamento' | 'regra' | 'admin', expirar: Expirar) {
  if (de === para) return
  try { await expirar(tagDaRede(tenantId)) } catch (e) { console.error('[assinatura] cache da rede:', (e as Error).message) }
  try {
    if (origem !== 'admin') {
      // A passagem para o atraso diz o fato (o Heitor, 17/12, fora da lista).
      await registrarAutomatico(tipoDaMudancaAutomatica(para), tenantId, { de, para, origem })
    }
    const aviso = para === 'past_due'
      ? { title: 'Assinatura do BellarisOS em atraso', body: 'Há uma fatura em aberto. Regularize para não ter o acesso suspenso.' }
      : para === 'suspended'
        ? { title: 'Acesso ao BellarisOS suspenso', body: 'A assinatura ficou em atraso além do prazo. Pague a fatura em aberto para voltar.' }
        : para === 'active' && (de === 'past_due' || de === 'suspended')
          ? { title: 'Pagamento recebido', body: 'A assinatura do BellarisOS está em dia. Obrigado!' }
          : null
    if (aviso) await avisarQuemAdministraARede(tenantId, aviso)
  } catch (e) {
    console.error('[assinatura] depois da mudança:', (e as Error).message, rotuloDaSituacao(para))
  }
}

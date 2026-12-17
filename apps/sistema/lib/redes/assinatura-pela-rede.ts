import 'server-only'
import { revalidateTag } from 'next/cache'
import type { PedidoDaRede } from '@estetica-os/types'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { tagDaRede } from '@estetica-os/nucleo/lib/redes/cache'
import { depoisDaMudanca, registrarAutomatico } from '@estetica-os/nucleo/lib/redes/assinatura'
import { expirarNoAppDaRede } from '@estetica-os/nucleo/lib/plataforma/expirar-no-app-da-rede'
import { cobrancaPelaReferencia, cobrancasDaAssinatura, criarCobrancaAvulsa, removerCobranca } from '@/lib/asaas/cliente'
import {
  ativarCobranca, encerrarMantendoVencidas, hojeEmSP, levarValorAoAsaas, removerAssinaturaDaRede,
} from '@/lib/redes/cobranca'

/**
 * A REDE assina, troca de plano, mexe nos adicionais e cancela sozinha
 * (desenho de 2026-12-09). O app da rede pede (`/api/interno/assinatura`);
 * aqui o pedido vira gravação pelo banco (`assinatura_rede_pedir`, que decide
 * tudo e devolve o que levar ao Asaas) e depois chamada ao Asaas. O pedido
 * nunca traz valor: o valor sai do banco.
 *
 * - Recusa do banco e falha do Asaas voltam como `{ error }`, nunca lançadas.
 * - Gravado e o Asaas falhou: `{ ok, aviso }`, e o cron `assinaturas` leva
 *   depois (o valor, o proporcional, a remoção, o encerramento).
 * - CRIAR a assinatura (assinar, religar ao desfazer o cancelamento) que falha
 *   desfaz o pedido no banco: a escolha sem cobrança não teria quem a
 *   levasse, e o mesmo pedido de novo daria "nada a mudar". Assim, tentar de
 *   novo funciona (com outro CPF, por exemplo).
 */
export type ResultadoDoPedido = { ok: true; faturaUrl?: string; aviso?: string } | { error: string }

const AVISO_DO_ASAAS = 'Feito. A cobrança é atualizada em até uma hora.'

// Aqui e no app da rede, que guarda o cache da rede (o `buildContext` lê a cada tela).
const expirar = async (tag: string) => {
  revalidateTag(tag, { expire: 0 })
  await expirarNoAppDaRede([tag])
}

/** O que `assinatura_rede_pedir` devolve (supabase/migrations/20270124100002). */
interface RespostaDoBanco {
  tipo: string
  asaas: 'nada' | 'criar_assinatura' | 'levar_valor' | 'remover_assinatura' | 'encerrar_mantendo_vencidas' | 'religar'
  vencimento: string | null
  proporcional: { chave: string; valor_centavos: number } | null
  antes: string | null
  depois: string | null
  total_novo: number
  vale_em: string | null
}

/** As colunas que o pedido muda: o retrato antes dele, para desfazer quando criar a assinatura falha. */
const COLUNAS_DO_PEDIDO = 'plan_id, valor_centavos, recursos, adicionais, condicoes, agendado, agendado_vale_em, proporcional_pendente'

function paraOBanco(p: PedidoDaRede): Record<string, unknown> {
  switch (p.acao) {
    // A escolha do que fica no plano menor vai junto (R122-2): o banco a guarda com a descida.
    case 'plano': return { acao: 'plano', plano_id: p.planoId, ...(p.escolha ? { escolha: p.escolha } : {}) }
    case 'adicional': return { acao: 'adicional', chave: p.chave, quantidade: p.quantidade }
    case 'cancelar': return { acao: 'cancelar', motivo: p.motivo }
    case 'desfazer': return { acao: 'desfazer' }
  }
}

export async function atenderPedidoDaRede(
  tenantId: string, pedido: PedidoDaRede, ator: { id: string; nome: string },
): Promise<ResultadoDoPedido> {
  const admin = createAdminClient()
  // O que vai à auditoria: o pedido, sem o documento (só a marca de que veio).
  const pedidoNoRegistro = pedido.acao === 'plano'
    ? { acao: 'plano', planoId: pedido.planoId, ...(pedido.documento ? { comDocumento: true } : {}) }
    : pedido
  let documentoGravado = false
  try {
    const rede = await ler(admin.from('tenants').select('document, plan_name').eq('id', tenantId).maybeSingle(), 'buscar a rede') as
      { document: string | null; plan_name: string | null } | null
    if (!rede) return { error: 'Rede não encontrada.' }
    const antes = await ler(admin.from('tenant_subscriptions').select(`${COLUNAS_DO_PEDIDO}, cobranca`).eq('tenant_id', tenantId).maybeSingle(),
      'ler a assinatura') as (Record<string, unknown> & { cobranca: string }) | null

    // Sem CPF/CNPJ o Asaas não cobra: o formulário de assinar pede, e ele vai à rede antes.
    if (pedido.acao === 'plano' && !rede.document) {
      if (pedido.documento) {
        const gravou = await gravar(admin.from('tenants').update({ document: pedido.documento, updated_at: new Date().toISOString() })
          .eq('id', tenantId).is('document', null).select('id'), 'gravar o documento da rede') as unknown[] | null
        // Zero linhas: outro pedido gravou um documento no meio; esse não é deste pedido para devolver.
        documentoGravado = (gravou ?? []).length > 0
      } else if (antes?.cobranca !== 'ativa' && antes?.cobranca !== 'cortesia') {
        return { error: 'Informe o CPF ou CNPJ da rede para assinar.' }
      }
    }

    let r: RespostaDoBanco
    try {
      r = await gravar(admin.rpc('assinatura_rede_pedir', { p_tenant: tenantId, p_pedido: paraOBanco(pedido) }),
        'atender o pedido da rede') as RespostaDoBanco
    } catch (e) {
      if (documentoGravado) await devolverODocumento(tenantId, pedido.acao === 'plano' ? pedido.documento : undefined)
      return { error: mensagemDoErro(e) }
    }

    let faturaUrl: string | undefined
    let erroNoAsaas: string | null = null
    if (r.asaas === 'criar_assinatura' || r.asaas === 'religar') {
      try {
        await ativarCobranca(tenantId, r.vencimento!)
      } catch (e) {
        const motivo = mensagemDoErro(e)
        console.error('[assinatura-pela-rede] criar a assinatura:', tenantId, motivo)
        await desfazerOPedido(tenantId, antes, rede.plan_name)
        if (documentoGravado) await devolverODocumento(tenantId, pedido.acao === 'plano' ? pedido.documento : undefined)
        try {
          await registrar(tenantId, { pedido: pedidoNoRegistro, ator, r, erroNoAsaas: motivo, desfeito: true })
        } catch (err) { console.error('[assinatura-pela-rede] registro:', tenantId, mensagemDoErro(err)) }
        return { error: motivo }
      }
      faturaUrl = await primeiraFaturaEmAberto(tenantId)
    } else {
      try {
        if (r.asaas === 'levar_valor') await levarValorAoAsaas(tenantId)
        else if (r.asaas === 'remover_assinatura') await removerAssinaturaDaRede(tenantId)
        else if (r.asaas === 'encerrar_mantendo_vencidas') await encerrarMantendoVencidas(tenantId)
      } catch (e) {
        erroNoAsaas = mensagemDoErro(e)
        console.error('[assinatura-pela-rede] levar ao Asaas (o cron tenta de novo):', tenantId, r.asaas, erroNoAsaas)
      }
    }
    if (r.proporcional) {
      try {
        faturaUrl = (await levarProporcional(tenantId)) ?? faturaUrl
      } catch (e) {
        erroNoAsaas = mensagemDoErro(e)
        console.error('[assinatura-pela-rede] o proporcional (o cron tenta de novo):', tenantId, erroNoAsaas)
      }
    }

    try { await expirar(tagDaRede(tenantId)) } catch (e) { console.error('[assinatura-pela-rede] cache da rede:', mensagemDoErro(e)) }
    try {
      await registrar(tenantId, { pedido: pedidoNoRegistro, ator, r, erroNoAsaas })
    } catch (e) { console.error('[assinatura-pela-rede] registro:', tenantId, mensagemDoErro(e)) }
    if (r.antes !== r.depois && r.depois) await depoisDaMudanca(tenantId, r.antes, r.depois, 'pagamento', expirar)

    return { ok: true, ...(faturaUrl ? { faturaUrl } : {}), ...(erroNoAsaas ? { aviso: AVISO_DO_ASAAS } : {}) }
  } catch (e) {
    console.error('[assinatura-pela-rede]', tenantId, mensagemDoErro(e))
    return { error: mensagemDoErro(e) }
  }
}

async function registrar(tenantId: string, d: {
  pedido: unknown; ator: { id: string; nome: string }; r: RespostaDoBanco; erroNoAsaas: string | null; desfeito?: boolean
}) {
  // O adicional segue no registro de sempre (`assinatura.adicional`, origem `clinica`): o
  // desenho de 2026-12-09 pede "como `assinatura.adicional` já vai". O resto é `assinatura.pela_rede`.
  const kind = (d.pedido as { acao?: string }).acao === 'adicional' ? 'assinatura.adicional' : 'assinatura.pela_rede'
  const adicional = kind === 'assinatura.adicional'
    ? { chave: (d.pedido as { chave?: string }).chave, quantidade: (d.pedido as { quantidade?: number }).quantidade }
    : {}
  await registrarAutomatico(kind, tenantId, {
    ...adicional, origem: 'clinica', pedido: d.pedido, ator: d.ator, tipo: d.r.tipo, asaas: d.r.asaas,
    antes: d.r.antes, depois: d.r.depois, totalNovo: d.r.total_novo, valeEm: d.r.vale_em,
    proporcional: d.r.proporcional?.valor_centavos ?? null,
    ...(d.erroNoAsaas ? { erroNoAsaas: d.erroNoAsaas } : {}), ...(d.desfeito ? { desfeito: true } : {}),
  })
}

/**
 * Criar a assinatura falhou: o pedido sai do banco (o retrato de antes volta,
 * com a condição do plano, numa transação: `assinatura_rede_desfazer_pedido`).
 * Só se a cobrança não ficou ativa nem está sendo ligada (`ativando_em`) por
 * outro pedido no meio: desfazer por cima dele apagaria a assinatura que ele
 * acabou de criar no Asaas.
 */
async function desfazerOPedido(tenantId: string, antes: Record<string, unknown> | null, planNameAntes: string | null) {
  let retrato: Record<string, unknown> | null = null
  if (antes) {
    const { cobranca: _c, ...colunas } = antes
    void _c
    retrato = colunas
  }
  await gravar(createAdminClient().rpc('assinatura_rede_desfazer_pedido', { p_tenant: tenantId, p_antes: retrato, p_plan_name: planNameAntes }),
    'desfazer o pedido da rede')
}

/** O documento que ESTE pedido gravou volta a nulo; o que outro gravou depois fica. */
async function devolverODocumento(tenantId: string, documento: string | undefined) {
  if (!documento) return
  await gravar(createAdminClient().from('tenants').update({ document: null, updated_at: new Date().toISOString() })
    .eq('id', tenantId).eq('document', documento).select('id'), 'devolver o documento da rede')
}

/** O link da primeira fatura da assinatura recém-criada (o "Pagar" da tela). Acessório. */
async function primeiraFaturaEmAberto(tenantId: string): Promise<string | undefined> {
  try {
    const s = await ler(createAdminClient().from('tenant_subscriptions').select('asaas_subscription_id').eq('tenant_id', tenantId).maybeSingle(),
      'ler a assinatura') as { asaas_subscription_id: string | null } | null
    if (!s?.asaas_subscription_id) return undefined
    const abertas = (await cobrancasDaAssinatura(s.asaas_subscription_id))
      .filter(c => !c.deleted && (c.status === 'PENDING' || c.status === 'OVERDUE') && c.invoiceUrl)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    return abertas[0]?.invoiceUrl ?? undefined
  } catch (e) {
    console.error('[assinatura-pela-rede] a primeira fatura:', tenantId, mensagemDoErro(e))
    return undefined
  }
}

interface Proporcional {
  chave: string; valor_centavos: number; descricao: string; asaas_payment_id: string | null
  invoice_url?: string | null; criando_em?: string | null
}

/**
 * Leva ao Asaas a fatura PROPORCIONAL da troca (subida no mês pago): uma
 * cobrança avulsa no cliente da rede, vencendo hoje, com a chave da troca como
 * referência. Uma por troca:
 *  - a chave foi gravada pelo banco antes de chamar o Asaas;
 *  - antes de criar, procura pela referência (a criada cuja resposta se
 *    perdeu não vira outra);
 *  - `criando_em` reserva a criação por 2 minutos (o pedido e o cron juntos
 *    não criam duas).
 * Devolve o link da fatura (null sem proporcional pendente).
 */
export async function levarProporcional(tenantId: string): Promise<string | null> {
  const admin = createAdminClient()
  const s = await ler(admin.from('tenant_subscriptions').select('proporcional_pendente, asaas_customer_id').eq('tenant_id', tenantId).maybeSingle(),
    'ler o proporcional') as { proporcional_pendente: Proporcional | null; asaas_customer_id: string | null } | null
  const p = s?.proporcional_pendente
  if (!p?.chave) return null
  if (p.asaas_payment_id) return p.invoice_url ?? null
  if (!s?.asaas_customer_id) throw new Error('A rede não tem cliente no Asaas para a cobrança proporcional.')

  const semReserva: Proporcional = { chave: p.chave, valor_centavos: p.valor_centavos, descricao: p.descricao, asaas_payment_id: null }
  const doisMinutos = new Date(Date.now() - 2 * 60_000).toISOString()
  const reservado = await gravar(admin.from('tenant_subscriptions')
    .update({ proporcional_pendente: { ...semReserva, criando_em: new Date().toISOString() } })
    .eq('tenant_id', tenantId).eq('proporcional_pendente->>chave', p.chave).is('proporcional_pendente->>asaas_payment_id', null)
    .or(`proporcional_pendente->>criando_em.is.null,proporcional_pendente->>criando_em.lt.${doisMinutos}`)
    .select('tenant_id'), 'reservar a cobrança proporcional') as unknown[] | null
  if (!reservado?.length) return null

  try {
    const cobranca = await cobrancaPelaReferencia(p.chave) ?? await criarCobrancaAvulsa({
      cliente: s.asaas_customer_id, valorCentavos: p.valor_centavos, vencimento: hojeEmSP(),
      descricao: p.descricao, referencia: p.chave,
    })
    const gravado = await gravar(admin.from('tenant_subscriptions')
      .update({ proporcional_pendente: { ...semReserva, asaas_payment_id: cobranca.id, invoice_url: cobranca.invoiceUrl ?? null } })
      .eq('tenant_id', tenantId).eq('proporcional_pendente->>chave', p.chave).select('tenant_id'), 'guardar a cobrança proporcional') as unknown[] | null
    if (!gravado?.length) {
      // A troca mudou no meio (a equipe refez a assinatura, outro pedido): esta
      // cobrança não é de proporcional nenhum. Sai do Asaas, e fica registrado.
      console.error('[assinatura-pela-rede] a troca mudou antes de guardar o proporcional:', tenantId, cobranca.id)
      let removida = true
      try { await removerCobranca(cobranca.id) } catch (e) {
        removida = false
        console.error('[assinatura-pela-rede] remover a cobrança órfã:', tenantId, cobranca.id, mensagemDoErro(e))
      }
      await registrarAutomatico('assinatura.proporcional_orfao_removido', tenantId, {
        cobranca: cobranca.id, chave: p.chave, valor: p.valor_centavos, removida,
      }).catch(e => console.error('[assinatura-pela-rede] registro do órfão:', mensagemDoErro(e)))
      return null
    }
    return cobranca.invoiceUrl ?? null
  } catch (e) {
    // Solta a reserva: o cron tenta de novo.
    await gravar(admin.from('tenant_subscriptions').update({ proporcional_pendente: semReserva })
      .eq('tenant_id', tenantId).eq('proporcional_pendente->>chave', p.chave).is('proporcional_pendente->>asaas_payment_id', null)
      .select('tenant_id'), 'soltar a reserva do proporcional').catch(err => console.error('[assinatura-pela-rede] soltar a reserva:', mensagemDoErro(err)))
    throw e
  }
}

/** A reserva do cron: os proporcionais gravados que não chegaram ao Asaas. Devolve quantos levou. */
export async function levarProporcionaisPendentes(): Promise<number> {
  const linhas = await ler(createAdminClient().from('tenant_subscriptions').select('tenant_id')
    .not('proporcional_pendente', 'is', null).is('proporcional_pendente->>asaas_payment_id', null).limit(50),
  'buscar os proporcionais pendentes') as { tenant_id: string }[] | null
  let levados = 0
  for (const l of linhas ?? []) {
    try { if (await levarProporcional(l.tenant_id) !== null) levados++ } catch (e) {
      console.error('[assinatura-pela-rede] levar o proporcional pendente:', l.tenant_id, mensagemDoErro(e))
    }
  }
  return levados
}

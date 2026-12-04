'use server'

import { recusaDaFichaArquivada } from '@/lib/clientes/ficha-arquivada'
import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, alcancaUnidade, assertRecurso, podeReceber } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { umaVez, chaveDoEnvio } from '@/lib/envio-unico'
import { EntradaDaConfig, type ConfigFidelidade } from '@/lib/fidelidade/config'
import {
  configDaRede, saldoDoCliente, extratoDoCliente as lerExtrato, recompensasDaRede, vouchersDoCliente,
  type LinhaDoExtrato, type Recompensa, type VoucherDoCliente,
} from '@/lib/fidelidade/leitura'
import { EntradaDaRecompensa } from '@/lib/fidelidade/recompensa'
import { recusaDoAjusteDePontos } from '@/lib/fidelidade/pontos-acima-do-comum'
import { saidaDoVoucher } from '@/lib/estoque/baixa'
import { comNovaTentativa } from '@/lib/estoque/nova-tentativa'
import { avisarOMinimoDepois } from '@/lib/estoque/aviso-do-minimo'
import { voucherEmitido } from '@/lib/events/fidelidade'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { trocaNaComanda } from '@/lib/fidelidade/troca-na-comanda-leitura'
import type { TrocaNaComanda } from '@/lib/fidelidade/troca-na-comanda'

/**
 * Fidelidade — as ações da equipe. Todo export daqui é endpoint público
 * (CLAUDE.md §6): cada um confere a permissão E que o id recebido é da rede.
 *
 * Quem dá ponto de verdade é o banco: o ganho nasce no gatilho do pagamento
 * (`trg_fidelidade_ganho`) e o ajuste passa por `ajustar_pontos`, com a trava
 * do cliente. Nada aqui soma saldo.
 */

// ─── Configuração do programa ───────────────────────────────────────────────
// É configuração da rede toda: só a Admin da rede grava (o Heitor, 18/11, na
// auditoria das regras: "só pela conta admin"; antes bastava "A rede inteira").

export async function lerConfigFidelidade(): Promise<ConfigFidelidade> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')
  return configDaRede(ctx.tenantId!)
}

export async function salvarConfigFidelidade(entrada: unknown): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'fidelidade')
  // A fidelidade vale para a rede toda: só a Admin da rede (o Heitor, 18/11: "só pela conta admin").
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const lido = EntradaDaConfig.safeParse(entrada)
  if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Dados inválidos.' }
  const c = lido.data

  const atual = await configDaRede(ctx.tenantId!)

  // O prêmio por indicação em recompensa: a recompensa é desta rede (o id vem do navegador).
  if (c.indicacao_premio === 'RECOMPENSA') {
    const rec = await ler(createAdminClient().from('loyalty_rewards').select('id, is_active')
      .eq('id', c.indicacao_recompensa_id!).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'conferir a recompensa da indicação') as { id: string; is_active: boolean } | null
    if (!rec) return { error: 'Recompensa não encontrada.' }
    if (!rec.is_active) return { error: 'Esta recompensa está arquivada: escolha uma ativa para o prêmio por indicação.' }
  }

  try {
    await gravar(createAdminClient()
      .from('loyalty_configs')
      .upsert({
        tenant_id:       ctx.tenantId!,
        enabled:         c.enabled,
        earn_mode:       c.earn_mode,
        points_per_real: c.points_per_real,
        redeem_points_value: c.redeem_points_value,
        redeem_min_points:   c.redeem_min_points,
        redeem_max_pct:      c.redeem_max_pct,
        expiry_months:       c.expiry_months,
        birthday_bonus:      c.birthday_bonus,
        first_access_bonus:  c.first_access_bonus,
        client_redeem:       c.client_redeem,
        pontua_venda_de_produto: c.pontua_venda_de_produto,
        // O prêmio por indicação: o número e a recompensa ficam guardados com o prêmio desligado (religar devolve o que estava).
        indicacao_premio:        c.indicacao_premio,
        indicacao_pontos:        c.indicacao_pontos,
        indicacao_recompensa_id: c.indicacao_premio === 'RECOMPENSA' ? c.indicacao_recompensa_id : (atual.indicacao_recompensa_id ?? null),
        // Sem validade não há o que avisar: o aviso só se guarda junto dela.
        expiry_notice_days:  c.expiry_months == null ? null : c.expiry_notice_days,
        updated_at:      new Date().toISOString(),
        updated_by:      ctx.internalUserId,
      }, { onConflict: 'tenant_id' })
      .select('tenant_id')
      .single(), 'salvar a configuração da fidelidade')
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }

  revalidatePath('/admin/settings')
  return {}
}

// ─── Ajuste manual ──────────────────────────────────────────────────────────

export async function ajustarPontos(entrada: {
  clientId: string
  branchId: string
  pontos:   number
  motivo:   string
  /** A chave do envio (D10, lib/envio-unico.ts): o mesmo envio ajusta UMA vez. */
  envio?:   string | null
}): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'fidelidade')
  assertPermission(ctx, 'loyalty', 'MANAGE')
  return umaVez(ctx.tenantId!, 'ajustarPontos', chaveDoEnvio(entrada?.envio), () => ajustarPontosUmaVez(ctx, entrada))
}

async function ajustarPontosUmaVez(ctx: Awaited<ReturnType<typeof getTenantContext>>, entrada: {
  clientId: string; branchId: string; pontos: number; motivo: string
}): Promise<{ error?: string }> {

  const pontos = Number(entrada?.pontos)
  if (!entrada?.clientId || !entrada?.branchId) return { error: 'Dados inválidos.' }
  // Só o impossível se recusa (o Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser
  // feito."): zero, fração e acima do integer. Acima de 1.000.000 a tela avisa; o saldo, o banco confere.
  { const recusa = recusaDoAjusteDePontos(pontos); if (recusa) return { error: recusa } }
  if ((entrada.motivo ?? '').trim().length < 3) return { error: 'O motivo do ajuste é obrigatório.' }
  // A rede do cliente e da unidade a função do banco confere; a abrangência
  // do MEMBRO é daqui (§11): quem é de uma unidade só lança nela.
  if (!alcancaUnidade(ctx, entrada.branchId)) return { error: 'Unidade não encontrada.' }
  // D4 da 67ª (LG-15): a ficha arquivada abre só para leitura. O ajuste é só da ficha
  // (a troca de pontos fica: a comanda do agendamento já marcado a usa, CL-26).
  { const arquivada = await recusaDaFichaArquivada(createAdminClient(), ctx.tenantId!, entrada.clientId); if (arquivada) return { error: arquivada } }

  try {
    await gravar(createAdminClient().rpc('ajustar_pontos', {
      p_tenant:  ctx.tenantId!,
      p_cliente: entrada.clientId,
      p_unidade: entrada.branchId,
      p_pontos:  pontos,
      p_motivo:  entrada.motivo.trim(),
      p_ator:    ctx.internalUserId ?? 'sistema',
    }), 'ajustar os pontos do cliente')
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }

  revalidatePath(`/admin/clients/${entrada.clientId}`)
  revalidatePath('/[slug]/clients/[id]', 'page')
  return {}
}

// ─── Saldo e extrato ────────────────────────────────────────────────────────

export async function extratoDoCliente(clientId: string, antes?: string | null): Promise<{
  saldo:   number
  linhas:  LinhaDoExtrato[]
  temMais: boolean
} | null> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'loyalty', 'VIEW')

  const admin = createAdminClient()
  const cliente = await ler(admin
    .from('clients').select('id').eq('id', clientId).eq('tenant_id', ctx.tenantId!).maybeSingle(),
    'conferir o cliente do extrato')
  if (!cliente) return null

  const [saldo, pagina] = await Promise.all([
    saldoDoCliente(clientId, admin),
    lerExtrato(clientId, { antes }, admin),
  ])
  return { saldo, ...pagina }
}

// ─── Catálogo de recompensas ────────────────────────────────────────────────
// Como a config: decisão de REDE (Configurações + abrangência de rede).

export async function catalogoDeRecompensas(): Promise<{
  recompensas:   Recompensa[]
  procedimentos: { id: string; name: string; price: number }[]
  produtos:      { id: string; name: string }[]
}> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')
  const admin = createAdminClient()
  const [recompensas, procs, prods] = await Promise.all([
    recompensasDaRede(ctx.tenantId!, false, admin),
    ler(admin.from('procedures').select('id, name, price').eq('tenant_id', ctx.tenantId!).eq('is_active', true).order('name'),
      'listar os procedimentos'),
    ler(admin.from('products').select('id, name').eq('tenant_id', ctx.tenantId!).order('name'),
      'listar os produtos'),
  ])
  return {
    recompensas,
    // O preço de tabela (A5 da 7ª): o formulário compara com o valor dos pontos.
    procedimentos: ((procs ?? []) as { id: string; name: string; price: number | string | null }[]).map(p => ({ id: p.id, name: p.name, price: Number(p.price ?? 0) })),
    produtos:      (prods ?? []) as { id: string; name: string }[],
  }
}

export async function salvarRecompensa(entrada: unknown): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'fidelidade')
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const lido = EntradaDaRecompensa.safeParse(entrada)
  if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Dados inválidos.' }
  const r = lido.data
  const admin = createAdminClient()

  // O procedimento e o produto são da rede (os ids vêm do navegador).
  if (r.procedure_id) {
    const ok = await ler(admin.from('procedures').select('id').eq('id', r.procedure_id).eq('tenant_id', ctx.tenantId!).maybeSingle(),
      'conferir o procedimento')
    if (!ok) return { error: 'Procedimento não encontrado.' }
  }
  if (r.product_id) {
    const ok = await ler(admin.from('products').select('id').eq('id', r.product_id).eq('tenant_id', ctx.tenantId!).maybeSingle(),
      'conferir o produto')
    if (!ok) return { error: 'Produto não encontrado.' }
  }

  const linha = {
    name: r.name, description: r.description, type: r.type, points_cost: r.points_cost,
    procedure_id: r.procedure_id, product_id: r.product_id, discount_value: r.discount_value,
    validity_days: r.validity_days, is_active: r.is_active, updated_at: new Date().toISOString(),
  }
  try {
    if (r.id) {
      await gravar(admin.from('loyalty_rewards').update(linha)
        .eq('id', r.id).eq('tenant_id', ctx.tenantId!).select('id').single(), 'salvar a recompensa')
    } else {
      await gravar(admin.from('loyalty_rewards').insert({ ...linha, tenant_id: ctx.tenantId! })
        .select('id').single(), 'criar a recompensa')
    }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
  revalidatePath('/admin/settings')
  return {}
}

// ─── Vouchers ───────────────────────────────────────────────────────────────

/**
 * O voucher, conferido na REDE. A unidade dele é registro (onde foi trocado),
 * nunca recorte (FD3; FID-01 da varredura de 18/11): quem é de outra unidade
 * também cancela e entrega. A entrega do produto confere a unidade do ESTOQUE.
 */
async function voucherAoAlcance(voucherId: string): Promise<
  { ctx: Awaited<ReturnType<typeof getTenantContext>>; voucher: { client_id: string; branch_id: string; product_id: string | null; type: string } } | null
> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'loyalty', 'MANAGE')
  const v = await ler(createAdminClient().from('loyalty_vouchers')
    .select('client_id, branch_id, product_id, type')
    .eq('id', voucherId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o voucher')
  if (!v) return null
  return { ctx, voucher: v as { client_id: string; branch_id: string; product_id: string | null; type: string } }
}

export async function resgatarRecompensa(entrada: {
  clientId: string; rewardId: string; branchId: string
  /** A chave do envio (D10, lib/envio-unico.ts): o mesmo envio troca os pontos UMA vez. */
  envio?: string | null
}): Promise<{ error?: string; voucherId?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'fidelidade')
  assertPermission(ctx, 'loyalty', 'MANAGE')
  return umaVez(ctx.tenantId!, 'resgatarRecompensa', chaveDoEnvio(entrada?.envio), () => resgatarUmaVez(ctx, entrada))
}

async function resgatarUmaVez(ctx: Awaited<ReturnType<typeof getTenantContext>>, entrada: {
  clientId: string; rewardId: string; branchId: string
}): Promise<{ error?: string; voucherId?: string }> {
  if (!entrada?.clientId || !entrada?.rewardId || !entrada?.branchId) return { error: 'Dados inválidos.' }
  if (!alcancaUnidade(ctx, entrada.branchId)) return { error: 'Unidade não encontrada.' }

  let voucherId: string
  try {
    voucherId = await gravar(createAdminClient().rpc('resgatar_recompensa', {
      p_tenant: ctx.tenantId!, p_cliente: entrada.clientId, p_recompensa: entrada.rewardId,
      p_unidade: entrada.branchId, p_ator: ctx.internalUserId ?? 'sistema',
    }), 'trocar os pontos pela recompensa') as string
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
  await voucherEmitido(voucherId, ctx)
  revalidatePath(`/admin/clients/${entrada.clientId}`)
  return { voucherId }
}

/**
 * A50 da 24ª: a troca de pontos no receber o atendimento — o que a comanda
 * oferece (lib/fidelidade/troca-na-comanda-leitura.ts). Lê quem recebe; troca
 * (`resgatarRecompensa`) quem tem a Fidelidade em Gerenciar. Nulo: nada a trocar.
 */
export async function trocaDePontosDoAtendimento(appointmentId: string): Promise<TrocaNaComanda | null> {
  try {
    const ctx = await getTenantContext()
    if (!podeReceber(ctx)) return null
    if (typeof appointmentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(appointmentId)) return null
    const appt = await ler(createAdminClient().from('appointments')
      .select('client_id, procedure_id, branch_id, branches!inner(tenant_id)')
      .eq('id', appointmentId).maybeSingle(), 'buscar o agendamento') as
      { client_id: string | null; procedure_id: string | null; branch_id: string; branches: unknown } | null
    const rede = (appt?.branches as { tenant_id: string } | null)?.tenant_id
    if (!appt?.client_id || rede !== ctx.tenantId || !alcancaUnidade(ctx, appt.branch_id)) return null
    return await trocaNaComanda(ctx, { clienteId: appt.client_id, branchId: appt.branch_id, procedimentoId: appt.procedure_id })
  } catch {
    return null
  }
}

export async function cancelarVoucher(entrada: { voucherId: string; motivo: string }): Promise<{ error?: string }> {
  const alvo = entrada?.voucherId ? await voucherAoAlcance(entrada.voucherId) : null
  if (!alvo) return { error: 'Voucher não encontrado.' }
  try {
    await gravar(createAdminClient().rpc('cancelar_voucher', {
      p_tenant: alvo.ctx.tenantId!, p_voucher: entrada.voucherId,
      p_ator: alvo.ctx.internalUserId ?? 'sistema', p_motivo: (entrada.motivo ?? '').trim(),
    }), 'cancelar o voucher')
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
  revalidatePath(`/admin/clients/${alvo.voucher.client_id}`)
  return {}
}

/**
 * Entrega o produto de um voucher: UMA embalagem sai do estoque da unidade
 * (MANUAL_ADJUSTMENT; o lote baixa pelo gatilho). A conta do saldo é a mesma
 * da conclusão (lib/estoque/baixa.ts); faltar não impede — fica negativo.
 */
export async function entregarVoucherProduto(entrada: { voucherId: string; branchId: string }): Promise<{ error?: string; aviso?: string }> {
  const alvo = entrada?.voucherId ? await voucherAoAlcance(entrada.voucherId) : null
  if (!alvo) return { error: 'Voucher não encontrado.' }
  const { ctx, voucher } = alvo
  if (!alcancaUnidade(ctx, entrada.branchId)) return { error: 'Unidade não encontrada.' }
  if (voucher.type !== 'PRODUTO') return { error: 'Este voucher não é de produto.' }

  const admin = createAdminClient()
  // A7 da 12ª: o brinde sem produto (texto livre) só marca o voucher — o banco não mexe no estoque.
  if (!voucher.product_id) {
    try {
      await gravar(admin.rpc('entregar_voucher_produto', {
        p_tenant: ctx.tenantId!, p_voucher: entrada.voucherId, p_unidade: entrada.branchId,
        p_ator: ctx.internalUserId ?? 'sistema', p_dados: {},
      }), 'entregar o brinde do voucher')
    } catch (e) {
      return { error: mensagemDoErro(e) }
    }
    revalidatePath(`/admin/clients/${voucher.client_id}`)
    return {}
  }
  const prod = await ler(admin.from('products').select('name, unit, units_per_package, consumption_unit')
    .eq('id', voucher.product_id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o produto')
  if (!prod) return { error: 'Produto não encontrado.' }
  const upp = prod.units_per_package && prod.consumption_unit ? Number(prod.units_per_package) : null

  // Lê o saldo e calcula a cada tentativa: o banco confere que o saldo lido
  // ainda é o de agora (PT409 se outra saída mudou no meio; lib/estoque/nova-tentativa.ts).
  let depois = { embalagens: 0, rendimento: null as number | null, saldoApos: 0 }
  try {
    const resposta = await comNovaTentativa(async () => {
      const bps = await ler(admin.from('branch_product_stock').select('current_stock, min_stock, current_rendimento')
        .eq('product_id', voucher.product_id).eq('branch_id', entrada.branchId).maybeSingle(), 'buscar o saldo do produto')
      const antes = {
        embalagens: Number(bps?.current_stock ?? 0),
        rendimento: bps?.current_rendimento != null ? Number(bps.current_rendimento) : null,
      }
      // Uma embalagem inteira, com o movimento em unidades de consumo (se o
      // produto tem). O custo do movimento é o banco quem lê.
      const saida = saidaDoVoucher({ ...antes, unidadesPorEmbalagem: upp })
      depois = { embalagens: saida.embalagens, rendimento: saida.rendimento, saldoApos: saida.saldo_apos }
      return admin.rpc('entregar_voucher_produto', {
        p_tenant: ctx.tenantId!, p_voucher: entrada.voucherId, p_unidade: entrada.branchId,
        p_ator: ctx.internalUserId ?? 'sistema',
        p_dados: {
          ...saida, minimo: Number(bps?.min_stock ?? 0),
          antes_embalagens: antes.embalagens, antes_rendimento: antes.rendimento,
        },
      })
    })
    await gravar(Promise.resolve(resposta), 'entregar o produto do voucher')
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
  // A saída do brinde pode cruzar o mínimo: o aviso sai já (D1 da 36ª).
  avisarOMinimoDepois(ctx.tenantId!)
  revalidatePath(`/admin/clients/${voucher.client_id}`)
  return depois.embalagens < 0
    ? { aviso: `${prod.name as string}: o estoque da unidade ficou negativo.` }
    : {}
}

/** Vouchers do cliente — para a ficha e para o pagamento. */
export async function vouchersDoClienteAcao(clientId: string): Promise<VoucherDoCliente[]> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'loyalty', 'VIEW')
  const admin = createAdminClient()
  const cliente = await ler(admin.from('clients').select('id').eq('id', clientId).eq('tenant_id', ctx.tenantId!).maybeSingle(),
    'conferir o cliente')
  if (!cliente) return []
  return vouchersDoCliente(clientId, admin)
}

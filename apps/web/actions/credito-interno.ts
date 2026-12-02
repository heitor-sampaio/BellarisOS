'use server'

/**
 * Crédito na clínica VENDIDO em dinheiro — o "vale" (decisão 1 do Heitor
 * sobre a 9ª simulação, 2026-11-07: "concordo"). A Rosana pagou R$ 300 no Pix
 * para usar depois em qualquer coisa; só havia o "Conceder crédito", fora do
 * caixa. Agora:
 * - "Crédito na clínica" no Vender, para quem recebe (`podeReceber`), com a
 *   forma de pagamento — à vista (Pix, dinheiro, débito, crédito em N vezes);
 * - entra no caixa, no fechamento e no faturamento no dia em que o dinheiro
 *   entrou (é um lançamento de receita PAGO: a regra única o conta);
 * - o uso depois não é receita de novo (F7) nem pontua; os pontos saem na
 *   venda, pelo dinheiro pago; sem comissão de venda;
 * - o estorno devolve o que ela ainda não usou (o usado fica pago).
 * A conta e a gravação moram no banco (`credito_vender`, `credito_estornar_venda`).
 *
 * Todo export é endpoint público: confere permissão, rede e alcance.
 */

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { parseDinheiro, DINHEIRO_INVALIDO } from '@estetica-os/utils'
import { getTenantContext, alcancaUnidade, assertPermission, podeReceber } from '@/lib/auth'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, mensagemDoErro } from '@/lib/db'
import { umaVez, chaveDoEnvio } from '@/lib/envio-unico'
import { recusaDasVezesDaRede } from '@/lib/financeiro/vezes-da-rede'
import { recusaDoPagamentoDoUsado, pagamentoDoUsadoParaOBanco } from '@/lib/financeiro/pagamento-do-usado'
import { BANDEIRAS } from '@/lib/financeiro/bandeiras'
import { LIMITE_DE_VEZES_NO_CARTAO } from '@/lib/acima-do-comum'
import { CLIENTE_ARQUIVADA } from '@/lib/clients/arquivada'
import { recusaDaVendaNaUnidade } from '@/lib/vendas/unidade-da-venda'
import { lerPreviaDoEstornoDoCredito, type PreviaDoEstornoDoCredito } from '@/lib/creditos/venda-de-credito'
import { textoDosPontosDoEstorno } from '@/lib/fidelidade/pontos-do-estorno'
import type { PontosDaVendaDeCredito } from '@/lib/fidelidade/pontos-do-estorno-do-credito'

const UUID = /^[0-9a-f-]{36}$/i
const FORMAS: ['PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD'] = ['PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD']

/** O pagamento do crédito: sempre agora (o crédito é o dinheiro que entrou). */
const PagamentoDoCredito = z.object({
  forma:    z.literal('AVISTA', { message: 'O crédito interno é pago na hora: escolha "À vista".' }),
  metodo:   z.enum(FORMAS, { message: 'Escolha a forma de pagamento (Pix, dinheiro ou cartão): crédito interno não se paga com crédito.' }),
  // O Heitor, 25/11: acima de 12 vezes avisa; só o impossível (acima de 1.200, decisão do Claude) se recusa.
  vezes:    z.number().int().min(1).max(LIMITE_DE_VEZES_NO_CARTAO).optional(),
  bandeira: z.enum(BANDEIRAS.map(b => b.value) as [string, ...string[]]).optional().nullable(),
  /** C75: a maquininha do cartão (o banco confere a rede). */
  maquininha: z.string().regex(/^[0-9a-f-]{36}$/i, 'Maquininha inválida.').optional().nullable(),
})

function revalidar() {
  revalidatePath('/admin/clients/[id]', 'page')
  revalidatePath('/[slug]/clients/[id]', 'page')
  revalidatePath('/admin/financeiro')
  revalidatePath('/[slug]/financeiro', 'page')
  revalidatePath('/[slug]/fechamento', 'page')
  revalidatePath('/admin/fechamento')
}

type ResultadoDaVenda = { error?: string; vendaId?: string }

/** Vende `valor` de crédito na clínica à cliente, pago agora. */
export async function venderCredito(
  clienteId: string, branchId: string, valor: unknown, pagamento: unknown,
  /** A chave do envio (D10, lib/envio-unico.ts): o mesmo envio vende UMA vez. */
  envio?: string | null,
  /**
   * A20 da 11ª (decisão do Heitor, 2026-11-10): o bônus, opcional — vazio é
   * sem bônus. O caixa recebe só o pago; o bônus entra no saldo dela como
   * concessão ligada à venda.
   */
  bonus?: unknown,
): Promise<ResultadoDaVenda> {
  try {
    const ctx = await getTenantContext()
    if (!podeReceber(ctx)) throw semAcesso()
    return await umaVez(ctx.tenantId!, 'venderCredito', chaveDoEnvio(envio),
      () => venderUmaVez(ctx, clienteId, branchId, valor, pagamento, bonus), { gravou: r => !!r.vendaId })
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

async function venderUmaVez(
  ctx: Awaited<ReturnType<typeof getTenantContext>>,
  clienteId: string, branchId: string, valor: unknown, pagamento: unknown, bonus?: unknown,
): Promise<ResultadoDaVenda> {
  try {
    if (typeof clienteId !== 'string' || !UUID.test(clienteId)) return { error: 'Escolha a cliente.' }
    if (typeof branchId !== 'string' || !UUID.test(branchId)) return { error: 'Dados inválidos.' }
    const reais = typeof valor === 'number' ? valor : parseDinheiro(String(valor ?? ''))
    if (!Number.isFinite(reais)) return { error: DINHEIRO_INVALIDO }
    if (reais <= 0) return { error: 'Informe um valor maior que zero.' }
    // O bônus vazio é zero (nasce vazio — princípio 6); só o negativo é recusado (princípio 2).
    const textoDoBonus = typeof bonus === 'number' ? String(bonus) : String(bonus ?? '').trim()
    const bonusEmReais = textoDoBonus === '' ? 0 : parseDinheiro(textoDoBonus)
    if (!Number.isFinite(bonusEmReais)) return { error: `Bônus: ${DINHEIRO_INVALIDO}` }
    if (bonusEmReais < 0) return { error: 'O bônus não pode ser negativo.' }
    const lido = PagamentoDoCredito.safeParse(pagamento)
    if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Pagamento inválido.' }
    const vezes = lido.data.metodo === 'CREDIT_CARD' ? lido.data.vezes ?? 1 : 1
    const maquininha = lido.data.metodo === 'CREDIT_CARD' || lido.data.metodo === 'DEBIT_CARD' ? lido.data.maquininha ?? null : null
    const recusaDasVezes = await recusaDasVezesDaRede(ctx.tenantId!, vezes, maquininha, lido.data.metodo)
    if (recusaDasVezes) return { error: recusaDasVezes }

    const admin = createAdminClient()
    const [unidade, cliente] = await Promise.all([
      ler(admin.from('branches').select('id, is_active').eq('id', branchId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade'),
      ler(admin.from('clients').select('id, is_active').eq('id', clienteId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a cliente'),
    ])
    if (!unidade || !alcancaUnidade(ctx, branchId)) return { error: 'Unidade não encontrada.' }
    // D4 da 30ª (UN-14): a unidade desativada não vende.
    const naDesativada = recusaDaVendaNaUnidade(unidade)
    if (naDesativada) return { error: naDesativada }
    if (!cliente) return { error: 'Cliente não encontrada.' }
    if (cliente.is_active === false) return { error: CLIENTE_ARQUIVADA }

    const { data, error } = await admin.rpc('credito_vender', {
      p_tenant: ctx.tenantId!, p_cliente: clienteId, p_unidade: branchId,
      p_valor: Math.round(reais * 100) / 100, p_metodo: lido.data.metodo, p_vezes: vezes,
      p_bandeira: lido.data.bandeira ?? null, p_ator: ctx.internalUserId ?? null, p_ator_nome: ctx.userName || null,
      p_bonus: Math.round(bonusEmReais * 100) / 100,
      p_maquininha: maquininha,
    })
    if (error) {
      if (error.code === 'P0001') return { error: error.message }
      throw new Error(`Não consegui vender o crédito: ${error.message}`)
    }
    revalidar()
    return { vendaId: data as string }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** A venda do crédito de um lançamento, se a pessoa a alcança. */
async function vendaDoLancamento(transacaoId: unknown) {
  const ctx = await getTenantContext()
  // A mesma permissão do estorno (reverseTransaction): o Financeiro em Gerenciar.
  assertPermission(ctx, 'financial', 'MANAGE')
  if (typeof transacaoId !== 'string' || !UUID.test(transacaoId)) return { ctx, venda: null }
  const admin = createAdminClient()
  const tx = await ler(admin.from('financial_transactions').select('credito_vendido_id').eq('id', transacaoId).maybeSingle(), 'buscar o lançamento')
  if (!tx?.credito_vendido_id) return { ctx, venda: null }
  const venda = await ler(admin.from('creditos_vendidos').select('id, tenant_id, branch_id')
    .eq('id', tx.credito_vendido_id as string).maybeSingle(), 'buscar a venda do crédito')
  if (!venda || venda.tenant_id !== ctx.tenantId || !alcancaUnidade(ctx, venda.branch_id as string)) return { ctx, venda: null }
  return { ctx, venda: { id: venda.id as string } }
}

/** A conta do estorno (o banco simulando): o vendido, o saldo dela, o que volta e o usado. */
export async function previaDoEstornoDoCredito(
  transacaoId: string,
  /** A20 da 11ª: como o bônus sai (a clínica escolhe); sem escolha, a conta do inteiro. */
  bonus?: 'INTEIRO' | 'PROPORCIONAL' | null,
): Promise<{ error?: string; previa?: PreviaDoEstornoDoCredito }> {
  try {
    const { ctx, venda } = await vendaDoLancamento(transacaoId)
    if (!venda) return { error: 'Venda de crédito não encontrada.' }
    const { data, error } = await createAdminClient().rpc('credito_estornar_venda', {
      p_tenant: ctx.tenantId!, p_venda: venda.id, p_ator: ctx.internalUserId ?? null, p_ator_nome: ctx.userName || null,
      p_motivo: null, p_esperado: null, p_simular: true, p_estorno: null, p_novo: null,
      p_bonus: bonus === 'INTEIRO' || bonus === 'PROPORCIONAL' ? bonus : null,
    })
    if (error) return { error: error.code === 'P0001' ? error.message : mensagemDoErro(error) }
    return { previa: lerPreviaDoEstornoDoCredito(data) }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * ES-02 (D1 da 60ª): os pontos do pagamento que `credito_estornar_venda` estorna (o último vivo da venda), pela
 * conta do estorno inteiro (`fidelidade_pontos_do_estorno`), e o saldo dela; a janela faz a proporção pelo que
 * volta (`textoDosPontosDoEstornoDoCredito`). A permissão e o alcance são os do estorno. Nulo: nada a dizer.
 */
export async function pontosDoEstornoDoCredito(transacaoId: string): Promise<{ pontos: PontosDaVendaDeCredito | null }> {
  try {
    const { ctx, venda } = await vendaDoLancamento(transacaoId)
    if (!venda) return { pontos: null }
    const admin = createAdminClient()
    // O mesmo pagamento que `credito_estornar_venda` estorna.
    const pagamento = await ler(admin.from('financial_transactions').select('id')
      .eq('credito_vendido_id', venda.id).eq('type', 'INCOME').eq('is_paid', true)
      .or('notes.is.null,notes.neq.Estornada').neq('category', 'Estorno')
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle(),
      'ler o pagamento da venda do crédito') as { id: string } | null
    if (!pagamento) return { pontos: null }
    const l = ((await ler(admin.rpc('fidelidade_pontos_do_estorno', { p_tenant: ctx.tenantId!, p_transacao: pagamento.id }),
      'ler os pontos do estorno')) as {
        ligada: boolean; cliente: string | null; ganhos: number; usados: number; saldo: number
        indicadora: string | null; premio_pontos: number; premio_voucher: string | null; premio_voucher_status: string | null; premio_passa: boolean
      }[] | null ?? [])[0]
    if (!l || !l.ligada) return { pontos: null }
    const cfg = await ler(admin.from('loyalty_configs').select('points_per_real').eq('tenant_id', ctx.tenantId!).maybeSingle(),
      'ler a configuração da fidelidade')
    // O voucher usado neste pagamento, o mesmo que `estornar_transacao` devolve a ativo.
    const voucher = await ler(admin.from('loyalty_vouchers').select('name')
      .eq('tenant_id', ctx.tenantId!).eq('used_transaction_id', pagamento.id).eq('status', 'USADO').limit(1).maybeSingle(), 'ler o voucher do pagamento')
    const cliente = l.cliente ?? 'a cliente'
    const temPremio = !!l.indicadora && (Number(l.premio_pontos) > 0 || (!!l.premio_voucher && l.premio_voucher_status !== 'CANCELADO'))
    const doInteiro = (passaParaOutro: boolean) => textoDosPontosDoEstorno({
      ligada: true, cliente, ganhos: 0, usados: 0, saldo: Number(l.saldo),
      premio: temPremio ? {
        indicadora: l.indicadora!, pontos: Number(l.premio_pontos), voucher: l.premio_voucher,
        voucherUsado: l.premio_voucher_status === 'USADO', passaParaOutro,
      } : null,
      voucherDoPagamento: (voucher?.name as string | null | undefined) ?? null,
    })
    return { pontos: {
      ligada: true, cliente, saldo: Number(l.saldo), ganhos: Number(l.ganhos), usados: Number(l.usados),
      pontosPorReal: cfg ? Number(cfg.points_per_real) : null,
      doInteiro: doInteiro(!!l.premio_passa),
      // O usado lançado de novo vira o pagamento que vale: o prêmio (o voucher já usado fica) sai e volta.
      doInteiroComRelancamento: doInteiro(l.premio_voucher_status === 'USADO' ? !!l.premio_passa : true),
    } }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { pontos: null }
  }
}

const EntradaDoEstorno = z.object({
  motivo:   z.string().trim().min(1, 'Diga o motivo do estorno.').max(500),
  estorno:  z.enum(['PARCIAL', 'INTEIRO']).nullable().optional(),
  novo:     z.object({ metodo: z.enum(FORMAS), vezes: z.number().int().min(1).max(LIMITE_DE_VEZES_NO_CARTAO).optional(), bandeira: z.string().nullable().optional(), maquininha: z.string().uuid().nullable().optional() }).nullable().optional(),
  esperado: z.number().min(0),
  /** A20 da 11ª: na venda com bônus, como o bônus sai — a clínica escolhe. */
  bonus:    z.enum(['INTEIRO', 'PROPORCIONAL']).nullable().optional(),
})

/** Estorna a venda do crédito: volta o saldo que ela ainda não usou (até o vendido). */
export async function estornarVendaDeCredito(transacaoId: string, entrada: unknown): Promise<{ error?: string; volta?: number }> {
  try {
    const { ctx, venda } = await vendaDoLancamento(transacaoId)
    // C35: o Financeiro em "só os meus" não estorna.
    if (!venda) return { error: 'Venda de crédito não encontrada.' }
    const lido = EntradaDoEstorno.safeParse(entrada)
    if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Dados inválidos.' }
    // C75 (VF-01 da varredura de 18/11): no cartão do usado, as vezes e a maquininha da rede.
    { const recusa = await recusaDoPagamentoDoUsado(ctx.tenantId!, lido.data.novo); if (recusa) return { error: recusa } }
    const { data, error } = await createAdminClient().rpc('credito_estornar_venda', {
      p_tenant: ctx.tenantId!, p_venda: venda.id, p_ator: ctx.internalUserId ?? null, p_ator_nome: ctx.userName || null,
      p_motivo: lido.data.motivo, p_esperado: lido.data.esperado, p_simular: false,
      p_estorno: lido.data.estorno ?? null, p_novo: pagamentoDoUsadoParaOBanco(lido.data.novo),
      p_bonus: lido.data.bonus ?? null,
    })
    if (error) return { error: error.code === 'P0001' ? error.message : mensagemDoErro(error) }
    revalidar()
    return { volta: lerPreviaDoEstornoDoCredito(data).volta }
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * A55 da 11ª: a venda do crédito avisa quando a cliente não tem acesso ao app
 * (a Daniela comprou o pré-pago e não via o saldo: o login dizia só "e-mail ou
 * senha incorretos"). Só o sinal e o caminho da ficha — quem dá o acesso é a
 * aba Dados ("Dar acesso ao app").
 */
export async function acessoDaClienteAoApp(clienteId: string): Promise<{ semAcesso: boolean }> {
  const ctx = await getTenantContext()
  if (!podeReceber(ctx)) throw semAcesso()
  if (typeof clienteId !== 'string' || !UUID.test(clienteId)) return { semAcesso: false }
  const c = await ler(createAdminClient().from('clients').select('auth_id').eq('id', clienteId).eq('tenant_id', ctx.tenantId!).maybeSingle(),
    'ver se a cliente tem acesso ao app')
  return { semAcesso: !!c && !c.auth_id }
}

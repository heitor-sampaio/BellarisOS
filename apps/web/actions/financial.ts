'use server'

import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, alcancaUnidade, can } from '@/lib/auth'
import { podeDarBaixa, podeEstornar } from '@/lib/financeiro/so-os-meus'
import { taxaDoPagamento, type PagamentoDaDevolucao } from '@/lib/financeiro/taxa-da-devolucao'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, lerTodas, mensagemDoErro } from '@/lib/db'
import { umaVez, chaveDoEnvio } from '@/lib/envio-unico'
import { dividirEmParcelas, rotuloDaParcela } from '@/lib/checkout/parcelas'
import { lancarCore, marcarPagoCore, marcarPagoEmFormasCore, FORMAS_DE_PAGAMENTO } from '@/lib/financeiro/lancamento'
import { lerPartesDaBaixa, type ParteDaBaixa } from '@/lib/financeiro/baixa-em-formas'
import { vencimentoDoDia, vencimentosRecorrentes, type FrequenciaRecorrente } from '@/lib/financeiro/vencimentos'
import { lerQuantidadeDaDespesa, recusaDasParcelasDaDespesa, recusaDasRepeticoesDaDespesa } from '@/lib/financeiro/despesa-agendada'
import { recusaDoDinheiroAcimaDoRegistro } from '@/lib/financeiro/limites-do-registro'
import { logHistory } from '@/lib/appointments/avisos'
import { textoDosPontosDoEstorno } from '@/lib/fidelidade/pontos-do-estorno'
import { pagosSemDinheiro, type LancamentoSemDinheiro } from '@/lib/financeiro/pago-sem-dinheiro'
import { textoDaReaberturaDoPacote, textoDaReaberturaDoPlano, textoDaReaberturaDoPrePago, textoDaComissaoETaxaDoEstorno, vendaDoEstornoEmTexto, type CancelarPeloEstorno, type TaxaDoEstorno } from '@/lib/financeiro/reabertura-do-estorno'
import { creditoJaDevolvidoDaVenda } from '@/lib/financeiro/devolucao-em-credito'
import type { PagamentoEmParte } from '@/lib/pacotes/cancelamento'
import { veComissaoDeTodos } from '@/lib/comissoes/quem-ve'
import { ehUuid } from '@/lib/id-da-rota'
import { ehBandeira } from '@/lib/financeiro/bandeiras'
import { recusaDaBandeiraDepois } from '@/lib/financeiro/bandeira-depois'
import { recusaDoCancelarAConta } from '@/lib/financeiro/conta-a-pagar-cancelada'
import { recusaDoPagamentoDoUsado, pagamentoDoUsadoParaOBanco } from '@/lib/financeiro/pagamento-do-usado'
import { z } from 'zod'
import { BANDEIRAS } from '@/lib/financeiro/bandeiras'
import { LIMITE_DE_VEZES_NO_CARTAO, acimaDeCemAnos } from '@/lib/acima-do-comum'

function str(fd: FormData, key: string) {
  return (fd.get(key) as string | null)?.trim() || null
}
function num(fd: FormData, key: string): number | null {
  const v = str(fd, key)
  if (!v) return null
  const n = parseFloat(v.replace(',', '.'))
  return isNaN(n) ? null : n
}

// --- Nova movimentação com suporte a parcelas e recorrência -------
//
// (Aqui havia um `createTransaction` sem conferência de unidade e sem nenhum
// chamador: endpoint aberto que lançava em qualquer rede. Saiu em 2026-09-27.)

export async function createTransactionAdvanced(
  _prev: { error?: string; success?: boolean } | undefined,
  formData: FormData,
): Promise<{ error?: string; success?: boolean }> {
  try {
    // O mesmo envio (a chave da tela) lança UMA vez (D10, lib/envio-unico.ts):
    // o lançamento repetido somava em dobro no caixa.
    const ctx = await getTenantContext()
    return await umaVez(ctx.tenantId!, 'createTransactionAdvanced', chaveDoEnvio(formData),
      () => lancarPeloFormulario(formData), { gravou: r => !!r.success })
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

async function lancarPeloFormulario(formData: FormData): Promise<{ error?: string; success?: boolean }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'financial', 'MANAGE')
    // C35: o Financeiro em "só os meus" não lança (a tela já esconde).

    const branchId      = str(formData, '_branchId')
    const slug          = str(formData, '_slug') ?? ''
    if (!branchId) return { error: 'Unidade não identificada.' }

    // A unidade vem do formulário. Sem conferir, o lançamento caía na unidade
    // de QUALQUER rede — e quem é de unidade lançava na unidade vizinha.
    if (!alcancaUnidade(ctx, branchId)) return { error: 'Unidade não identificada.' }
    const unidade = await ler(createAdminClient()
      .from('branches').select('id').eq('id', branchId).eq('tenant_id', ctx.tenantId!).maybeSingle(),
      'conferir a unidade do lançamento')
    if (!unidade) return { error: 'Unidade não identificada.' }

    const type          = str(formData, 'type') as 'INCOME' | 'EXPENSE' | null
    const category      = str(formData, 'category')
    const description   = str(formData, 'description')
    const amount        = num(formData, 'amount')
    const paymentMethod = str(formData, 'payment_method') || null
    const dueDate       = str(formData, 'due_date') || null
    const notes         = str(formData, 'notes')
    // A31 da 10ª: o fornecedor (só na despesa) e a nota fiscal.
    const fornecedor    = type === 'EXPENSE' ? str(formData, 'fornecedor')?.slice(0, 120) ?? null : null
    const notaFiscal    = str(formData, 'nota_fiscal')?.slice(0, 60) ?? null
    const isPaid        = str(formData, 'is_paid') === 'true'
    const paidOn        = str(formData, 'paid_on')
    const scheduleMode  = str(formData, 'schedule_mode') ?? 'single'
    // r4-f15-02: a bandeira do cartão da receita paga, opcional (lancarCore confere).
    const bandeira      = str(formData, 'cartao_bandeira')
    // F16-5: as vezes no crédito da receita paga (lancarCore confere o limite da clínica).
    const vezesNoCartao = str(formData, 'cartao_vezes')
    // C75: a maquininha do cartão da receita paga (lancarCore confere a rede).
    const maquininha    = str(formData, 'maquininha_id') || null

    if (!type)                return { error: 'Tipo é obrigatório.' }
    // A14 da 9ª: o Boleto é forma da despesa (a cliente não paga a recepção por boleto).
    if (paymentMethod === 'BOLETO' && type !== 'EXPENSE') return { error: 'Boleto é forma de pagar uma despesa.' }
    if (!category)            return { error: 'Categoria é obrigatória.' }
    if (!description)         return { error: 'Descrição é obrigatória.' }
    if (!amount || amount <= 0) return { error: 'Valor deve ser maior que zero.' }

    const admin = createAdminClient()

    // -- Parcelado -------------------------------------------------
    if (scheduleMode === 'installments' && type === 'EXPENSE') {
      // O Heitor, 25/11: "Se não for impossível, ainda que improvável, pode ser
      // feito." Acima de 48 a tela avisa e aqui grava; só o impossível recusa.
      const count      = lerQuantidadeDaDespesa(str(formData, 'installment_count') ?? '2')
      const firstDue   = str(formData, 'first_due_date')
      const recusaDaQuantidade = recusaDasParcelasDaDespesa(count)
      if (recusaDaQuantidade) return { error: recusaDaQuantidade }
      if (!firstDue) return { error: 'Informe o vencimento da 1ª parcela.' }

      // Cada parcela, um lançamento com o seu vencimento (2026-09-30): a despesa
      // inteira num lançamento só aparecia no mês da compra e se pagava de uma vez.
      const grupo = crypto.randomUUID()
      const primeiro = vencimentoDoDia(firstDue)!
      // O impossível é a PARCELA que `financial_transactions.amount` (numeric(10,2))
      // não guarda — o total pode passar, dividido (decisão do Claude, 25/11).
      const parcelas = dividirEmParcelas(amount, count, primeiro)
      const parcelaAcima = parcelas.map(p => recusaDoDinheiroAcimaDoRegistro(p.amount)).find(Boolean)
      if (parcelaAcima) return { error: `Cada parcela: ${parcelaAcima}` }
      const { error: txErr } = await admin.from('financial_transactions').insert(
        parcelas.map(parcela => ({
          branch_id:      branchId,
          type,
          category,
          description:    `${description} — ${rotuloDaParcela(parcela)}`,
          amount:         parcela.amount,
          payment_method: paymentMethod,
          due_date:       parcela.due_date,
          is_paid:        false,
          notes:          notes ?? null,
          created_by:     ctx.internalUserId,
          fornecedor,
          nota_fiscal:    notaFiscal,
          parcela_numero: parcela.numero,
          parcela_total:  parcela.total,
          parcela_grupo:  grupo,
        })),
      )
      if (txErr) { console.error('[createTransactionAdvanced]', txErr.message); return { error: 'Não consegui gravar os lançamentos. Tente de novo.' } }

    // -- Recorrente ------------------------------------------------
    } else if (scheduleMode === 'recurring' && type === 'EXPENSE') {
      const freq       = (str(formData, 'recurring_freq') ?? 'monthly') as FrequenciaRecorrente
      // O mesmo da parcelada (o Heitor, 25/11): acima de 60 avisa, não recusa.
      const count      = lerQuantidadeDaDespesa(str(formData, 'recurring_count') ?? '2')
      const firstDue   = str(formData, 'first_due_date')
      const validFreqs: FrequenciaRecorrente[] = ['weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'yearly']
      if (!validFreqs.includes(freq)) return { error: 'Frequência inválida.' }
      // O impossível é a última data a mais de 100 anos: depende da frequência.
      const recusaDaQuantidade = recusaDasRepeticoesDaDespesa(count, freq)
      if (recusaDaQuantidade) return { error: recusaDaQuantidade }
      if (!firstDue) return { error: 'Informe o primeiro vencimento.' }

      // Ao meio-dia de Brasília, contando em UTC: era meia-noite UTC, e na tela
      // cada vencimento caía um dia antes (revisão de 2026-10-08).
      // Cada repetição é um lançamento com o valor inteiro: o registro vale para ele.
      const repeticaoAcima = recusaDoDinheiroAcimaDoRegistro(amount)
      if (repeticaoAcima) return { error: repeticaoAcima }
      const vencimentos = vencimentosRecorrentes(firstDue, freq, count)
      const rows = Array.from({ length: count }, (_, i) => ({
        branch_id:   branchId,
        type,
        category,
        description: `${description} (${i + 1}/${count})`,
        amount,
        // C70 (D11): a forma escolhida vai a cada vencimento, como na parcelada.
        payment_method: paymentMethod,
        due_date:    vencimentos[i],
        is_paid:     false,
        notes:       notes ?? null,
        created_by:  ctx.internalUserId,
        fornecedor,
        nota_fiscal: notaFiscal,
      }))

      const { error: txErr } = await admin.from('financial_transactions').insert(rows)
      if (txErr) { console.error('[createTransactionAdvanced]', txErr.message); return { error: 'Não consegui gravar os lançamentos. Tente de novo.' } }

    // -- Único (comportamento padrão) ------------------------------
    } else {
      // O núcleo (lib/financeiro/lancamento.ts) é o mesmo do Copilot.
      const r = await lancarCore(admin, ctx, {
        branchId, tipo: type, categoria: category, descricao: description, valor: amount,
        formaDePagamento: paymentMethod, vencimento: dueDate, pago: isPaid, pagoEm: paidOn, observacoes: notes,
        fornecedor, notaFiscal,
        bandeira, vezes: vezesNoCartao ? Number(vezesNoCartao) : null, maquininha,
      })
      if ('error' in r) return { error: r.error }
    }

    if (slug) revalidatePath(`/${slug}/financeiro`)
    revalidatePath('/admin/financeiro')
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

export async function markTransactionPaid(
  transactionId: string, slug: string, bandeira?: string | null, vezes?: number | null,
  /**
   * D6 da 6ª simulação: a forma, para o lançamento que não tem meio (a parcela
   * do crediário da clínica nasce sem), escolhida na baixa.
   */
  forma?: string | null,
  /** C75: a maquininha do cartão (sem ela, o banco põe a primeira). */
  maquininha?: string | null,
  /** A1 da 21ª ("+ Outra forma"): a receita dividida — todas as formas, cada uma com o valor dela. */
  partes?: ParteDaBaixa[] | null,
) {
  try {
    const ctx = await getTenantContext()
    // CX2 (o Heitor, 13/11: "Blz pode ser assim"): a baixa no Financeiro é do
    // PDV OU do Financeiro em Gerenciar de todos — o que entra sem passar pelo
    // balcão. Era só o PDV (C33).
    if (!podeDarBaixa(ctx)) throw semAcesso()
    if (partes != null) {
      const lidas = lerPartesDaBaixa(partes)
      if ('error' in lidas) return { error: lidas.error }
      if (typeof transactionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(transactionId)) return { error: 'Lançamento não encontrado.' }
      if (lidas.length >= 2) {
        const r = await marcarPagoEmFormasCore(createAdminClient(), ctx, transactionId, lidas)
        if ('error' in r) return { error: r.error }
        if (slug) revalidatePath(`/${slug}/financeiro`)
        revalidatePath('/admin/financeiro')
        return { success: true }
      }
    }
    if (maquininha != null && (typeof maquininha !== 'string' || !/^[0-9a-f-]{36}$/i.test(maquininha))) return { error: 'Maquininha inválida.' }
    // A15 da 9ª: a despesa também diz a forma na baixa — e pode ser Boleto (A14).
    if (forma != null && !(FORMAS_DE_PAGAMENTO as readonly string[]).includes(forma) && forma !== 'BOLETO') return { error: 'Forma de pagamento inválida.' }

    // O núcleo (lib/financeiro/lancamento.ts) é o mesmo do Copilot: confere a
    // rede e a unidade ao alcance antes de escrever. A bandeira (r3-f13-01)
    // só vale no cartão; as vezes (F17-5), só no crédito.
    const r = await marcarPagoCore(createAdminClient(), ctx, transactionId, forma ?? null, bandeira ?? null, vezes ?? null, maquininha ?? null)
    if ('error' in r) return { error: r.error }

    // Os dois portais operam o mesmo caixa: quem abre pela rede precisa ver o
    // estado mudar lá, não só na tela da unidade.
    if (slug) revalidatePath(`/${slug}/financeiro`)
    revalidatePath('/admin/financeiro')
    return { success: true }
  } catch (e) {
    return { error: e instanceof Error ? mensagemDoErro(e) : 'Erro inesperado.' }
  }
}

/**
 * Estorna um lançamento.
 *
 * As duas gravações — a contra-transação e a marca na original — moram na
 * função `estornar_transacao` do banco, onde são UMA transação. Soltas, como
 * estavam aqui, falhar no meio deixava o estorno pela metade; e como os
 * indicadores leem os dois lados (CLAUDE.md §13.1), a metade que sobra faz o
 * estorno bater duas vezes no resultado.
 *
 * A unidade saiu da assinatura: ela vem do registro estornado. Recebê-la do
 * cliente permitia estornar o lançamento de uma unidade e jogar a despesa em
 * outra.
 *
 * O lançamento de uma VENDA DE PRODUTO estorna a venda inteira (H2, decisão
 * do Heitor, 2026-11-01: "estorno de produto precisa ter um campo para indicar
 * se houve devolução de produto ou não; se sim, produto volta ao estoque"):
 * `voltou` é obrigatório, e `produto_estornar_venda` estorna o pago, cancela
 * o a receber e a comissão, devolve o produto aos lotes (ou o deixa como
 * perda) e tira a venda das Vendas e do custo — numa transação.
 *
 * R102 (o Heitor, 10/12: "A janela pede a forma do que fica (a proposta)"):
 * quando o estorno da venda pega em parte um pagamento no CARTÃO (o crédito
 * interno já devolvido não volta — PR-08), o cartão volta inteiro e o que
 * fica se lança de novo na forma `novo` (EX-06), a escolha da devolução de parte.
 */
const PagamentoDoQueFica = z.object({
  metodo:     z.enum(FORMAS_DE_PAGAMENTO),
  // O Heitor, 25/11: acima de 12 vezes avisa; só o impossível (acima de 1.200, decisão do Claude) se recusa.
  vezes:      z.number().int().min(1).max(LIMITE_DE_VEZES_NO_CARTAO, acimaDeCemAnos(LIMITE_DE_VEZES_NO_CARTAO, 'vezes')),
  bandeira:   z.enum(BANDEIRAS.map(b => b.value) as [string, ...string[]]).nullable().optional(),
  /** C75: a maquininha do cartão do que fica. */
  maquininha: z.string().uuid().nullable().optional(),
}).nullable().optional()

export async function reverseTransaction(transactionId: string, slug: string, motivo?: string, voltou?: boolean, novo?: unknown, esperado?: number) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'financial', 'MANAGE')
    // C35: o Financeiro em "só os meus" não estorna (a tela já esconde).
    // O motivo é obrigatório e fica gravado nas duas pontas (A36 da simulação
    // de 2026-10-27): o estorno não perguntava por quê.
    const porque = (motivo ?? '').trim().slice(0, 500)
    if (!porque) return { error: 'Diga o motivo do estorno.' }

    const admin = createAdminClient()
    // A rede a função do banco confere; a UNIDADE é daqui (§11) — até
    // 2026-09-28 a unidade A estornava o lançamento da B.
    const tx = await ler(admin
      .from('financial_transactions')
      .select('branch_id, product_sale_id, appointment_id, branches!inner(tenant_id)')
      .eq('id', transactionId)
      .maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) {
      return { error: 'Lançamento não encontrado.' }
    }
    if (tx.product_sale_id) {
      if (typeof voltou !== 'boolean') return { error: 'Diga se o produto voltou ao estoque.' }
      const lido = PagamentoDoQueFica.safeParse(novo)
      if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Diga a forma do pagamento do que fica.' }
      const doQueFica = lido.data ?? null
      // C75: no cartão do que fica, as vezes e a maquininha da rede.
      { const recusa = await recusaDoPagamentoDoUsado(ctx.tenantId!, doQueFica); if (recusa) return { error: recusa } }
      await gravar(
        admin.rpc('produto_estornar_venda', {
          p_tenant: ctx.tenantId!,
          p_venda:  tx.product_sale_id as string,
          p_ator:   ctx.internalUserId,
          p_motivo: porque,
          p_voltou: voltou,
          // Só quando há: o estorno sem o cartão pego em parte segue a chamada de sempre.
          ...(doQueFica ? { p_novo: pagamentoDoUsadoParaOBanco(doQueFica) } : {}),
          // EX-05: a conta que a janela mostrou; mudou no meio, o banco recusa.
          ...(typeof esperado === 'number' && Number.isFinite(esperado) ? { p_esperado: esperado } : {}),
        }),
        'estornar a venda de produto',
      )
      if (slug) { revalidatePath(`/${slug}/financeiro`); revalidatePath(`/${slug}/estoque`) }
      revalidatePath('/admin/financeiro')
      revalidatePath('/admin/estoque')
      return { success: true }
    }
    // C39 (H2 = a): o estorno avulso do pagamento de um pacote, plano ou
    // pré-pago REABRE a cobrança — o mesmo valor volta a ser "a receber" da
    // venda, com o mesmo vencimento (`estornar_e_reabrir`). Os cancelamentos
    // chamam `estornar_transacao` direto: ali a venda é desfeita, nada reabre.
    await gravar(
      admin.rpc('estornar_e_reabrir', {
        p_transacao: transactionId,
        p_tenant:    ctx.tenantId!,
        p_ator:      ctx.internalUserId,
        p_motivo:    porque,
      }),
      'estornar o lançamento',
    )
    // O estorno do recebimento entra no histórico do atendimento (A51 da 5ª
    // simulação: o histórico dizia "Pagamento recebido" duas vezes e nenhum
    // estorno). Acessório: falhar aqui não desfaz o estorno (fica no log).
    if (tx.appointment_id) {
      await logHistory(admin, tx.appointment_id as string, ctx.internalUserId, ctx.userName || ctx.roleLabel || 'Equipe',
        'PAYMENT_REVERSED', `Pagamento estornado — ${porque}`)
      if (slug) revalidatePath(`/${slug}/agenda/${tx.appointment_id}`)
      revalidatePath(`/admin/agenda/${tx.appointment_id}`)
    }

    if (slug) revalidatePath(`/${slug}/financeiro`)
    revalidatePath('/admin/financeiro')
    return { success: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}


/**
 * A30 da 12ª simulação (2026-11-11; princípio 3): o que o estorno faz com os
 * pontos — os da cliente e o prêmio de quem a indicou —, dito na janela ANTES
 * de estornar. A conta é do banco (`fidelidade_pontos_do_estorno`); a
 * permissão e o alcance são os do estorno. Sem nada a dizer, nulo.
 */
/**
 * A13 da 23ª simulação (princípio 3): o estorno de um lançamento da venda de
 * produto estorna a VENDA inteira — a janela diz o valor dela e as formas, não
 * o da linha clicada. Os lançamentos são os que `produto_estornar_venda` desfaz.
 */
export async function vendaDoEstorno(transactionId: string): Promise<{ total: number; texto: string; cartaoEmParte: PagamentoEmParte | null } | null> {
  try {
    const ctx = await getTenantContext()
    if (!can(ctx, 'financial', 'MANAGE') || !ehUuid(transactionId)) return null
    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions').select('branch_id, product_sale_id, branches!inner(tenant_id)')
      .eq('id', transactionId).maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string) || !tx.product_sale_id) return null
    const linhas = await ler(admin.from('financial_transactions')
      .select('id, amount, is_paid, payment_method, cartao_vezes, cartao_bandeira, description, notes, category, paid_at, created_at')
      .eq('product_sale_id', tx.product_sale_id as string).eq('branch_id', tx.branch_id as string).eq('type', 'INCOME'),
      'ler os lançamentos da venda') as { id: string; paid_at: string | null; created_at: string | null; amount: number; is_paid: boolean; payment_method: string | null; cartao_vezes: number | null; cartao_bandeira: string | null; description: string | null; notes: string | null; category: string | null }[] | null
    const daVenda = (linhas ?? []).filter(l => (l.notes ?? '') !== 'Estornada' && (l.category ?? '') !== 'Estorno')
    if (!daVenda.length) return null
    // PR-08: o que já voltou em crédito interno não volta de novo (a mesma conta de produto_estornar_venda).
    const credito = await creditoJaDevolvidoDaVenda(ctx.tenantId!, tx.product_sale_id as string)
    return vendaDoEstornoEmTexto(daVenda.map(l => ({
      valor: Number(l.amount), pago: !!l.is_paid, metodo: l.payment_method, vezes: l.cartao_vezes,
      id: l.id, pagoEm: l.paid_at ?? undefined, criadoEm: l.created_at ?? undefined,
      descricao: l.description ?? undefined, bandeira: l.cartao_bandeira,
    })), credito)
  } catch {
    return null
  }
}

export async function pontosDoEstorno(transactionId: string): Promise<{ texto: string | null }> {
  try {
    const ctx = await getTenantContext()
    if (!can(ctx, 'financial', 'MANAGE')) return { texto: null }
    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions').select('branch_id, branches!inner(tenant_id)')
      .eq('id', transactionId).maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) return { texto: null }
    const linhas = await ler(admin.rpc('fidelidade_pontos_do_estorno', { p_tenant: ctx.tenantId!, p_transacao: transactionId }),
      'ler os pontos do estorno') as {
        ligada: boolean; cliente: string | null; ganhos: number; usados: number; saldo: number
        indicadora: string | null; premio_pontos: number; premio_voucher: string | null; premio_voucher_status: string | null; premio_passa: boolean
      }[] | null
    const l = (linhas ?? [])[0]
    if (!l) return { texto: null }
    // O voucher usado neste pagamento, o mesmo que `estornar_transacao` devolve a ativo.
    const voucher = await ler(admin.from('loyalty_vouchers').select('name')
      .eq('tenant_id', ctx.tenantId!).eq('used_transaction_id', transactionId).eq('status', 'USADO').limit(1).maybeSingle(), 'ler o voucher do pagamento')
    const temPremio = !!l.indicadora && (Number(l.premio_pontos) > 0 || (!!l.premio_voucher && l.premio_voucher_status !== 'CANCELADO'))
    return { texto: textoDosPontosDoEstorno({
      ligada: !!l.ligada, cliente: l.cliente ?? 'a cliente', ganhos: Number(l.ganhos), usados: Number(l.usados), saldo: Number(l.saldo),
      premio: temPremio ? {
        indicadora: l.indicadora!, pontos: Number(l.premio_pontos), voucher: l.premio_voucher,
        voucherUsado: l.premio_voucher_status === 'USADO', passaParaOutro: !!l.premio_passa,
      } : null,
      voucherDoPagamento: (voucher?.name as string | null | undefined) ?? null,
    }) }
  } catch {
    return { texto: null }
  }
}

/**
 * C39 (H2 = a): o que o estorno deste lançamento REABRE, dito na janela antes
 * de estornar — "O pacote volta a ter R$ 900,00 a receber…". Nulo quando nada
 * reabre (o atendimento tem o aviso dele; produto e crédito vendido se
 * estornam pela venda; a venda cancelada não reabre). A mesma régua de
 * `estornar_e_reabrir`.
 */
export async function reaberturaDoEstorno(transactionId: string): Promise<{ texto: string | null; cancelar?: CancelarPeloEstorno; pagoSemDinheiro?: string | null }> {
  try {
    const ctx = await getTenantContext()
    if (!can(ctx, 'financial', 'MANAGE')) return { texto: null }
    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions')
      .select('id, branch_id, type, amount, loyalty_discount, is_paid, due_date, appointment_id, product_sale_id, credito_vendido_id, client_package_id, treatment_plan_id, procedure_sale_id, branches!inner(tenant_id)')
      .eq('id', transactionId).maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) return { texto: null }
    // A23 da 10ª, em toda porta do estorno (a ficha, o PDV e o atendimento não traziam o texto): pago todo
    // com os pontos ou o voucher, a janela diz que nenhum dinheiro volta.
    const pagoSemDinheiro = (await pagosSemDinheiro([tx as unknown as LancamentoSemDinheiro]))[tx.id as string] ?? null
    if (tx.type !== 'INCOME' || tx.appointment_id || tx.product_sale_id || tx.credito_vendido_id) return { texto: null, pagoSemDinheiro }
    // EX-08: os pontos e o voucher voltam à cliente, e a venda volta a dever a parte que eles pagaram.
    const daFidelidade = Number(tx.loyalty_discount ?? 0)
    // D1 da 35ª (DP-08; decisão do Claude, 27/11): quem tem só o Financeiro em
    // Gerenciar não abre a ficha nem a página do plano — o cancelamento vai na
    // própria janela (a mesma janela do pacote, do plano e da sessão pré-paga;
    // as actions conferem de novo a permissão e a unidade).
    if (tx.client_package_id) {
      const cp = await ler(admin.from('client_packages').select('cancelado_em, total_sessions, used_sessions').eq('id', tx.client_package_id).maybeSingle(), 'ler o pacote')
      if (!cp || cp.cancelado_em) return { texto: null }
      const usadas = Number(cp.used_sessions ?? 0), total = Number(cp.total_sessions ?? 0)
      const cancela = usadas < total
      // A6 da 19ª: as sessões já feitas seguem feitas — a janela diz quantas.
      return {
        texto: textoDaReaberturaDoPacote(Number(tx.amount) + daFidelidade, usadas, total, cancela ? 'aqui' : 'na ficha', tx.due_date as string | null, !!pagoSemDinheiro), pagoSemDinheiro,
        ...(cancela ? { cancelar: { tipo: 'PACOTE', id: tx.client_package_id as string } as const } : {}),
      }
    }
    if (tx.treatment_plan_id) {
      const tp = await ler(admin.from('treatment_plans').select('cancelado_em, status').eq('id', tx.treatment_plan_id).maybeSingle(), 'ler o plano')
      if (!tp || tp.cancelado_em) return { texto: null }
      const cancela = tp.status === 'ACCEPTED'
      return {
        texto: textoDaReaberturaDoPlano(Number(tx.amount) + daFidelidade, cancela ? 'aqui' : 'na ficha', tx.due_date as string | null, !!pagoSemDinheiro), pagoSemDinheiro,
        ...(cancela ? { cancelar: { tipo: 'PLANO', id: tx.treatment_plan_id as string } as const } : {}),
      }
    }
    if (tx.procedure_sale_id) {
      // As sessões que se cancelam: as livres (a agendada se cancela na agenda — A11 da 31ª).
      const livres = ((await ler(admin.from('procedure_sale_units').select('id, numero')
        .eq('sale_id', tx.procedure_sale_id).eq('status', 'DISPONIVEL').is('appointment_id', null)
        .order('numero'), 'ler as sessões do pré-pago')) ?? []) as { id: string; numero: number }[]
      return {
        texto: textoDaReaberturaDoPrePago(Number(tx.amount) + daFidelidade, livres.length ? 'aqui' : 'na ficha', tx.due_date as string | null, !!pagoSemDinheiro), pagoSemDinheiro,
        ...(livres.length ? { cancelar: { tipo: 'PRE_PAGO', sessoes: livres.map(u => ({ id: u.id, numero: Number(u.numero) })) } as const } : {}),
      }
    }
    return { texto: null }
  } catch {
    return { texto: null }
  }
}

/** De onde vem o dinheiro que as janelas de cancelar e de devolver parte devolvem. */
export type OrigemDaDevolucao = { tipo: 'PACOTE' | 'PLANO' | 'PRE_PAGO' | 'PRODUTO'; id: string }

/**
 * Os pagamentos da venda que a janela de cancelar (pacote, plano, sessão do
 * pré-pago) ou de "Devolver parte da venda" pode estornar, na ordem do estorno
 * (o mais novo primeiro, como `private.cancelamento_dinheiro` e
 * `produto_devolver_itens`), com a taxa de cada um e sem o valor dela
 * (extensão da D5 da 67ª; EX-05, MQ-08). A janela faz a conta do que o estorno
 * pega (`pagamentosTocados`). De quem estorna (EX-01), com a unidade ao alcance.
 * Nada a dizer: vazio.
 */
export async function pagosDaDevolucao(origem: OrigemDaDevolucao): Promise<{ pagos: PagamentoDaDevolucao[] }> {
  try {
    const ctx = await getTenantContext()
    if (!podeEstornar(ctx) || !origem || !ehUuid(origem.id)) return { pagos: [] }
    const admin = createAdminClient()
    let chave: 'client_package_id' | 'treatment_plan_id' | 'procedure_sale_id' | 'product_sale_id'
    let id = origem.id
    if (origem.tipo === 'PACOTE') chave = 'client_package_id'
    else if (origem.tipo === 'PLANO') chave = 'treatment_plan_id'
    else if (origem.tipo === 'PRODUTO') chave = 'product_sale_id'
    else if (origem.tipo === 'PRE_PAGO') {
      // A janela do pré-pago é da SESSÃO; o dinheiro é da venda dela.
      const sessao = await ler(admin.from('procedure_sale_units').select('sale_id').eq('id', origem.id).maybeSingle(),
        'ler a sessão do pré-pago') as { sale_id: string } | null
      if (!sessao) return { pagos: [] }
      chave = 'procedure_sale_id'
      id = sessao.sale_id
    } else return { pagos: [] }
    const linhas = await ler(admin.from('financial_transactions')
      .select('id, branch_id, amount, payment_method, taxa_pct_retrato, notes, category, paid_at, created_at, branches!inner(tenant_id)')
      .eq(chave, id).eq('branches.tenant_id', ctx.tenantId!).eq('type', 'INCOME').eq('is_paid', true).gt('amount', 0)
      .order('paid_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).order('id', { ascending: false }),
    'ler os pagamentos da venda') as {
      id: string; branch_id: string; amount: number | string; payment_method: string | null; taxa_pct_retrato: number | string | null
      notes: string | null; category: string | null; paid_at: string | null; created_at: string
    }[] | null
    // A ordem do banco: coalesce(paid_at, created_at) desc, created_at desc, id desc.
    const desc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0)
    const vivos = (linhas ?? []).filter(l => (l.notes ?? '') !== 'Estornada' && (l.category ?? '') !== 'Estorno')
      .sort((a, b) => desc(new Date(a.paid_at ?? a.created_at).toISOString(), new Date(b.paid_at ?? b.created_at).toISOString())
        || desc(new Date(a.created_at).toISOString(), new Date(b.created_at).toISOString()) || desc(a.id, b.id))
    if (!vivos.length || vivos.some(l => !alcancaUnidade(ctx, l.branch_id))) return { pagos: [] }
    const rede = await ler(admin.from('tenants').select('pix_taxa_pct').eq('id', ctx.tenantId!).maybeSingle(),
      'ler a taxa do Pix da rede') as { pix_taxa_pct: number | string | null } | null
    const pixDaRede = Number(rede?.pix_taxa_pct ?? 0)
    return {
      pagos: vivos.map(l => ({
        valor: Number(l.amount),
        taxa: taxaDoPagamento({ metodo: l.payment_method, retrato: l.taxa_pct_retrato == null ? null : Number(l.taxa_pct_retrato) }, pixDaRede),
      })),
    }
  } catch {
    return { pagos: [] }
  }
}

/**
 * A7 da 20ª simulação (princípio 3): o que o estorno deste pagamento faz com a
 * comissão e com a taxa, dito na janela antes de estornar — a comissão que ele
 * deixou liberada (por pessoa, a quem vê quanto cada um ganha) volta a
 * aguardar, ou sai junto na venda de produto; a taxa do cartão (e a do Pix,
 * quando o Pix teve taxa — D3 da 66ª) sai da conta.
 * Lê as linhas de comissão da venda do lançamento e o extrato delas
 * (`commissions`, a soma é o liberado agora). Nulo quando nada muda.
 */
export async function comissaoETaxaDoEstorno(transactionId: string): Promise<{ texto: string | null; taxa?: TaxaDoEstorno }> {
  try {
    const ctx = await getTenantContext()
    if (!can(ctx, 'financial', 'MANAGE') || !ehUuid(transactionId)) return { texto: null }
    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions')
      .select('branch_id, type, is_paid, payment_method, taxa_pct_retrato, appointment_id, product_sale_id, client_package_id, treatment_plan_id, procedure_sale_id, branches!inner(tenant_id)')
      .eq('id', transactionId).maybeSingle(), 'buscar o lançamento') as Record<string, unknown> | null
    const txTenant = (tx?.branches as { tenant_id: string } | null | undefined)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) return { texto: null }
    if (tx.type !== 'INCOME' || !tx.is_paid) return { texto: null }
    const cartao = tx.payment_method === 'CREDIT_CARD' || tx.payment_method === 'DEBIT_CARD'
    // D3 da 66ª (EX-05, MQ-08; DC10, decisão do Claude): o Pix com taxa também diz que ela sai da conta.
    // A taxa é a gravada no pagamento (o retrato); sem retrato, a do Pix da rede — a mesma régua da conta
    // (`private.taxa_gravada_do_cartao`, e sem ela a taxa da maquininha). Só se há taxa, nunca o valor.
    let pix = false
    if (tx.payment_method === 'PIX') {
      if (tx.taxa_pct_retrato != null) pix = Number(tx.taxa_pct_retrato) > 0
      else {
        const rede = await ler(admin.from('tenants').select('pix_taxa_pct').eq('id', ctx.tenantId!).maybeSingle(),
          'ler a taxa do Pix da rede') as { pix_taxa_pct: number | string | null } | null
        pix = Number(rede?.pix_taxa_pct ?? 0) > 0
      }
    }
    const chave = (['product_sale_id', 'appointment_id', 'client_package_id', 'treatment_plan_id', 'procedure_sale_id'] as const)
      .find(k => typeof tx[k] === 'string')
    // D5 da 31ª (CF-16): o que já foi pago num fechamento (status PAID) não
    // "volta a aguardar" — o estorno o desconta no próximo fechamento. Do
    // liberado agora (a soma do extrato), a parte a pagar é o saldo ainda
    // aberto; o resto já saiu num fechamento.
    const liberadas: { pessoa: string; centavos: number; paga: boolean }[] = []
    if (chave) {
      const linhas = await ler(admin.from('commission_lines').select('id, professional_id')
        .eq('tenant_id', ctx.tenantId!).eq(chave, tx[chave] as string), 'ler as comissões da venda') as { id: string; professional_id: string }[] | null
      const ids = (linhas ?? []).map(l => l.id)
      if (ids.length) {
        const extrato = await ler(admin.from('commissions').select('line_id, amount, status').in('line_id', ids),
          'ler o extrato das comissões') as { line_id: string; amount: number | string; status: string | null }[] | null
        const porPessoa = new Map<string, { total: number; aberto: number }>()
        for (const e of extrato ?? []) {
          const pessoa = (linhas ?? []).find(l => l.id === e.line_id)?.professional_id
          if (!pessoa) continue
          const soma = porPessoa.get(pessoa) ?? { total: 0, aberto: 0 }
          const centavos = Math.round(Number(e.amount) * 100)
          soma.total += centavos
          if (e.status !== 'PAID') soma.aberto += centavos
          porPessoa.set(pessoa, soma)
        }
        for (const [pessoa, { total, aberto }] of porPessoa) {
          if (total <= 0) continue
          const aPagar = Math.min(total, Math.max(0, aberto))
          if (aPagar > 0) liberadas.push({ pessoa, centavos: aPagar, paga: false })
          if (total - aPagar > 0) liberadas.push({ pessoa, centavos: total - aPagar, paga: true })
        }
      }
    }
    let comissoes: { nome: string; valor: number }[] | 'OCULTA' = []
    let pagas: { nome: string; valor: number }[] | 'OCULTA' = []
    if (liberadas.length && !veComissaoDeTodos(ctx)) {
      if (liberadas.some(l => !l.paga)) comissoes = 'OCULTA'
      if (liberadas.some(l => l.paga)) pagas = 'OCULTA'
    } else if (liberadas.length) {
      const nomes = await ler(admin.from('users').select('id, name').eq('tenant_id', ctx.tenantId!)
        .in('id', [...new Set(liberadas.map(l => l.pessoa))]), 'ler quem recebe a comissão') as { id: string; name: string | null }[] | null
      const comNome = (l: { pessoa: string; centavos: number }) => ({ nome: nomes?.find(n => n.id === l.pessoa)?.name ?? 'Sem nome', valor: l.centavos / 100 })
      comissoes = liberadas.filter(l => !l.paga).map(comNome)
      pagas = liberadas.filter(l => l.paga).map(comNome)
    }
    // D5 da 67ª: a janela do crédito interno diz a taxa pela escolha (a parte que volta, no parcial).
    return { texto: textoDaComissaoETaxaDoEstorno({ cartao, comissoes, pagas, produto: chave === 'product_sale_id', pix }), taxa: cartao ? 'CARTAO' : pix ? 'PIX' : null }
  } catch {
    return { texto: null }
  }
}

/**
 * Marca como RECEBIDA, antes da data, uma parcela do cartão em N vezes que a
 * operadora deposita (F2c da 5ª simulação: a operadora antecipou). Na data ela
 * vira recebida sozinha — isto é só a antecipação.
 *
 * Não é receita: a venda já entrou inteira no dia dela ("conta no mês do dia
 * da venda", o Heitor, 2026-11-01). Muda só o "A receber da operadora".
 * Quem lança no financeiro (`financial: MANAGE`, sem "só os meus") e alcança
 * a unidade da parcela.
 */
export async function anteciparParcelaDaOperadora(parcelaId: string, slug?: string) {
  return mudarParcelaDaOperadora(parcelaId, slug, 'recebivel_do_cartao_receber', 'marcar a parcela como recebida')
}

/**
 * Desfaz o "Marcar recebida" (r2-fin-02; o Heitor, 2026-11-03: "mudar
 * solicitando confirmação antes de desfazer"): a parcela ANTECIPADA volta a
 * receber. A que venceu (recebida sozinha na data), a cancelada e a
 * estornada, o banco recusa. A confirmação é da tela. Mesma permissão e
 * alcance do marcar.
 */
export async function desfazerRecebimentoDaParcelaDaOperadora(parcelaId: string, slug?: string) {
  return mudarParcelaDaOperadora(parcelaId, slug, 'recebivel_do_cartao_desfazer', 'desfazer o recebimento da parcela')
}

async function mudarParcelaDaOperadora(
  parcelaId: string, slug: string | undefined,
  funcao: 'recebivel_do_cartao_receber' | 'recebivel_do_cartao_desfazer', oQue: string,
) {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'financial', 'MANAGE')
    if (!/^[0-9a-f-]{36}$/i.test(parcelaId)) return { error: 'Parcela não encontrada.' }

    const admin = createAdminClient()
    const parcela = await ler(admin
      .from('recebiveis_do_cartao')
      .select('branch_id, tenant_id')
      .eq('id', parcelaId)
      .maybeSingle(), 'buscar a parcela da operadora')
    if (!parcela || parcela.tenant_id !== ctx.tenantId || !alcancaUnidade(ctx, parcela.branch_id as string)) {
      return { error: 'Parcela não encontrada.' }
    }
    await gravar(
      admin.rpc(funcao, {
        p_tenant: ctx.tenantId!, p_recebivel: parcelaId, p_ator: ctx.internalUserId ?? ctx.userId,
      }),
      oQue,
    )
    if (slug) revalidatePath(`/${slug}/financeiro`)
    revalidatePath('/admin/financeiro')
    return { success: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Remarca o vencimento de um lançamento em aberto (A37 da 9ª simulação: a
 * parcela do crediário só tinha "Pagar"). Quem tem o Financeiro em Gerenciar,
 * sem "só os meus", e alcança a unidade. O histórico fica no lançamento
 * (`vencimentos_anteriores`: de, para, quem, quando, o motivo), numa
 * gravação só (`lancamento_remarcar_vencimento`).
 */
export async function remarcarVencimento(transactionId: string, dia: string, motivo?: string | null): Promise<{ error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'financial', 'MANAGE')
    if (typeof dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { error: 'Escolha o novo vencimento.' }
    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions')
      .select('branch_id, branches!inner(tenant_id)').eq('id', transactionId).maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) return { error: 'Lançamento não encontrado.' }
    const { error } = await admin.rpc('lancamento_remarcar_vencimento', {
      p_tenant: ctx.tenantId!, p_lancamento: transactionId, p_vencimento: vencimentoDoDia(dia),
      p_ator: ctx.internalUserId ?? null, p_ator_nome: ctx.userName || null,
      p_motivo: (motivo ?? '').trim().slice(0, 300) || null,
    })
    if (error) return { error: error.code === 'P0001' ? error.message : mensagemDoErro(error) }
    revalidatePath('/[slug]/financeiro', 'page')
    revalidatePath('/admin/financeiro')
    revalidatePath('/[slug]/clients/[id]', 'page')
    revalidatePath('/admin/clients/[id]', 'page')
    return {}
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * A bandeira do cartão informada (ou trocada) depois do pagamento, na linha das
 * Movimentações (o Heitor, 28/11, à R49: "Informa depois, nas Movimentações (a
 * proposta)"). Quem tem o Financeiro em Gerenciar, na unidade ao alcance; só o
 * recebimento pago no cartão, e só enquanto a operadora não pagou nenhuma
 * parcela (`recusaDaBandeiraDepois`, a régua do gatilho). A conta é do banco:
 * a troca de `cartao_bandeira` refaz o prazo e a taxa das parcelas da operadora
 * (`trg_recebiveis_do_cartao`), a taxa retratada (`trg_taxa_do_lancamento`) e
 * a comissão (`trg_comissoes_do_pagamento`); a Auditoria registra pelo gatilho
 * dela, com quem gravou. `bandeira` nula = "Não informada".
 */
export async function informarBandeiraDoCartao(transactionId: string, bandeira: string | null): Promise<{ error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'financial', 'MANAGE')
    if (!ehUuid(transactionId)) return { error: 'Lançamento não encontrado.' }
    const nova = bandeira === null || bandeira === '' ? null : bandeira
    if (nova !== null && !ehBandeira(nova)) return { error: 'Bandeira do cartão desconhecida: use Visa, Mastercard, Elo, Amex, Hipercard ou Outras.' }

    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions')
      .select('branch_id, type, is_paid, notes, category, payment_method, cartao_bandeira, branches!inner(tenant_id)')
      .eq('id', transactionId).maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) return { error: 'Lançamento não encontrado.' }

    // As parcelas da operadora, em páginas (o crédito em muitas vezes passa de mil).
    const parcelas = await lerTodas<{ recebida_em: string | null; cancelada_em: string | null; estornada_em: string | null; vencimento: string | null }>(
      (de, ate) => admin.from('recebiveis_do_cartao')
        .select('recebida_em, cancelada_em, estornada_em, vencimento')
        .eq('tenant_id', ctx.tenantId!).eq('transaction_id', transactionId)
        .order('parcela_numero').range(de, ate),
      'ler as parcelas da operadora')
    const recusa = recusaDaBandeiraDepois({
      type: tx.type as string, is_paid: !!tx.is_paid, notes: tx.notes as string | null,
      category: tx.category as string | null, payment_method: tx.payment_method as string | null,
    }, parcelas, new Date())
    if (recusa) return { error: recusa }
    if ((tx.cartao_bandeira ?? null) === nova) return {}

    // A linha devolvida confere que gravou (o lançamento estornado no meio do caminho não muda).
    const { data, error } = await admin.from('financial_transactions')
      .update({ cartao_bandeira: nova })
      .eq('id', transactionId).eq('is_paid', true).or('notes.is.null,notes.neq.Estornada')
      .select('id')
    if (error) return { error: error.code === 'P0001' ? error.message : mensagemDoErro(error) }
    if (!data?.length) return { error: 'Este recebimento mudou: recarregue a tela.' }

    revalidatePath('/[slug]/financeiro', 'page')
    revalidatePath('/admin/financeiro')
    return {}
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Cancela a conta a pagar PENDENTE (o Heitor, 28/11, à R50: "“Cancelar” na
 * conta pendente, e lançar as partes"): quem paga só uma parte cancela a conta,
 * com o motivo, e lança as partes. Quem tem o Financeiro em Gerenciar, na
 * unidade ao alcance; só a despesa sem pagamento nenhum
 * (`recusaDoCancelarAConta`). É MARCA, nunca apagar (CLAUDE.md §14): o estado
 * que já derruba o a receber e o a pagar sem dinheiro (`notes = 'Estornada'`
 * no lançamento não pago, o motivo em `estorno_motivo`), que todo número do
 * a pagar já tira. A Auditoria registra pelo gatilho dela, com quem gravou.
 */
export async function cancelarContaAPagar(transactionId: string, motivo: string): Promise<{ error?: string }> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'financial', 'MANAGE')
    if (!ehUuid(transactionId)) return { error: 'Lançamento não encontrado.' }
    const porque = (typeof motivo === 'string' ? motivo : '').trim().slice(0, 300)

    const admin = createAdminClient()
    const tx = await ler(admin.from('financial_transactions')
      .select('branch_id, type, is_paid, notes, category, branches!inner(tenant_id)')
      .eq('id', transactionId).maybeSingle(), 'buscar o lançamento')
    const txTenant = (tx?.branches as unknown as { tenant_id: string } | null)?.tenant_id
    if (!tx || txTenant !== ctx.tenantId || !alcancaUnidade(ctx, tx.branch_id as string)) return { error: 'Lançamento não encontrado.' }
    const recusa = recusaDoCancelarAConta({
      type: tx.type as string, is_paid: !!tx.is_paid, notes: tx.notes as string | null, category: tx.category as string | null,
    }, porque)
    if (recusa) return { error: recusa }

    // Só se ainda está em aberto: a paga no meio do caminho não se cancela (a linha devolvida confere).
    const { data, error } = await admin.from('financial_transactions')
      .update({ notes: 'Estornada', estorno_motivo: porque })
      .eq('id', transactionId).eq('type', 'EXPENSE').eq('is_paid', false).or('notes.is.null,notes.neq.Estornada')
      .select('id')
    if (error) return { error: error.code === 'P0001' ? error.message : mensagemDoErro(error) }
    if (!data?.length) return { error: 'Esta conta mudou: recarregue a tela.' }

    revalidatePath('/[slug]/financeiro', 'page')
    revalidatePath('/admin/financeiro')
    return {}
  } catch (e) {
    if ((e as { digest?: string })?.digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

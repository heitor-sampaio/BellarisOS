import { situacaoDoVencimento, textoDoVencimento, diasAteOVencimento } from '@/lib/financeiro/vencimentos'
import { anterioresEmAbertoEmTexto, type ParcelaParaAdiantar } from '@/lib/pdv/situacoes'
import type { TenantContext } from '@estetica-os/types'
import { can, podeReceber, alcancaUnidade } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { formaDoLancamento, rotuloDaForma } from '@/lib/financeiro/formas'
import { juntarAsFormasDaParcela, formasDaParcelaEmTexto, type FormaDaParcela } from '@/lib/financeiro/formas-da-parcela'
import { nomeDaLinhaDoLancamento, nomeDaLinhaDoPlano } from '@/lib/financeiro/nome-da-parcela'
import { procedimentosDosPlanos } from '@/lib/financeiro/procedimentos-do-plano'
import { nomeDoPlano } from '@/lib/plano-de-tratamento/nome'
import { configDaRede, vendaDeProdutoNaoPontua } from '@/lib/fidelidade/leitura'
import { pagosComFidelidade } from '@/lib/financeiro/pago-sem-dinheiro'
import { descontosDosLancamentos } from '@/lib/financeiro/desconto-do-lancamento'
import { descontoDaLinhaDaFicha } from '@/lib/clientes/pagamento-na-linha-do-tempo'
import { ordenarTransacoesDaFicha } from '@/lib/clientes/ordem-das-transacoes'
import { linhaDaMovimentacao, type EstornoDoLancamento, type LancamentoParaNota } from '@/lib/financeiro/notas-do-lancamento'
import { estornosDosLancamentos } from '@/lib/financeiro/estornos-dos-lancamentos'
import { creditoDasDevolucoesDosLancamentos } from '@/lib/financeiro/devolucao-em-credito'
import { getAtendimentosAReceber, atendimentosNoEmAbertoDaCliente, type ListaAReceber } from '@/lib/metrics/a-receber'
import type { ProfileTransaction, ProfileInternalCredit } from '@/components/branch/client-profile'
import type { RemarcacaoDoVencimento } from '@/components/shared/remarcar-vencimento'

/**
 * O financeiro da ficha da cliente — o mesmo nos dois portais (a ficha da
 * unidade e a da rede repetiam a leitura).
 *
 * Quem vê: o financeiro ou quem recebe (simulação de 2026-10-20: a aba abria
 * para o SDR). Quem vê, vê tudo da cliente.
 *
 * Os totais vêm do banco (`metrics_financeiro_do_cliente`): a aba somava na
 * tela as últimas 50 linhas.
 */
export interface FinanceiroDaFicha {
  veFinanceiro:    boolean
  transactions:    ProfileTransaction[]
  internalCredits: ProfileInternalCredit[]
  totais:          { pago: number; aReceber: number; credito: number | null }
  aReceber:        ListaAReceber
  /**
   * CX3: a comanda do PDV a que o "Receber no PDV" da ficha leva — a do
   * atendimento a receber mais antigo numa unidade ao alcance de quem lê.
   */
  comandaParaReceber: { comandaId: string | null; unidadeId: string; slug: string } | null
  /**
   * A2 da 25ª: os planos ACEITOS e ainda não recebidos — não estão no "A
   * receber" (o aceite não lança dinheiro; o plano é venda quando é pago), e a
   * ficha diz quais, quanto (`metrics_financeiro_do_plano`) e a comanda do PDV.
   */
  planosNaoRecebidos: PlanoNaoRecebido[]
}

export interface PlanoNaoRecebido {
  id: string; nome: string; valor: number
  comandaId: string | null; unidadeId: string; slug: string
}

const VAZIO: ListaAReceber = { itens: [], total: { n: 0, valor: 0 } }

type Linha = {
  id: string; type: string; description: string; amount: number | string; payment_method: string | null
  cartao_vezes: number | null; cartao_bandeira: string | null; is_paid: boolean; paid_at: string | null; created_at: string; due_date: string | null
  notes: string | null; category: string | null; appointment_id: string | null; parcela_numero: number | null
  parcela_total: number | null
  product_sale_id: string | null
  credito_vendido_id: string | null
  client_package_id: string | null; procedure_sale_id: string | null; treatment_plan_id: string | null
  branch_id: string | null
  loyalty_discount: number | string | null
  sale_discount: number | string | null; desconto_motivo: string | null
  estorno_de: string | null
  valor_antes_do_estorno: number | string | null
  vencimentos_anteriores: RemarcacaoDoVencimento[] | null
  appointment: { scheduled_at: string; professional_id: string | null; procedures: { name: string } | null } | null
}

export async function financeiroDaFicha(ctx: TenantContext, clientId: string): Promise<FinanceiroDaFicha> {
  const veFinanceiro = can(ctx, 'financial', 'VIEW') || podeReceber(ctx)
  if (!veFinanceiro) {
    return { veFinanceiro, transactions: [], internalCredits: [], totais: { pago: 0, aReceber: 0, credito: null }, aReceber: VAZIO, comandaParaReceber: null, planosNaoRecebidos: [] }
  }
  const admin = createAdminClient()

  const [linhas, totaisRaw, aReceber, creditos, planosNaoRecebidos] = await Promise.all([
    lerTodas<unknown>((de, ate) => admin.from('financial_transactions')
        .select(`id, type, description, amount, payment_method, cartao_vezes, cartao_bandeira, is_paid, paid_at, created_at, due_date, notes, category, appointment_id, parcela_numero, parcela_total, product_sale_id, credito_vendido_id, client_package_id, procedure_sale_id, treatment_plan_id, branch_id, loyalty_discount, sale_discount, desconto_motivo, estorno_de, valor_antes_do_estorno, vencimentos_anteriores,
          branches!inner(tenant_id),
          appointment:appointments!financial_transactions_appointment_id_fkey(scheduled_at, professional_id, procedures(name))`)
        .eq('client_id', clientId).eq('branches.tenant_id', ctx.tenantId!)
        .order('created_at', { ascending: false }).order('id').range(de, ate),
      'carregar os lançamentos da cliente'),
    ler(admin.rpc('metrics_financeiro_do_cliente', { p_tenant: ctx.tenantId!, p_client: clientId, p_profissional: null }),
      'calcular os totais da cliente'),
    getAtendimentosAReceber({ tenantId: ctx.tenantId!, clienteId: clientId }),
    ler(admin.from('internal_credits')
      .select('id, amount, description, created_at, concedido, transaction_id, credito_vendido_id').eq('client_id', clientId)
      .order('created_at', { ascending: false }), 'carregar o crédito interno'),
    planosAceitosNaoRecebidos(ctx.tenantId!, clientId),
  ])

  const t = ((totaisRaw ?? []) as { pago: number | string; a_receber: number | string; credito: number | string | null }[])[0]
  // A40 da 6ª simulação: com a fidelidade ligada e a venda de produto sem
  // pontuar (a regra de padrão, D4), o lançamento da venda diz por quê — a
  // ficha mostrava o pago e nada sobre os pontos que não vieram.
  const produtoNaoPontua = await vendaDeProdutoNaoPontua(ctx.tenantId!, admin)
  // PD-03 (D10 da 42ª): o pago com pontos ou voucher, à parte na linha — também com dinheiro junto.
  // Com o programa desligado, nenhum sinal de pontos (fidelidade.md).
  const comFidelidade: Record<string, string> = (await configDaRede(ctx.tenantId!, admin)).enabled
    ? await pagosComFidelidade(linhas as Linha[]) : {}
  // VD-10 (D2 da 64ª): o desconto e o motivo do pagamento, o mesmo texto do Financeiro e do app da cliente.
  const descontos = await descontosDosLancamentos(linhas as Linha[])
  // A5 da 31ª (princípio 3): a parcela do plano diz os procedimentos dele, como no PDV.
  const dosPlanos = await procedimentosDosPlanos((linhas as Linha[]).map(l => l.treatment_plan_id))
  // O "hoje" do vencimento é o da unidade do lançamento (F64, C4).
  const fusos = new Map<string, string>()
  for (const b of new Set((linhas as Linha[]).map(l => l.branch_id ?? ''))) fusos.set(b, await fusoDaUnidade(ctx.tenantId, b || null))
  // A5 da 66ª (princípio 3; EX-11, "quem lê não desconta duas vezes"): o pagamento
  // estornado em parte mostra o valor de antes e o estornado com o dia, como as
  // Movimentações (R69) — o dia de cada estorno no fuso da unidade do pagamento.
  const porFuso = new Map<string, Linha[]>()
  for (const l of linhas as Linha[]) {
    const f = fusos.get(l.branch_id ?? '')!
    porFuso.set(f, [...(porFuso.get(f) ?? []), l])
  }
  const [emCredito, ...estornosPorFuso] = await Promise.all([
    creditoDasDevolucoesDosLancamentos(ctx.tenantId!, linhas as Linha[]),
    ...[...porFuso].map(([f, ls]) => estornosDosLancamentos(ctx.tenantId!, ls, f)),
  ])
  const estornos: Record<string, EstornoDoLancamento[]> = Object.assign({}, ...estornosPorFuso)
  // A3 da 21ª (o A5 da 20ª no PDV): a parcela recebida antes das anteriores da
  // mesma venda avisa também no "Receber" da ficha. As parcelas em aberto, como o PDV as lê.
  const vendaDaLinha = (l: Linha) => l.client_package_id ?? l.procedure_sale_id ?? l.product_sale_id ?? l.credito_vendido_id ?? l.treatment_plan_id ?? l.appointment_id ?? null
  const emAberto: ParcelaParaAdiantar[] = (linhas as Linha[])
    .filter(l => l.type === 'INCOME' && !l.is_paid && l.notes !== 'Estornada' && l.parcela_numero != null)
    .map(l => ({
      id: l.id, numero: l.parcela_numero, total: l.parcela_total, venda: vendaDaLinha(l),
      vencimento: textoDoVencimento(l.due_date, new Date(), fusos.get(l.branch_id ?? '')),
    }))
  const adiantadaDe = (l: Linha) => {
    const p = emAberto.find(o => o.id === l.id)
    return p ? anterioresEmAbertoEmTexto(p, emAberto) : null
  }
  // D7 da 10ª e item 17 do escopo de 18/11: o em aberto primeiro, pelo vencimento
  // (a vencida primeiro); o resto pela data que a linha mostra (ordenarTransacoesDaFicha).
  // Limite da 21ª: a parcela recebida em várias formas é UMA linha (o total e cada forma).
  const agora = new Date()
  const porId = new Map((linhas as Linha[]).map(l => [l.id, l]))
  // A revisão da A5 da 66ª: a parcela em várias formas soma o valor de antes de cada forma.
  const emFormas = (fs: FormaDaParcela[]) => valorDaParcelaEmFormasNaFicha(fs, Object.fromEntries(fs.map(f => [f.id, porId.get(f.id)!])), emCredito, estornos)
  const vencidaNaFicha = (l: Linha) => l.type === 'INCOME' && !l.is_paid && l.notes !== 'Estornada'
    && situacaoDoVencimento(l.due_date, agora, fusos.get(l.branch_id ?? '')) === 'VENCIDA'
  const transactions: ProfileTransaction[] = ordenarTransacoesDaFicha<ProfileTransaction>([...juntarAsFormasDaParcela(linhas as Linha[]).map(l => {
    const daParcela = l.formasDaParcela ? emFormas(l.formasDaParcela) : null
    return {
    id:            l.id,
    description:   l.description,
    amount:        Number(l.amount),
    paymentMethod: l.payment_method,
    // A5 da 66ª: o valor de antes do estorno, com a nota; a parcela em várias formas soma o de cada forma.
    ...(daParcela ? { valorNaLista: daParcela.valorNaLista, estornoParcial: daParcela.estornoParcial }
      : valorDaLinhaDaFicha(l, emCredito[l.id] ?? 0, estornos[l.id] ?? [])),
    cartaoVezes:   l.cartao_vezes,
    semPontos:     produtoNaoPontua && !!l.product_sale_id && l.is_paid && l.type === 'INCOME' && l.notes !== 'Estornada',
    // A parcela em várias formas é uma linha: os pontos e o voucher moram numa das formas dela.
    pagoComFidelidade: comFidelidade[l.id] ?? l.formasDaParcela?.map(fm => comFidelidade[fm.id]).find(Boolean) ?? null,
    // O estornado e o estorno não levam o desconto (como no app da cliente).
    desconto:      descontoDaLinhaDaFicha(l, descontos),
    // D6: a parcela do crediário sem meio diz "Com a clínica".
    forma:         formaDoLancamento({ metodo: l.payment_method, vezes: l.cartao_vezes, bandeira: l.cartao_bandeira, pago: l.is_paid, parcela: l.parcela_numero }),
    isPaid:        l.is_paid,
    paidAt:        l.paid_at,
    createdAt:     l.created_at,
    // A16 da 30ª (CR-05): o procedimento e a parcela ("Microagulhamento — parcela 2/3").
    procedureName: nomeDaLinhaDoLancamento(l.appointment?.procedures?.name, { numero: l.parcela_numero, total: l.parcela_total, descricao: l.description })
      ?? (l.treatment_plan_id ? nomeDaLinhaDoPlano(dosPlanos.get(l.treatment_plan_id) ?? [], l.description) : null),
    scheduledAt:   l.appointment?.scheduled_at ?? null,
    dueDate:       l.due_date,
    // FU-02 (arremate do D4 da 47ª): o pagamento da linha do tempo no relógio da unidade do lançamento.
    fuso:          l.branch_id ? (fusos.get(l.branch_id) ?? null) : null,
    // A12 da 44ª (CR-11): "Vencimento remarcado: era …", como no A receber.
    vencimentosAnteriores: l.vencimentos_anteriores,
    // D13 da 9ª: "Vencida em 05/11" (o dia decidido aqui, no servidor).
    vencida:       vencidaNaFicha(l),
    // Item 17: "Vencida há N dias", de dia a dia no fuso da unidade do lançamento.
    diasVencida:   vencidaNaFicha(l) ? -diasAteOVencimento(l.due_date!, agora, fusos.get(l.branch_id ?? '')) : null,
    isCheckout:    !l.appointment_id && l.category !== 'Estorno',
    // O estorno com o sinal certo e o original marcado (D6, 2026-10-28).
    estornada:     l.notes === 'Estornada',
    estorno:       l.category === 'Estorno',
    saida:         l.type === 'EXPENSE',
    parcela:       l.parcela_numero,
    // A32 da 12ª: o estorno pela ficha abre a janela certa.
    vendaDeProduto: !!l.product_sale_id,
    vendaDeCredito: !!l.credito_vendido_id,
    doAtendimento:  !!l.appointment_id,
    adiantada:      adiantadaDe(l),
    // O texto fala o valor da linha (o de antes); a ação de cada forma, o que ficou.
    formas:         l.formasDaParcela && daParcela
      ? { texto: formasDaParcelaEmTexto(daParcela.formasParaOTexto), itens: l.formasDaParcela.map(f => ({ id: f.id, rotulo: rotuloDaForma(f.forma, f.vezes), valor: f.valor, metodo: f.forma })) }
      : null,
    }
  }), ...concluidosSemPagamento(aReceber, linhas as Linha[])])

  const primeira = aReceber.itens.find(a => alcancaUnidade(ctx, a.branchId)) ?? null
  return {
    veFinanceiro, transactions, aReceber, planosNaoRecebidos,
    comandaParaReceber: primeira ? { comandaId: primeira.comandaId, unidadeId: primeira.branchId, slug: primeira.branchSlug } : null,
    internalCredits: ((creditos ?? []) as { id: string; amount: number | string; description: string; created_at: string; concedido: boolean | null; transaction_id: string | null; credito_vendido_id: string | null }[])
      // A41 da 9ª: de onde veio cada crédito (o concedido nunca teve dinheiro).
      // A29 da 10ª: o comprado (o "vale" do Vender), que entra no Investido total na compra.
      .map(c => ({ id: c.id, amount: Number(c.amount), description: c.description, createdAt: c.created_at, concedido: !!c.concedido, transactionId: c.transaction_id, comprado: !!c.credito_vendido_id })),
    totais: {
      pago:     Number(t?.pago ?? 0),
      aReceber: Number(t?.a_receber ?? 0),
      credito:  t?.credito == null ? null : Number(t.credito),
    },
  }
}

/**
 * A5 da 66ª (princípio 3; a razão da vendas-financeiro:EX-11, "quem lê não
 * desconta duas vezes"): a linha da ficha diz o pagamento como as Movimentações
 * (`linhaDaMovimentacao`, R69 — o Heitor, 30/11: "O valor de antes, com o
 * estorno ligado (a proposta)"). O estornado em parte mostra o valor de ANTES,
 * com "R$ 120,00 estornados em 03/12", e a linha do estorno é a que tira; a
 * parte que virou crédito interno na devolução, também. Só a tela: o `amount`
 * (o que ficou) segue para as ações da linha, e os totais vêm do banco.
 */
export function valorDaLinhaDaFicha(
  l: LancamentoParaNota, emCredito: number, estornos: readonly EstornoDoLancamento[],
): { valorNaLista: number; estornoParcial: string | null } {
  const linha = linhaDaMovimentacao(l, emCredito, estornos)
  return { valorNaLista: linha.valor, estornoParcial: linha.nota }
}

/**
 * A revisão da A5 da 66ª (princípio 3; EX-11): a parcela recebida em várias
 * formas é uma linha (`juntarAsFormasDaParcela`), que somava o que SOBROU de
 * cada forma — com a linha do estorno embaixo, quem lia descontava duas vezes.
 * O valor soma o de antes do estorno de cada forma (`linhaDaMovimentacao`), a
 * nota diz o estornado de cada uma ("Pix: R$ 120,00 estornados em 03/12") e o
 * texto das formas fala os mesmos valores. Só a tela: as ações de cada forma
 * seguem com o valor que ficou.
 */
export function valorDaParcelaEmFormasNaFicha(
  formas: readonly FormaDaParcela[],
  lancamentos: Record<string, LancamentoParaNota>,
  emCredito: Record<string, number>,
  estornos: Record<string, readonly EstornoDoLancamento[]>,
): { valorNaLista: number; estornoParcial: string | null; formasParaOTexto: FormaDaParcela[] } {
  const linhas = formas.map(f => ({ f, l: linhaDaMovimentacao(lancamentos[f.id] ?? { type: 'INCOME', amount: f.valor, is_paid: true }, emCredito[f.id] ?? 0, estornos[f.id] ?? []) }))
  const centavos = linhas.reduce((t, x) => t + Math.round(x.l.valor * 100), 0)
  const notas = linhas.filter(x => x.l.nota).map(x => `${rotuloDaForma(x.f.forma, x.f.vezes)}: ${x.l.nota}`)
  return {
    valorNaLista: centavos / 100,
    estornoParcial: notas.length ? notas.join(' · ') : null,
    formasParaOTexto: linhas.map(x => ({ ...x.f, valor: x.l.valor })),
  }
}

/**
 * A15 da 44ª (FN-07, princípio 3): o atendimento concluído que o "A receber"
 * da ficha conta, como linha própria da lista — o total o somava, e a lista não
 * tinha a linha (a cobrança do avulso reaberta pelo estorno, EX-09). A régua é a
 * do total (`atendimentosNoEmAbertoDaCliente`); o valor, o de `atendimentos_a_receber`.
 */
function concluidosSemPagamento(aReceber: ListaAReceber, linhas: Linha[]): ProfileTransaction[] {
  return atendimentosNoEmAbertoDaCliente(aReceber.itens, linhas).map(a => ({
    id:            `atendimento-${a.appointmentId}`,
    description:   a.procedureName ?? 'Atendimento',
    amount:        a.price,
    paymentMethod: null,
    forma:         null,
    isPaid:        false,
    paidAt:        null,
    createdAt:     a.completedAt ?? a.scheduledAt,
    procedureName: a.procedureName,
    scheduledAt:   a.scheduledAt,
    dueDate:       null,
    concluidoSemPagamento: true,
    doAtendimento: true,
  }))
}

/**
 * A2 da 25ª: os planos aceitos da cliente sem recebimento nenhum — a mesma
 * régua do resumo do plano (`getResumoDoPlano`: nenhum lançamento de receita
 * vivo). O valor é o do plano (`metrics_financeiro_do_plano`).
 */
async function planosAceitosNaoRecebidos(tenantId: string, clientId: string): Promise<PlanoNaoRecebido[]> {
  const admin = createAdminClient()
  const planos = ((await ler(admin.from('treatment_plans').select('id, name, branch_id, branches!inner(tenant_id, slug)')
    .eq('client_id', clientId).eq('status', 'ACCEPTED').eq('branches.tenant_id', tenantId)
    .order('created_at'), 'buscar os planos aceitos da cliente')) ?? []) as unknown as
    { id: string; name: string | null; branch_id: string; branches: { slug: string } | null }[]
  if (!planos.length) return []
  const ids = planos.map(p => p.id)
  // D4 da 68ª (PL-19): o plano se chama pelo nome dado ou, sem ele, pelos procedimentos (`nomeDoPlano`).
  const [vivos, comandas, procsDosPlanos] = await Promise.all([
    ler(admin.from('financial_transactions').select('treatment_plan_id').in('treatment_plan_id', ids).eq('type', 'INCOME')
      .is('estorno_de', null).or('notes.is.null,notes.neq.Estornada'), 'conferir se os planos foram recebidos'),
    ler(admin.from('comandas').select('id, treatment_plan_id').in('treatment_plan_id', ids).is('cancelada_em', null),
      'buscar as comandas dos planos'),
    procedimentosDosPlanos(ids),
  ])
  const recebidos = new Set(((vivos ?? []) as { treatment_plan_id: string }[]).map(v => v.treatment_plan_id))
  const comandaDo = new Map(((comandas ?? []) as { id: string; treatment_plan_id: string }[]).map(c => [c.treatment_plan_id, c.id]))
  const faltam = planos.filter(p => !recebidos.has(p.id))
  const valores = await Promise.all(faltam.map(p =>
    ler(admin.rpc('metrics_financeiro_do_plano', { p_tenant: tenantId, p_plan: p.id }).maybeSingle(), 'o valor do plano')))
  return faltam.map((p, i) => ({
    id: p.id, nome: nomeDoPlano(p.name, procsDosPlanos.get(p.id) ?? []),
    valor: Number((valores[i] as { valor?: number | string } | null)?.valor ?? 0),
    comandaId: comandaDo.get(p.id) ?? null, unidadeId: p.branch_id, slug: p.branches?.slug ?? '',
  }))
}

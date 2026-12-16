import { nomesDasMaquininhas } from '@/lib/financeiro/vezes-da-rede'
import { maquininhaDoRotulo } from '@/lib/financeiro/formas'
import { maquininhaDosEstornos } from '@/lib/financeiro/maquininha-do-estorno'
import { despesasDasComissoes } from '@/lib/financeiro/despesa-das-comissoes'
import { bandeirasQueAindaMudam } from '@/lib/financeiro/bandeiras-que-mudam'
import { linhaDaMovimentacao, notaDoUsoDeCredito, type LancamentoParaNota } from '@/lib/financeiro/notas-do-lancamento'
import { estornosDosLancamentos } from '@/lib/financeiro/estornos-dos-lancamentos'
import { creditoDasDevolucoesDosLancamentos } from '@/lib/financeiro/devolucao-em-credito'
import { redirect } from 'next/navigation'
import { assertPermission, temRecurso, can, vistaPessoal, podeReceber } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { quemCadastraATaxa } from '@/lib/financeiro/quem-cadastra-a-taxa-no-servidor'
import { podeDarBaixa } from '@/lib/financeiro/so-os-meus'
import { abaDoFinanceiro } from '@/lib/financeiro/abas'
import { createAdminClient } from '@/lib/supabase/admin'
import { AdminFinancialView } from '@/components/admin/admin-financial-view'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { dayKeyTZ, startOfDayTZ } from '@/lib/datetime'
import { situacaoDoVencimento } from '@/lib/financeiro/vencimentos'
import { getAReceberVencido } from '@/lib/metrics/vencidas'
import { getAReceberSemCliente } from '@/lib/metrics/a-receber-sem-cliente'
import { nomeDoCsvDosLancamentos } from '@/lib/financeiro/csv-dos-lancamentos'
import { rotuloDoAnterior, rotuloDoAnteriorInteiro, getCore, getByBranch, getMovimentacoes, getEmAberto, getResultadoDoEstoque, getAReceberEmAberto, getAPagarEmAberto, getComposicaoFinanceira, getTaxasDoPeriodo, getSeries } from '@/lib/metrics'
import { granularidadeDoPeriodo } from '@/lib/financeiro/barras'
import { extrasDoCsv, type LancamentoParaOCsv } from '@/lib/financeiro/extras-do-csv'
import { lerTodas } from '@/lib/db'
import { umaUnidadeSo } from '@/lib/unidades/uma-so'
import { unidadesParaLer, periodoDaTela, nomeNaTela } from '@/lib/unidades/da-tela'
import { getAReceberDaOperadora, getParcelasDaOperadora } from '@/lib/metrics/operadora'
import { comOProcedimento, parcelasComOProcedimento } from '@/lib/financeiro/procedimento-do-lancamento'
import { getFluxoDeCaixa } from '@/lib/metrics/fluxo-de-caixa'
import { getTotalDosAtendimentosAReceber } from '@/lib/metrics/a-receber'
import { resultadoDoPeriodo, SEM_ESTOQUE_NO_RESULTADO } from '@/lib/metrics/resultado'
import { foraDoLucro } from '@/components/shared/despesas-do-caixa'
import { descontosDosLancamentos, type LancamentoComDesconto } from '@/lib/financeiro/desconto-do-lancamento'
import { pagosSemDinheiro, pagosComFidelidade, type LancamentoSemDinheiro } from '@/lib/financeiro/pago-sem-dinheiro'
import { configDaRede } from '@/lib/fidelidade/leitura'
import { getTaxaDosLancamentos } from '@/lib/metrics/contadora'
import { fusosDasUnidades } from '@/lib/unidades/fuso-da-unidade'
import { periodoDoFinanceiroDaRede } from '@/lib/metrics/periodo-do-financeiro-da-rede'
import { tagsDaUrl } from '@/lib/tags/filtro-na-url'
import { tagsAtivasDaRede, comAsArquivadasEmUso } from '@/lib/tags/vocabulario'
import { comONomeDoVocabulario } from '@/lib/tags/escolha'
import { selectComAsTags, comAsTags } from '@/lib/financeiro/filtro-de-tags'

/** Lançamento como o select pede. */
type LancamentoLido = {
  loyalty_discount?: number | string | null; fornecedor?: string | null; nota_fiscal?: string | null
  id: string; type: string; category: string | null; description: string; amount: number | string
  payment_method: string | null; cartao_vezes: number | null; maquininha_id?: string | null; is_paid: boolean; paid_at: string | null; due_date: string | null
  created_at: string; branch_id: string; notes: string | null
  cliente: { name: string } | null
} & LancamentoComDesconto

export default async function AdminFinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>
}) {
  const sp     = await searchParams
  // FI1 (a revisão do Heitor, 2026-11-13): as abas Resumo · A receber · A
  // pagar · Movimentações (· Comissões, a página dela). Abre no Resumo.
  const pedida = abaDoFinanceiro(sp)
  const aba = pedida.aba
  /** A38 da 8ª / FI3: o A receber é todo o a receber em aberto, de qualquer vencimento. */
  // D13 da 9ª: ou só as VENCIDAS (o vencimento antes de hoje), de qualquer mês.
  const soAsVencidas = pedida.soAsVencidas
  // A43 da 12ª / FI4: o A pagar é todo o a pagar em aberto, de qualquer vencimento (a despesa).
  const soAPagar = aba === 'a-pagar'
  const soOEmAberto = aba === 'a-receber' || soAPagar
  // As Tags (CLAUDE.md §1): a lista só com os lançamentos das clientes com
  // TODAS as tags marcadas — na consulta (comAsTags); o Resumo não tem a lista.
  const tagsPedidas = aba === 'resumo' ? [] : tagsDaUrl(sp.tags)
  const period = sp.period ?? 'month'
  // Janela e comparação vêm da camada de métricas: no fuso do negócio e com o
  // período anterior de mesma duração. A resolução local antes montava "custom"
  // com o início em UTC e o fim no fuso do processo — duas convenções na mesma
  // função — e comparava o mês parcial com uma janela de tamanho diferente.
  const ctx = await portalDaRede()
  // Esta tela é do financeiro. `cashier` governa RECEBER — no atendimento e no
  // checkout do plano —, não ler o consolidado da rede. Quem ATENDE sem o
  // Financeiro tem a vista pessoal: o financeiro dela é "Minhas comissões" (A52).
  if (!can(ctx, 'financial', 'VIEW') && vistaPessoal(ctx, 'financial') && temRecurso(ctx, 'comissoes')) {
    redirect('/admin/financeiro/comissoes')
  }
  assertPermission(ctx, 'financial', 'VIEW')

  const admin = createAdminClient()

  // F72 (D1 da 14ª; H6, C45): as unidades de LEITURA — a desativada com o que
  // ficou (o a receber dela, a comissão, o estoque) ou com movimento no período
  // entra na lista, no filtro e no `?unidade=`, com o selo. O "Ver o a receber"
  // da janela de desativar chega aqui.
  // D2 da 59ª (FU-02, FN-15): o fuso de cada unidade vai ao "Novo lançamento" (o "hoje" da Data do pagamento).
  const fusosDasUnidadesDaRede = await fusosDasUnidades(ctx.tenantId)
  const branches = (await unidadesParaLer(ctx.tenantId!, {
    periodo: await periodoDaTela(ctx.tenantId!, period, sp.from, sp.to),
  })).map(b => ({ id: b.id, name: nomeNaTela(b), slug: b.slug, ativa: b.ativa, fuso: fusosDasUnidadesDaRede[b.id] ?? null }))
  const branchIds  = branches.map(b => b.id)
  // F62 e FU-03: no fuso do recorte, com o anterior de mesma duração (PI-01).
  const agora = new Date()
  const { unidadeDoRecorte, fuso, periodo } = await periodoDoFinanceiroDaRede({
    tenantId: ctx.tenantId!, unidades: branches, pedida: sp.unidade, period, from: sp.from, to: sp.to, agora,
  })
  const { from: start, to: end, fullTo: fimDoPeriodo, prevFrom: prevStart, prevTo: prevEnd, prevFullTo, label } = periodo

  if (branchIds.length === 0) {
    return (
      <div style={{ padding: 40, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
        Nenhuma unidade ativa cadastrada.
      </div>
    )
  }

  // Os links antigos (`?aberto=todos|vencidas|a-pagar`) levam à aba nova (FI1).
  if (pedida.destino) redirect(`/admin/financeiro${pedida.destino}`)
  // C45 (F68): os TOTAIS da rede contam todas as unidades — a desativada que
  // ainda tem movimento aparece no "Por unidade" (getByBranch), e o total não
  // fechava com a soma das linhas. A lista e o seletor seguem as ativas.
  const metricArgs = { tenantId: ctx.tenantId!, branchIds: null, from: start, to: end }

  const tagsDaRede = aba === 'resumo' ? [] : await comAsArquivadasEmUso(ctx.tenantId!, tagsAtivasDaRede(ctx.tenantId!))
  const tags = comONomeDoVocabulario(tagsPedidas, tagsDaRede)

  // A lista do período (ou de todo o em aberto, A38 da 8ª), lida em páginas.
  // As Tags: a cliente pelo embed INNER e o `cs` (todas) — lib/financeiro/filtro-de-tags.
  const daLista = (de: number, ate: number) => comAsTags(admin
      .from('financial_transactions')
      .select(selectComAsTags('id, type, category, description, amount, payment_method, cartao_vezes, cartao_bandeira, maquininha_id, is_paid, paid_at, due_date, created_at, branch_id, notes, estorno_motivo, product_sale_id, credito_vendido_id, sale_discount, desconto_motivo, client_package_id, procedure_sale_id, treatment_plan_id, appointment_id, data_de_referencia, parcela_numero, parcela_total, vencimentos_anteriores, loyalty_discount, fornecedor, nota_fiscal, valor_antes_do_estorno, cliente:clients!financial_transactions_client_id_fkey(name)', tags))
      .in('branch_id', branchIds), tags)
      // A38 da 8ª: "Ver e dar baixa" — todo o a receber em aberto, de qualquer
      // vencimento. Senão, o período é pela DATA DE REFERÊNCIA (2026-09-30): o
      // pago, no dia do pagamento; o em aberto, no vencimento. O saldo zerado
      // (substituído no check-in) é histórico: fica fora da lista.
      .or(soOEmAberto ? 'notes.is.null,notes.neq.Estornada' : 'is_paid.eq.true,amount.neq.0')
      .gte(soOEmAberto ? 'amount' : 'data_de_referencia', soOEmAberto ? 0.01 : start.toISOString())
      .in('type', soAPagar ? ['EXPENSE'] : soOEmAberto ? ['INCOME'] : ['INCOME', 'EXPENSE'])
      .in('is_paid', soOEmAberto ? [false] : [true, false])
    // Fim do PERÍODO, não "agora": o `to` do resolvePeriod é a janela
    // DECORRIDA, que existe para o delta comparar coisas de mesmo tamanho. Numa
    // LISTA ele vira um bug de corrida — o relógio do Postgres está à frente do
    // relógio do app (medi 0,2s), então um lançamento feito neste segundo nasce
    // com `created_at` no futuro e some da tela que acabou de criá-lo.
      .lte('data_de_referencia', soOEmAberto ? '9999-12-31' : fimDoPeriodo.toISOString())
      .order('data_de_referencia', { ascending: soOEmAberto }).order('id')
      .range(de, ate)

  const [core, prevCore, branchMetrics, prevBranchMetrics, txsRaw, movimentacoes, emAbertoPorUnidade, estoqueNoResultado, estoquePorUnidade, aReceberEmAberto, operadora, parcelasDaOperadora, concluidosSemPagamento, composicao] = await Promise.all([
    getCore(metricArgs),
    getCore({ ...metricArgs, from: prevStart, to: prevEnd }),
    getByBranch({ tenantId: ctx.tenantId!, from: start, to: end }),
    // PI-01: o anterior de cada unidade, para o cartão da unidade filtrada comparar.
    getByBranch({ tenantId: ctx.tenantId!, from: prevStart, to: prevEnd }),

    // A lista de lançamentos continua sendo lida direto — é extrato, não KPI.
    // Inteira, em páginas (2026-10-22): tinha teto de 500. Consulta que falha
    // PARA, em vez de virar um extrato vazio.
    // FI2: o Resumo não tem a lista — só as outras abas a leem.
    aba === 'resumo' ? Promise.resolve([]) : lerTodas((de, ate) => soAsVencidas
      ? daLista(de, ate).lt('due_date', startOfDayTZ(new Date(), fuso).toISOString())
      : daLista(de, ate), 'carregar os lançamentos da rede'),

    // As movimentações com a regra da LISTA (data de referência até o fim do
    // período): a coluna da unidade e o total contam o mesmo (D34).
    getMovimentacoes({ tenantId: ctx.tenantId!, branchIds, from: start, to: fimDoPeriodo }),

    // "A receber" e "A pagar" por unidade, pelo VENCIMENTO até o fim do
    // período, com o próximo vencimento (getEmAberto, A34 de 2026-10-27) — a
    // mesma conta do financeiro da unidade. Uma chamada por unidade, e a
    // clínica típica tem uma.
    Promise.all(branchIds.map(async id => [id, await getEmAberto({ tenantId: ctx.tenantId!, branchIds: [id], from: start, to: fimDoPeriodo })] as const)),
    // O resultado desconta o insumo consumido e deixa a compra de estoque no
    // caixa (2026-10-29): o total das ativas e cada unidade (as de getByBranch).
    getResultadoDoEstoque(metricArgs),
    getResultadoDoEstoque({ ...metricArgs, branchIds: null }),
    // D-14: todo o a receber em aberto, de qualquer vencimento — o total e
    // cada unidade, INCLUSIVE a desativada (ind-11, revisão de 2026-11-02: "a
    // unidade pode ter sido desativada comercialmente mas ainda tem contas a
    // receber"). Era só o das ativas, como o número do mês.
    getAReceberEmAberto({ tenantId: ctx.tenantId!, branchIds: null }),
    // F2c: o cartão em N vezes que a OPERADORA ainda deposita, mês a mês, pelo
    // vencimento até o fim do período — o total das ativas e cada unidade.
    getAReceberDaOperadora({ tenantId: ctx.tenantId!, branchIds: null, from: start, to: fimDoPeriodo }),
    getParcelasDaOperadora({ tenantId: ctx.tenantId!, branchIds: null, from: start, to: fimDoPeriodo })
      .then(ps => parcelasComOProcedimento(ctx.tenantId!, ps)),
    // "Reforça", item 4: os concluídos sem pagamento da rede inteira,
    // separados dos lançamentos (só apareciam no Fechamento).
    getTotalDosAtendimentosAReceber({ tenantId: ctx.tenantId! }),
    // A38 da 11ª: o débito do período, que conta como recebido no dia (a nota do "A receber da operadora").
    getComposicaoFinanceira(metricArgs),
  ])
  // E de cada unidade, para o recorte da tela (uma chamada por unidade, como o em aberto).
  const concluidosSemPagamentoDe = Object.fromEntries(await Promise.all(branchMetrics.map(async b =>
    [b.branchId, await getTotalDosAtendimentosAReceber({ tenantId: ctx.tenantId!, unidadeId: b.branchId })] as const)))
  const emAbertoDe = Object.fromEntries(emAbertoPorUnidade)
  // A composição do período de cada unidade, para o recorte: o débito da nota
  // (D8 da 13ª: dizia o da rede inteira com a unidade filtrada) e os cartões
  // de formas e categorias do Resumo (D11 da 39ª).
  const composicaoDe = Object.fromEntries(await Promise.all(branchMetrics.map(async b =>
    [b.branchId, await getComposicaoFinanceira({ ...metricArgs, branchIds: [b.branchId] })] as const)))
  const debitoDe = Object.fromEntries(Object.entries(composicaoDe).map(([id, c]) =>
    [id, c.formas.find(f => f.chave === 'DEBIT_CARD')?.valor ?? 0] as const))
  // D11 da 39ª (FN-02): a evolução do Resumo — a série da rede e a de cada
  // unidade (metrics_series, a mesma da unidade). Só o Resumo a mostra.
  const granularidade = granularidadeDoPeriodo(period)
  const [serieDaRede, seriesDasUnidades] = aba === 'resumo'
    ? await Promise.all([
        getSeries({ ...metricArgs, granularity: granularidade }),
        Promise.all(branchMetrics.map(async b =>
          [b.branchId, await getSeries({ ...metricArgs, branchIds: [b.branchId], granularity: granularidade })] as const)),
      ])
    : [[], []]
  // D13 da 9ª: o que já venceu (antes de hoje) — o total e cada unidade.
  const vencidas = await getAReceberVencido({ tenantId: ctx.tenantId!, branchIds: null })
  // A17 da 30ª: a parte do em aberto sem cliente (a sublocação), o total e cada unidade.
  const aReceberSemCliente = await getAReceberSemCliente({ tenantId: ctx.tenantId!, branchIds: null })
  const emAbertoDaRede = await getEmAberto({ tenantId: ctx.tenantId!, branchIds: null, from: start, to: fimDoPeriodo })
  // PI-05: o a pagar do período anterior INTEIRO, o da rede e o de cada unidade.
  const aPagarAnterior = (await getEmAberto({ tenantId: ctx.tenantId!, branchIds: null, from: prevStart, to: prevFullTo })).aPagar
  const aPagarAnteriorDe = Object.fromEntries(await Promise.all(branchIds.map(async id =>
    [id, (await getEmAberto({ tenantId: ctx.tenantId!, branchIds: [id], from: prevStart, to: prevFullTo })).aPagar] as const)))
  // A43 da 12ª: todo o a pagar em aberto, de qualquer vencimento — o total e cada unidade.
  const aPagarEmAberto = await getAPagarEmAberto({ tenantId: ctx.tenantId!, branchIds: null })
  // CX6 (2026-11-14): as taxas estimadas e a venda sem taxa do período, o total e cada unidade.
  const taxasDoPeriodo = await getTaxasDoPeriodo({ tenantId: ctx.tenantId!, branchIds, from: start, to: end })

  // A26 da 24ª: o lançamento do atendimento diz o procedimento ("Atendimento concluído" não dizia).
  const txs = (await comOProcedimento(ctx.tenantId!, (txsRaw ?? []) as unknown as LancamentoLido[]))
  // O resultado da rede e as parcelas dele (D8 da 8ª: a conta embaixo do cartão).
  const totalConta = resultadoDoPeriodo({ ...core, ...estoqueNoResultado.total })

  // KPIs consolidados
  const totalRevenue  = core.revenueCash
  const totalExpenses = core.expensesCash
  // Comissões geradas no período (abertas + pagas). Antes a query filtrava
  // `commissions.is_paid` e `commissions.created_at`, colunas que não existem:
  // o erro era descartado e o card mostrava R$ 0,00 permanentemente.
  const totalComm     = core.commissionsOpen + core.commissionsPaid

  const prevRevenue  = prevCore.revenueCash
  const prevExpenses = prevCore.expensesCash
  const anteriorDe = new Map(prevBranchMetrics.map(b => [b.branchId, b]))

  // KPIs por unidade
  const branchNameMap = Object.fromEntries(branches.map(b => [b.id, b.name]))
  const branchSlugMap = Object.fromEntries(branches.map(b => [b.id, b.slug]))

  // A desativada entra quando a tela a LÊ (UN-13, F72; as unidades de
  // `unidadesParaLer`: o que ficou — agenda futura, estoque, a receber,
  // comissão — ou movimento no período), como no dashboard; e, como antes,
  // quando teve dinheiro no período ou tem conta em aberto (ind-11). Na 33ª, a
  // Cachoeira com a agenda futura contava no dashboard e sumia daqui.
  const lidas = new Set(branchIds)
  const branchStats = branchMetrics.filter(b => b.isActive || lidas.has(b.branchId) || b.revenueCash || b.revenuePending || b.expensesCash || b.appointmentsTotal
    || (aReceberEmAberto.porUnidade[b.branchId] ?? 0) > 0).map(b => ({
    id:          b.branchId,
    name:        nomeNaTela({ name: b.branchName, ativa: b.isActive }),
    slug:        b.branchSlug,
    revenue:     b.revenueCash,
    expenses:    b.expensesCash,
    prevRevenue:  anteriorDe.get(b.branchId)?.revenueCash  ?? 0,
    prevExpenses: anteriorDe.get(b.branchId)?.expensesCash ?? 0,
    ...(conta => ({ result: conta.lucro, conta }))(resultadoDoPeriodo({ ...b, ...(estoquePorUnidade.porUnidade[b.branchId] ?? SEM_ESTOQUE_NO_RESULTADO) })),
    // A5 da 28ª: o que o caixa tem e o lucro não desconta de novo (a dica das Despesas pagas).
    foraDoLucro: foraDoLucro(estoquePorUnidade.porUnidade[b.branchId] ?? SEM_ESTOQUE_NO_RESULTADO),
    commissions: b.commissionsOpen + b.commissionsPaid,
    aReceber:    emAbertoDe[b.branchId]?.aReceber ?? 0,
    aReceberVence: emAbertoDe[b.branchId]?.aReceberVence ?? 0,
    aReceberSemVencimento: emAbertoDe[b.branchId]?.aReceberSemVencimento ?? 0,
    aReceberEmAberto: aReceberEmAberto.porUnidade[b.branchId] ?? 0,
    aReceberSemCliente: aReceberSemCliente.porUnidade[b.branchId] ?? 0,
    vencidas: vencidas.porUnidade[b.branchId],
    concluidosSemPagamento: concluidosSemPagamentoDe[b.branchId],
    aPagar:      emAbertoDe[b.branchId]?.aPagar ?? 0,
    prevAPagar:  aPagarAnteriorDe[b.branchId] ?? 0,
    aPagarEmAberto: aPagarEmAberto.porUnidade[b.branchId] ?? 0,
    proximoAReceber: emAbertoDe[b.branchId]?.proximoAReceber ?? null,
    proximoAPagar:   emAbertoDe[b.branchId]?.proximoAPagar ?? null,
    txCount:     movimentacoes.porUnidade[b.branchId] ?? 0,
  }))

  // Transações enriquecidas com nome da unidade — e o desconto embaixo do valor (fin-01).
  const descontos = await descontosDosLancamentos(txs)
  // A23 e A31 da 10ª: o pago com voucher/pontos e a taxa e o líquido de cada receita (do banco).
  // A44 da 12ª: o desconto em reais e a profissional de cada lançamento, para o CSV.
  const [semDinheiro, taxas, extras, maquininhas, maquininhaDoEstorno, emCredito, dasComissoes, estornos] = await Promise.all([
    pagosSemDinheiro(txs as unknown as LancamentoSemDinheiro[]),
    getTaxaDosLancamentos(ctx.tenantId!, txs.map(t => t.id)),
    extrasDoCsv(ctx.tenantId!, txs as unknown as LancamentoParaOCsv[]),
    // A18 da 14ª: com mais de uma maquininha, a lista e o CSV dizem qual.
    nomesDasMaquininhas(ctx.tenantId!),
    // A24 da 32ª: o estorno (uma saída, sem maquininha) diz a do pagamento estornado.
    maquininhaDosEstornos(ctx.tenantId!, txs.filter(t => t.category === 'Estorno' && !t.maquininha_id).map(t => t.id)),
    // D6 da 41ª (EX-11): a parte do pagamento que virou crédito interno na devolução de parte da venda.
    creditoDasDevolucoesDosLancamentos(ctx.tenantId!, txs as unknown as { product_sale_id?: string | null }[]),
    // A3 da 43ª (CF-17): a despesa paga de um fechamento de comissões só se estorna pelo fechamento.
    despesasDasComissoes(ctx.tenantId!, txs.filter(t => t.type === 'EXPENSE' && t.is_paid).map(t => t.id)),
    // R69 (o Heitor, 30/11): o dia de cada estorno ligado ao pagamento estornado em parte.
    estornosDosLancamentos(ctx.tenantId!, txs, fuso),
  ])
  // R49 (o Heitor, 28/11): o recebimento no cartão em que a bandeira ainda se informa (o Financeiro em Gerenciar).
  const bandeirasQueMudam = ctx.permissions.financial === 'MANAGE'
    ? await bandeirasQueAindaMudam(ctx.tenantId!, txs as unknown as Parameters<typeof bandeirasQueAindaMudam>[1])
    : new Set<string>()
  // PD-03: o pago com pontos ou voucher embaixo da forma também com dinheiro junto (como na ficha, D10 da 42ª);
  // o R$ 0 segue no `pagosSemDinheiro`, que decide o "Desfazer o pagamento". Desligado, nada (fidelidade.md).
  const fidelidadeLigada = (await configDaRede(ctx.tenantId!, admin)).enabled
  const comFidelidade: Record<string, string> = fidelidadeLigada
    ? await pagosComFidelidade(txs as unknown as LancamentoSemDinheiro[]) : {}
  // As opções do filtro de Tags: o vocabulário da rede, lido aqui (quem só tem
  // o Financeiro também as vê); o Resumo não tem o filtro.
  const transactions = txs.map(({ maquininha_id, ...t }) => {
    // R69 (o Heitor, 30/11: "O valor de antes, com o estorno ligado (a proposta)"): a venda estornada em
    // parte mostra o valor de antes e "R$ 30,00 estornados em DD/MM"; a linha do estorno é a que tira.
    const linha = linhaDaMovimentacao(t as unknown as LancamentoParaNota, emCredito[t.id] ?? 0, estornos[t.id] ?? [])
    return {
    ...t,
    maquininha_nome: maquininhaDoRotulo(maquininhas, maquininha_id ?? maquininhaDoEstorno[t.id]),
    desconto_texto: descontos[t.id] ?? null,
    pago_sem_dinheiro: semDinheiro[t.id] ?? null,
    do_fechamento_das_comissoes: dasComissoes.has(t.id),
    bandeira_editavel: bandeirasQueMudam.has(t.id),
    pago_com_fidelidade: comFidelidade[t.id] ?? null,
    // A36 e A37 da 11ª: o pago e o estornado em parte; o uso do crédito não é receita.
    // D6 da 41ª: e a parte que virou crédito interno na devolução de parte da venda.
    estorno_parcial_texto: linha.nota,
    valor_na_lista: linha.valor,
    uso_de_credito_texto: notaDoUsoDeCredito(t as unknown as LancamentoParaNota),
    taxa: taxas[t.id]?.taxa ?? null,
    liquido: taxas[t.id]?.liquido ?? null,
    // D9 e A45 da 12ª: o que ele conta no caixa (do banco; nulo = não conta).
    no_caixa: taxas[t.id]?.noCaixa ?? null,
    desconto_valor: extras[t.id]?.desconto ?? null,
    profissional_nome: extras[t.id]?.profissional ?? null,
    vendedor_nome: extras[t.id]?.vendedor ?? null,
    // D13 da 9ª: a vencida decidida aqui (o dia de Brasília), não no navegador.
    vencida: !t.is_paid && situacaoDoVencimento(t.due_date, new Date(), fuso) === 'VENCIDA',
    branchName: branchNameMap[t.branch_id] ?? '—',
    clienteNome: t.cliente?.name ?? null,
    amount:     Number(t.amount),
  }
  })

  return (
    <>
      <RealtimeRefresher tables={['financeiro_sinais', 'comissoes_sinais']} />
      <AdminFinancialView
        period={period}
        periodLabel={label}
        // A7 da 54ª: o rótulo do período com que os cartões comparam.
        comparadoCom={rotuloDoAnterior(periodo, fuso, agora)}
        comparadoComInteiro={rotuloDoAnteriorInteiro(periodo, fuso, agora)}
        fusoDoRecorte={fuso}
        customFrom={sp.from}
        customTo={sp.to}
        totalRevenue={totalRevenue}
        totalExpenses={totalExpenses}
        totalResult={totalConta.lucro}
        totalConta={totalConta}
        totalForaDoLucro={foraDoLucro(estoqueNoResultado.total)}
        totalCommissions={totalComm}
        totalAReceber={emAbertoDaRede.aReceber}
        totalAReceberVence={emAbertoDaRede.aReceberVence}
        totalAReceberSemVencimento={emAbertoDaRede.aReceberSemVencimento}
        totalAReceberEmAberto={aReceberEmAberto.total}
        totalAReceberSemCliente={aReceberSemCliente.total}
        totalVencidas={vencidas.total}
        totalConcluidosSemPagamento={concluidosSemPagamento}
        // A10 da 45ª: o "Concluídos sem pagamento" leva à comanda, a quem recebe.
        pdvDosConcluidos={podeReceber(ctx) ? '/admin/pdv' : null}
        totalAPagar={emAbertoDaRede.aPagar}
        prevAPagar={aPagarAnterior}
        totalAPagarEmAberto={aPagarEmAberto.total}
        aReceberDaOperadora={operadora}
        debitoNoPeriodo={composicao.formas.find(f => f.chave === 'DEBIT_CARD')?.valor ?? 0}
        debitoPorUnidade={debitoDe}
        periodStart={start.toISOString()}
        detalhesDoPeriodo={{
          total: { serie: serieDaRede, composicao },
          porUnidade: Object.fromEntries(Object.entries(composicaoDe).map(([id, c]) =>
            [id, { serie: Object.fromEntries(seriesDasUnidades)[id] ?? [], composicao: c }])),
        }}
        taxasDoPeriodo={taxasDoPeriodo}
        // D6 da 34ª (MQ-10): a quem não cadastra a taxa, o aviso diz quem cadastra.
        quemCadastraATaxa={taxasDoPeriodo.total.vendasSemTaxa.length ? await quemCadastraATaxa(ctx) : null}
        parcelasDaOperadora={parcelasDaOperadora}
        fluxoDeCaixa={await getFluxoDeCaixa({ tenantId: ctx.tenantId!, branchIds, porUnidade: true, meses: 12 })}
        totalProximoAReceber={emAbertoDaRede.proximoAReceber}
        totalProximoAPagar={emAbertoDaRede.proximoAPagar}
        totalMovimentacoes={movimentacoes.total}
        prevRevenue={prevRevenue}
        prevExpenses={prevExpenses}
        branchStats={branchStats}
        // D-19 nos NÚMEROS (F72): a desativada com dado aqui faz a tela falar de rede.
        umaUnidade={umaUnidadeSo(branches.length)}
        transactions={transactions}
        soAsVencidas={soAsVencidas}
        fidelidadeLigada={fidelidadeLigada}
        nomeDoCsv={soOEmAberto ? nomeDoCsvDosLancamentos(null, null) : nomeDoCsvDosLancamentos(dayKeyTZ(start, fuso), dayKeyTZ(fimDoPeriodo, fuso))}
        branchSlugMap={branchSlugMap}
        branches={branches}
        unidadeInicial={unidadeDoRecorte ?? ""}
        canWrite={ctx.permissions.financial === 'MANAGE'}
        // CX2 (o Heitor, 13/11): a baixa no Financeiro é do PDV ou do Financeiro
        // em Gerenciar de todos — a mesma régua da action (`markTransactionPaid`).
        canPay={podeDarBaixa(ctx)}
        canReverse={ctx.permissions.financial === 'MANAGE'}
        aba={aba}
        tagsDaRede={tagsDaRede}
        tags={tags}
        comComissoes={temRecurso(ctx, 'comissoes')}
      />
    </>
  )
}

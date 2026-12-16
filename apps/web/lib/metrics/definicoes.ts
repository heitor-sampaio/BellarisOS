/**
 * O que cada número da tela conta, escrito UMA vez (J-55/J-56, 2026-10-30) —
 * as dicas (`<Dica>`) ao lado dos números no dashboard e nos Relatórios. O
 * texto segue `docs/regras/indicadores.md`: mudou a conta, muda aqui junto.
 */
export interface DefinicaoDoNumero { rotulo: string; texto: string }

export const DEFINICOES = {
  /** A ocupação da agenda (A53 da 9ª): a conta de `ocupacaoEmPct`. */
  ocupacao: {
    rotulo: 'Como a ocupação é contada',
    texto: 'Os minutos agendados (os concluídos contam; cancelados e faltas não) ÷ os minutos abertos: o horário de '
      + 'cada profissional que atende nesta unidade, dentro do horário da unidade, menos o tempo bloqueado e o que ela '
      + 'tem agendado em outra unidade.',
  },
  /** Dashboard da rede: o aproveitamento de cada unidade (getByBranch, até agora). */
  aproveitamento: {
    rotulo: 'O que é a taxa de aproveitamento',
    texto: 'Atendimentos concluídos ÷ agendamentos marcados no período até agora (cancelados e faltas entram no total). '
      + 'O que está marcado para mais tarde ainda não entra. Por isso difere da Taxa de Conclusão dos Relatórios, '
      + 'que conta o período inteiro, até o fim dele.',
  },
  /** Relatórios → Agenda: a taxa de conclusão (o núcleo até o fim do período). */
  conclusao: {
    rotulo: 'O que é a taxa de conclusão',
    texto: 'Atendimentos concluídos ÷ todos os agendamentos do período, até o fim do período — inclusive os que '
      + 'ainda vão acontecer e os cancelados. No meio do mês ela fica abaixo da taxa de aproveitamento do '
      + 'dashboard, que conta só até agora.',
  },
  /** A receita paga: o dia é o do PAGAMENTO, no fuso da unidade (F62); o estorno, no dia dele (F59). */
  receita: {
    rotulo: 'Qual data a receita usa',
    texto: 'O que entrou no caixa, pelo dia do PAGAMENTO (no fuso da unidade). O estorno sai no dia em que foi '
      + 'feito: o de um pagamento de outro período desconta deste. O atendimento concluído ontem e pago hoje entra hoje.',
  },
  /** A despesa paga: também pelo pagamento. */
  despesa: {
    rotulo: 'Qual data a despesa usa',
    texto: 'O que saiu do caixa, pelo dia do PAGAMENTO (no fuso da unidade).',
  },
  /** Os atendimentos: o dia é o da hora MARCADA. */
  atendimentos: {
    rotulo: 'Qual data os atendimentos usam',
    texto: 'Atendimentos concluídos, pelo dia da hora MARCADA (no fuso da unidade) — ou da conclusão, quando ela '
      + 'veio antes. O atendimento das 23:30 concluído à meia-noite e pouco conta no dia em que foi marcado.',
  },
  /**
   * Relatórios → Clientes (D11 da 47ª, DI-03): os números da aba. As clientes
   * ativas: `metrics_relatorio` ('total_ativos', as fichas não arquivadas da rede).
   */
  clientesAtivas: {
    rotulo: 'O que o Total ativos conta',
    texto: 'As clientes da rede que não estão arquivadas, hoje (não depende do período).',
  },
  /**
   * Os novos clientes (`metrics_core`, `metrics_new_clients_series`): o dia mais
   * antigo entre o "Cliente desde" (ou o cadastro) e a última visita de antes do
   * sistema — a régua do selo "Novo" da lista (indicadores.md, IM-20, IM-21).
   */
  novosClientes: {
    rotulo: 'O que os novos clientes contam',
    texto: 'As clientes que passaram a ser clientes da rede no período: pelo "Cliente desde" da ficha (sem ele, o dia do '
      + 'cadastro) ou pela última visita de antes do sistema, o que for mais antigo. A arquivada continua contando.',
  },
  /** Os atendidos (`metrics_retention`, clients_served): cada cliente uma vez. */
  atendidosNoPeriodo: {
    rotulo: 'O que os atendidos contam',
    texto: 'As clientes com ao menos um atendimento concluído no período (cada uma conta uma vez), pelo dia da hora '
      + 'MARCADA — ou da conclusão, quando ela veio antes.',
  },
  /** A "Primeira vez" (`metrics_retention`, first_time_clients; CC-09). */
  primeiraVez: {
    rotulo: 'O que a primeira vez conta',
    texto: 'As clientes atendidas pela primeira vez na rede no período: nenhum atendimento antes dele, em qualquer unidade. '
      + 'Vale o atendimento concluído no sistema: a última visita e o "Cliente desde" da importação não contam.',
  },
  /** A retenção (`taxaDeRetencao` sobre `metrics_retention`; CC-09). */
  retencao: {
    rotulo: 'Como a retenção é contada',
    texto: 'As clientes atendidas no período que já tinham sido atendidas antes dele (por qualquer pessoa, em qualquer '
      + 'unidade da rede) ÷ as clientes atendidas no período.',
  },
  /** O ticket médio: o pago pelas clientes ÷ as clientes que pagaram. */
  ticket: {
    rotulo: 'Como o ticket médio é contado',
    texto: 'O que as clientes pagaram no período ÷ quantas clientes pagaram, pelo dia do PAGAMENTO (no fuso da unidade).',
  },
  /**
   * A receita por procedimento e por profissional — a da EXECUÇÃO (D3 da 5ª,
   * 2026-11-02; r2-ind-01, 2026-11-03: a sessão de pacote pelo rateio).
   */
  /**
   * "Meu faturamento" (a vista pessoal do Financeiro): a VENDA dela, pelo pagamento (A41).
   * A sessão de pacote ou de plano que ela atende é dita uma vez, em
   * `foraDoMeuFaturamento` — a dica mostra as duas juntas (A18 da 26ª).
   */
  meuFaturamento: {
    rotulo: 'O que o "Meu faturamento" conta',
    texto: 'O que entrou no caixa pelas SUAS vendas e pelos SEUS atendimentos, no dia do PAGAMENTO (no fuso da unidade): '
      + 'o atendimento avulso que você fez e foi pago, e o pacote, o pré-pago e o produto que você vendeu (inteiros; no '
      + 'crediário, cada parcela quando entra). Os Relatórios contam outra coisa — a receita dos atendimentos que você FEZ, no dia em que fez —, '
      + 'e as comissões são a sua parte, em "Minhas comissões".',
  },
  /**
   * A33 da 10ª simulação (2026-11-10): na dica do "Meu faturamento" (era embaixo
   * do número; a explicação mora na dica — o Heitor, 16/11, docs/regras/design.md)
   * — a Daniela via a comissão da sessão do plano e não a sessão no faturamento.
   */
  foraDoMeuFaturamento: {
    rotulo: 'O que fica fora do "Meu faturamento"',
    texto: 'A sessão de pacote, de plano ou pré-paga que você atende não entra aqui: o dinheiro é de quem vendeu. '
      + 'Ela aparece nas suas comissões e na receita dos atendimentos dos Relatórios.',
  },
  /**
   * A13 da 38ª (princípio 7, "intuitivo não é explicativo", o Heitor, 26/11): era um
   * parágrafo que explicava a tela. Fica a conta; a A36 da 22ª (o líquido do
   * voucher e dos pontos, que no Total vendido contam) continua.
   */
  receitaDosAtendimentos: {
    rotulo: 'O que a receita dos atendimentos conta',
    texto: 'O que as clientes pagaram pelos atendimentos feitos, para quem atendeu, no dia do atendimento (no fuso da unidade): '
      + 'o avulso, líquido do voucher e dos pontos (no Total vendido eles contam), e o valor de cada sessão de pacote, de pré-pago ou de plano.',
  },
  // A3 da 80ª (DI-03, princípio 7): "…de plano no vendido." parecia cortada; é o valor de cada sessão.
  /** D2 da 76ª (PG-02): a mesma conta, sem voucher e pontos, para a rede com a fidelidade desligada. */
  receitaDosAtendimentosSemFidelidade: {
    rotulo: 'O que a receita dos atendimentos conta',
    texto: 'O que as clientes pagaram pelos atendimentos feitos, para quem atendeu, no dia do atendimento (no fuso da unidade): '
      + 'o avulso e o valor de cada sessão de pacote, de pré-pago ou de plano.',
  },
  /**
   * A30 da 24ª (princípio 3): a base de cada aba dos Relatórios. O voucher de
   * R$ 40 "sumia" das Vendas (lá ele PAGA parte da venda) e a margem dos
   * Procedimentos era do preço cheio, sem a tela dizer.
   */
  baseDasVendas: {
    rotulo: 'Qual valor esta aba usa',
    texto: 'O valor da venda, no dia do primeiro pagamento dela (o que não foi pago não entra): o voucher e os pontos da fidelidade contam como pagamento (estão dentro do valor); '
      + 'o desconto fica fora. Por isso a venda com voucher aparece aqui pelo valor inteiro, e na aba Procedimentos pelo que a cliente pagou.',
  },
  baseDosProcedimentos: {
    rotulo: 'Qual valor esta aba usa',
    texto: 'A receita dos atendimentos é o que a cliente pagou, no dia do atendimento: líquida do voucher e dos pontos. '
      + 'A margem por faixa de idade é outra conta: o preço do agendamento (antes do voucher e dos pontos) menos o custo do catálogo.',
  },
  /** D4 da 75ª (PG-02): as duas de cima, para a rede com a fidelidade desligada (sem voucher nem pontos). */
  baseDasVendasSemFidelidade: {
    rotulo: 'Qual valor esta aba usa',
    texto: 'O valor da venda, no dia do primeiro pagamento dela (o que não foi pago não entra); o desconto fica fora.',
  },
  baseDosProcedimentosSemFidelidade: {
    rotulo: 'Qual valor esta aba usa',
    texto: 'A receita dos atendimentos é o que a cliente pagou, no dia do atendimento. '
      + 'A margem por faixa de idade é outra conta: o preço do agendamento menos o custo do catálogo.',
  },
  /** A ficha da cliente (A56): o valor médio dos atendimentos, ao lado do pago no sistema (os nomes: o Heitor, 28/11). */
  valorMedioDoAtendimento: {
    rotulo: 'O que o valor médio do atendimento conta',
    texto: 'O preço dos atendimentos concluídos e cobrados dela ÷ quantos foram (o preço do atendimento, antes do '
      + 'desconto). O "Pago no sistema" é outra conta: tudo o que ela PAGOU — atendimentos, pacotes, planos e produtos.',
  },
  /** Relatórios → Visão geral: o status dos agendamentos do período inteiro (J-57). */
  statusDoPeriodo: {
    rotulo: 'O que o gráfico de status conta',
    texto: 'Todos os agendamentos do período, até o fim dele, pela hora marcada (no fuso da unidade). "Em aberto" '
      + 'são os agendados, confirmados ou em atendimento — inclusive os que ainda vão acontecer. Os cartões de '
      + 'cima contam só até agora.',
  },
  /**
   * A linha "Custo do lucro" do gráfico de evolução (A39 da 11ª simulação):
   * a legenda dizia o nome sem dizer o que soma — a parcela de `pontosDaEvolucao`.
   */
  custoDoLucro: {
    rotulo: 'O que o Custo do lucro soma',
    texto: 'Custo do lucro = despesas operacionais + insumos e produtos vendidos + taxas da maquininha + comissões lançadas. '
      + 'As despesas operacionais são as pagas no período, sem a compra de estoque e sem o pagamento das comissões '
      + '(essas ficam no caixa). Faturamento − Custo do lucro = Lucro. '
      + 'A perda e o ajuste de estoque são métrica (aparecem em Relatórios → Estoque) e não entram no lucro.',
  },
  /**
   * O Lucro e a Margem dos Relatórios (a DI-03, vizinho do D11 da 47ª): a conta de
   * `resultadoDoPeriodo` (lib/metrics/resultado.ts).
   */
  lucro: {
    rotulo: 'Como o lucro é contado',
    texto: 'A receita paga no período − as despesas operacionais pagas (sem a compra de estoque e sem o pagamento das '
      + 'comissões) − os insumos e produtos vendidos − as taxas da maquininha − as comissões lançadas. '
      + 'A perda e o ajuste de estoque são métrica (aparecem em Relatórios → Estoque) e não entram no lucro.',
  },
  margem: {
    rotulo: 'Como a margem é contada',
    texto: 'O lucro do período ÷ a receita paga no período. A variação é em pontos percentuais (p.p.).',
  },
  /** Relatórios → Financeiro e o DRE: o estoque que saiu para gerar a receita (A50 da 7ª simulação). */
  insumosEProdutos: {
    rotulo: 'O que entra em Insumos e produtos vendidos',
    texto: 'O insumo usado nos atendimentos do período (ao custo de consumo: o preço da embalagem ÷ o que ela rende) '
      + 'mais o custo dos produtos vendidos (o dos lotes que saíram), no dia da venda, mesmo a receber. Desconta do lucro. A perda e o ajuste de '
      + 'estoque ficam fora: são métrica, não entram no lucro nem quando a compra é paga — eles aparecem em Relatórios → Estoque.',
  },
  /**
   * A perda e o ajuste (DI-04): o que fica fora do lucro, dito em todo cartão do
   * faturamento, do lucro e do custo dele.
   */
  perdaForaDoLucro: {
    rotulo: 'Por que a perda fica fora do lucro',
    texto: 'A perda e o ajuste de estoque são métrica (aparecem em Relatórios → Estoque) e não entram no lucro.',
  },
  // -- Conferência 2 (DI-03): os quadros e cartões que não tinham o "i". ------
  evolucao: {
    rotulo: 'O que o gráfico de evolução conta',
    texto: 'A receita paga, pelo dia do PAGAMENTO, o custo do lucro e o lucro de cada dia do período (no fuso da unidade).',
  },
  receitaPorUnidade: {
    rotulo: 'O que o faturamento por unidade conta',
    texto: 'A receita paga de cada unidade, pelo dia do PAGAMENTO (no fuso da unidade).',
  },
  receitaPorUnidadeAnterior: {
    rotulo: 'O que o período anterior conta',
    texto: 'A mesma conta do período atual, no período de antes: a receita paga de cada unidade, pelo dia do PAGAMENTO.',
  },
  receitaPorForma: {
    rotulo: 'O que a forma de pagamento conta',
    texto: 'A receita paga no período, pelo dia do PAGAMENTO, separada pela forma em que a cliente pagou.',
  },
  receitaPorCategoria: {
    rotulo: 'O que a receita por categoria conta',
    texto: 'A receita paga no período, pelo dia do PAGAMENTO, separada pela categoria do lançamento.',
  },
  aReceberEmAberto: {
    rotulo: 'O que o A receber em aberto conta',
    texto: 'O que as clientes ainda devem hoje, de qualquer vencimento (não depende do período): as 50 cobranças de vencimento mais antigo.',
  },
  vendasDoTipo: {
    rotulo: 'O que as vendas de cada tipo contam',
    texto: 'O valor das vendas deste tipo no período, no dia do primeiro pagamento, e quantas foram. É uma parte do Total vendido.',
  },
  realizadosNaAgenda: {
    rotulo: 'O que os realizados contam',
    texto: 'Os agendamentos do período concluídos, pelo dia da hora MARCADA (no fuso da unidade), ou da conclusão, quando ela veio antes.',
  },
  canceladosNaAgenda: {
    rotulo: 'O que os cancelados contam',
    texto: 'Os agendamentos marcados para o período inteiro, até o fim dele, que foram cancelados.',
  },
  faltasNaAgenda: {
    rotulo: 'O que as faltas contam',
    texto: 'Os agendamentos do período em que a cliente não veio, pelo dia da hora marcada.',
  },
  volumeNaSemana: {
    rotulo: 'O que o volume por dia conta',
    texto: 'Todos os agendamentos do período, até o fim dele, pelo dia da semana: os que ainda vão acontecer, os cancelados e as faltas também.',
  },
  origemDosAgendamentos: {
    rotulo: 'O que a origem conta',
    texto: 'Todos os agendamentos do período, até o fim dele, por onde foram marcados. Os cancelados e as faltas também contam.',
  },
  agendaPorUnidade: {
    rotulo: 'O que a comparação das unidades conta',
    texto: 'Os agendamentos do período inteiro de cada unidade. A conclusão são os realizados ÷ todos os agendamentos da unidade.',
  },
  faixaEtaria: {
    rotulo: 'O que a faixa etária conta',
    texto: 'As clientes ativas da rede hoje, com a data de nascimento na ficha (não depende do período).',
  },
  generoDasClientes: {
    rotulo: 'O que o gênero conta',
    texto: 'As clientes ativas da rede hoje, com o gênero na ficha (não depende do período).',
  },
  cidadesDasClientes: {
    rotulo: 'O que as cidades contam',
    texto: 'As clientes ativas da rede hoje, com a cidade na ficha (não depende do período).',
  },
  gastoPorCliente: {
    rotulo: 'O que o gasto da cliente conta',
    texto: 'O que cada cliente pagou no período, pelo dia do PAGAMENTO, e quantos atendimentos concluiu nele. A média é o pago ÷ esses atendimentos.',
  },
  execucoes: {
    rotulo: 'O que as execuções contam',
    texto: 'Cada procedimento feito nos atendimentos concluídos do período. A sessão de plano com dois procedimentos conta duas.',
  },
  mediaPorExecucao: {
    rotulo: 'Como a média por execução é contada',
    texto: 'A receita dos atendimentos do período ÷ as execuções do período.',
  },
  receitaPorCategoriaDeProcedimento: {
    rotulo: 'O que a distribuição por categoria conta',
    texto: 'A receita dos atendimentos feitos no período, separada pela categoria do procedimento.',
  },
  volumePorFaixa: {
    rotulo: 'O que o volume por faixa conta',
    texto: 'Os três procedimentos mais executados no período em cada faixa de idade das clientes.',
  },
  detalhamentoDosProcedimentos: {
    rotulo: 'O que cada linha conta',
    texto: 'As execuções de cada procedimento no período e a receita dos atendimentos dele, no dia em que foram feitos.',
  },
  quemAtende: {
    rotulo: 'Quem conta como profissional ativo',
    texto: 'Quem tem o acesso ativo e atende em alguma das unidades mostradas, hoje, com ou sem atendimento no período.',
  },
  atendimentosPorProfissional: {
    rotulo: 'O que os atendimentos por profissional contam',
    texto: 'Os atendimentos concluídos no período por cada profissional, pelo dia da hora MARCADA, ou da conclusão, quando ela veio antes.',
  },
  comissoesEmAberto: {
    rotulo: 'O que as comissões em aberto contam',
    texto: 'As comissões lançadas no período que ainda não foram pagas.',
  },
  comissoesPagas: {
    rotulo: 'O que as comissões pagas contam',
    texto: 'As comissões lançadas no período que já foram pagas, em qualquer dia.',
  },
  comissoesPorProfissional: {
    rotulo: 'O que as comissões contam',
    texto: 'As comissões lançadas no período, de cada profissional: as em aberto e as já pagas.',
  },
  maisConsumidos: {
    rotulo: 'O que os mais consumidos contam',
    texto: 'O custo dos insumos usados nos atendimentos do período, por produto. A venda de produto, a perda e o ajuste ficam fora.',
  },
  valorPorCategoria: {
    rotulo: 'O que o valor por categoria conta',
    texto: 'O valor do que está em estoque hoje, ao custo do lote, separado pela categoria do produto.',
  },
  validadesProximas: {
    rotulo: 'O que as validades contam',
    texto: 'Os lotes com saldo que já venceram ou vencem em até 30 dias, contados de hoje (não depende do período).',
  },
  perdasDoPeriodo: {
    rotulo: 'O que as perdas contam',
    texto: 'O que saiu do estoque por perda no período, por motivo e produto, ao custo do lote: a falta no inventário, o brinde entregue e o produto da venda estornada que não voltou também.',
  },
  consumoNosAtendimentos: {
    rotulo: 'O que o giro conta',
    texto: 'O custo dos insumos usados nos atendimentos do período. Não entram a venda de produto, a perda, o ajuste nem a transferência entre unidades.',
  },
  produtosZerados: {
    rotulo: 'O que conta como produto zerado',
    texto: 'Os produtos sem saldo em nenhuma das unidades mostradas, hoje.',
  },
  estoqueBaixo: {
    rotulo: 'O que conta como estoque baixo',
    texto: 'Os produtos com saldo no mínimo ou abaixo dele em alguma das unidades mostradas, hoje. Cada produto conta uma vez.',
  },
  conversao: {
    rotulo: 'Como a conversão é contada',
    texto: 'As oportunidades criadas no período que estão numa etapa de ganho ÷ todas as criadas no período, somando os funis ativos.',
  },
  conversaoDoFunil: {
    rotulo: 'Como a taxa de conversão é contada',
    texto: 'As oportunidades criadas no período que estão na etapa de ganho deste funil ÷ todas as do funil criadas no período. A dos Relatórios soma os funis ativos.',
  },
  oportunidadesRecebidas: {
    rotulo: 'O que as oportunidades recebidas contam',
    texto: 'As oportunidades criadas no período, nos funis ativos da rede.',
  },
  agendadosPeloComercial: {
    rotulo: 'O que os agendados pelo comercial contam',
    texto: 'Os agendamentos que o comercial marcou, pelo dia do atendimento, e não pelo dia em que foram marcados. Os cancelados também contam.',
  },
  comparecimento: {
    rotulo: 'Como o comparecimento é contado',
    texto: 'Dos agendamentos do comercial que já deviam ter acontecido, sem os cancelados, quantos foram concluídos.',
  },
  funilDeOportunidades: {
    rotulo: 'O que o funil conta',
    texto: 'As oportunidades criadas no período, na etapa em que estão hoje, no funil escolhido.',
  },
  rankingDoComercial: {
    rotulo: 'O que cada coluna conta',
    texto: 'De cada responsável: as oportunidades criadas no período, as que estão em etapa de ganho, a conversão (ganhas ÷ oportunidades) e os agendamentos do comercial que a pessoa marcou.',
  },
  conversaoPorOrigem: {
    rotulo: 'O que a conversão por origem conta',
    texto: 'As oportunidades criadas no período, por origem, e quantas delas estão em etapa de ganho.',
  },
  motivosDePerda: {
    rotulo: 'O que os motivos de perda contam',
    texto: 'As oportunidades perdidas no período, pelo dia em que foram perdidas.',
  },
  rankingDeUnidades: {
    rotulo: 'O que o ranking de unidades conta',
    texto: 'De cada unidade, no período: o dinheiro pelo dia do PAGAMENTO e os atendimentos pelo dia da hora MARCADA (no fuso da unidade).',
  },
  hojeNaAgenda: {
    rotulo: 'O que a agenda de hoje conta',
    texto: 'Os agendamentos de hoje, pela situação de cada um, no dia de cada unidade. Os cancelados e as faltas ficam fora.',
  },
  recorrenciaDoProcedimento: {
    rotulo: 'O que a recorrência do procedimento conta',
    texto: 'Os retornos: quantas vezes a mesma cliente repetiu o procedimento no período. A primeira vez no período não conta.',
  },
  recorrenciaDaCliente: {
    rotulo: 'O que a recorrência da cliente conta',
    texto: 'Quantos atendimentos cada cliente concluiu no período.',
  },
  margemDoProcedimento: {
    rotulo: 'Como a margem do procedimento é contada',
    texto: '(Preço − custo) ÷ preço, pelo cadastro de hoje: os insumos, a mão de obra e os outros custos. Só entram os procedimentos com custo cadastrado.',
  },
  comissaoNoPeriodo: {
    rotulo: 'O que o ranking de comissão conta',
    texto: 'As comissões lançadas no período, em aberto e pagas, de cada profissional.',
  },
  notaDoProfissional: {
    rotulo: 'O que a nota do profissional conta',
    texto: 'A média das notas que as clientes deram aos atendimentos do período. Entra quem tem ao menos uma nota.',
  },
} satisfies Record<string, DefinicaoDoNumero>

/**
 * D4 da 75ª (fidelidade:PG-02 vence o texto de indicadores:DI-07, como na A6 da 73ª e na D4 da 74ª;
 * decisão do Claude): a base das abas Vendas e Procedimentos e a margem por faixa de idade. Com a
 * fidelidade desligada, nada de voucher nem de pontos; ligada, os textos de sempre.
 */
export function textosDaBaseDosRelatorios(fidelidadeLigada: boolean): {
  vendas:        { texto: string; dica: DefinicaoDoNumero }
  procedimentos: { texto: string; dica: DefinicaoDoNumero }
  margem:        string
  /** A frase do voucher e dos pontos na dica do Total vendido; nula sem a fidelidade. */
  voucherNoTotalVendido: string | null
} {
  if (fidelidadeLigada) {
    return {
      vendas:        { texto: 'Valores da venda, com o voucher e os pontos', dica: DEFINICOES.baseDasVendas },
      procedimentos: { texto: 'Receita líquida do voucher e dos pontos', dica: DEFINICOES.baseDosProcedimentos },
      margem:        'Pelo preço do agendamento (antes do voucher e dos pontos) menos o custo do catálogo.',
      voucherNoTotalVendido: 'o voucher e os pontos da fidelidade pagam parte da venda (contam aqui) e não entram no caixa; ',
    }
  }
  return {
    vendas:        { texto: 'Valores da venda', dica: DEFINICOES.baseDasVendasSemFidelidade },
    procedimentos: { texto: 'Receita: o que a cliente pagou', dica: DEFINICOES.baseDosProcedimentosSemFidelidade },
    margem: 'Pelo preço do agendamento menos o custo do catálogo.',
    voucherNoTotalVendido: null,
  }
}

/** D2 da 76ª (fidelidade:PG-02): a dica da receita dos atendimentos só fala de voucher e pontos com a fidelidade ligada. */
export function dicaDaReceitaDosAtendimentos(fidelidadeLigada: boolean) {
  return fidelidadeLigada ? DEFINICOES.receitaDosAtendimentos : DEFINICOES.receitaDosAtendimentosSemFidelidade
}

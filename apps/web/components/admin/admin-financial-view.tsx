'use client'

import { NOMES_DO_RESUMO } from '@/lib/financeiro/nomes-do-resumo'
import { emAbertoSemVencimento, SEM_VENCIMENTO } from '@/lib/financeiro/vencimentos'
import { NotaDoDebito } from '@/components/shared/nota-do-debito'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  TrendingUp, TrendingDown, Wallet, Users,
  ArrowUpRight, ArrowDownRight,
  Plus, CheckCircle2, Clock, RotateCcw, XCircle, CreditCard, FileText, Download,
} from 'lucide-react'
import { FinancialTransactionModal } from '@/components/branch/financial-transaction-modal'
import { markTransactionPaid, reverseTransaction } from '@/actions/financial'
import { ReceberNoCartao } from '@/components/shared/receber-no-cartao'
import type { ParteDaBaixa } from '@/lib/financeiro/baixa-em-formas'
import { ConfirmarEstorno } from '@/components/shared/confirmar-estorno'
import type { PagamentoDoUsado } from '@/lib/financeiro/pagamento-do-usado'
import { DevolverParteDaVenda } from '@/components/shared/devolver-parte-da-venda'
import { EstornarVendaDeCredito } from '@/components/shared/estornar-venda-de-credito'
import { SituacaoDoEmAberto } from '@/components/shared/situacao-do-em-aberto'
import { PagarDespesa } from '@/components/shared/pagar-despesa'
import { RemarcarVencimento, VencimentoRemarcado, type RemarcacaoDoVencimento } from '@/components/shared/remarcar-vencimento'
import { BandeiraDoRecebimento } from '@/components/shared/bandeira-do-recebimento'
import { CancelarContaAPagar } from '@/components/shared/cancelar-conta-a-pagar'
import { contaCancelada, caiuSemPagamento } from '@/lib/financeiro/conta-a-pagar-cancelada'
import type { AReceberVencido } from '@/lib/metrics/vencidas'
import { SegSelect } from '@/components/shared/seg-select'
import { toast } from 'sonner'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import type { ProximoVencimento } from '@/lib/metrics/queries'
import { NotaDoVencimento, DicaDoVencimento } from '@/components/shared/nota-do-vencimento'
import { Dica } from '@/components/shared/dica'
import { ParcelasDaOperadora, LinkDasParcelas } from '@/components/shared/parcelas-da-operadora'
import type { AReceberDaOperadora, ParcelaDaOperadora } from '@/lib/metrics/operadora'
import { FluxoDeCaixa } from '@/components/shared/fluxo-de-caixa'
import type { MesDoFluxo } from '@/lib/metrics/fluxo-de-caixa'
import { variacaoPercentual, resultadoDaLista, type ResultadoDoPeriodo } from '@/lib/metrics/resultado'
import { intervaloEmOrdem, anteriorComORelogio } from '@/lib/metrics/period'
import { CaixaDaLista } from '@/components/shared/caixa-da-lista'
import { DetalhesDoPeriodo } from '@/components/shared/detalhes-do-periodo'
import type { PontoDaSerie } from '@/lib/financeiro/barras'
import type { ComposicaoFinanceira } from '@/lib/metrics'
import { ContaDoResultado } from '@/components/shared/conta-do-resultado'
import { csvDosLancamentos, linhaDoLancamento, baixarCsv } from '@/lib/financeiro/csv-dos-lancamentos'
import { juntarAsFormasDaParcela, formasDaParcelaEmTexto, posicaoNaParcela, type FormaDaParcela } from '@/lib/financeiro/formas-da-parcela'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { AvisosDasTaxas, CsvDoFechamentoDoDia } from '@/components/shared/caixa-no-financeiro'
import type { TaxasDoPeriodo } from '@/lib/metrics/queries'
import { AbasDoFinanceiro } from '@/components/shared/abas-do-financeiro'
import { linkDaAba, ROTULO_DO_A_RECEBER_DA_CLIENTE, ROTULO_DO_A_PAGAR, type AbaDoFinanceiro } from '@/lib/financeiro/abas'
import { DespesasDoCaixa, type ForaDoLucro } from '@/components/shared/despesas-do-caixa'
import { FiltroDeTags } from '@/components/shared/filtro-de-tags'
import { tagsParaAUrl } from '@/lib/tags/filtro-na-url'
import type { ConcluidosSemPagamento } from '@/lib/pdv/quem-deve'
import { textoDaTaxaDoLancamento } from '@/lib/financeiro/taxa-do-lancamento'
import { tituloDoFinanceiroDaRede } from '@/lib/financeiro/titulo-do-financeiro'

// --- Types -------------------------------------------------------------------

interface BranchStat {
  id:          string
  name:        string
  slug:        string
  revenue:     number
  expenses:    number
  /** PI-01: a receita e a despesa pagas da unidade no período anterior (getByBranch), para o cartão recortado comparar. */
  prevRevenue: number
  prevExpenses: number
  result:      number
  /** As parcelas do resultado (lib/metrics): a conta embaixo do cartão (D8 da 8ª). */
  conta:       ResultadoDoPeriodo
  /** A5 da 28ª: o que o caixa tem e o lucro não desconta de novo (a dica das Despesas pagas). */
  foraDoLucro?: ForaDoLucro
  commissions: number
  aReceber:    number
  /** R105: as duas partes do `aReceber` (getEmAberto): o que vence no período e o sem vencimento. */
  aReceberVence?: number
  aReceberSemVencimento?: number
  /** D-14: todo o a receber em aberto da unidade, de qualquer vencimento. */
  aReceberEmAberto?: number
  /** A17 da 30ª: a parte do em aberto da unidade sem cliente (a sublocação). */
  aReceberSemCliente?: number
  /** D13 da 9ª: o que já venceu na unidade. */
  vencidas?: AReceberVencido
  /** "Reforça", item 4: os concluídos sem pagamento da unidade. */
  concluidosSemPagamento?: ConcluidosSemPagamento
  aPagar:      number
  /** PI-05: o a pagar da unidade no período anterior INTEIRO. Ausente: o cartão não compara. */
  prevAPagar?: number
  /** A43 da 12ª: todo o a pagar em aberto da unidade, de qualquer vencimento. */
  aPagarEmAberto?: number
  /** O próximo vencimento depois do período (A34): "R$ 300,00 em 05/11". */
  proximoAReceber?: ProximoVencimento | null
  proximoAPagar?:   ProximoVencimento | null
  txCount:     number
}

interface AdminTx {
  id:             string
  type:           string
  category:       string | null
  description:    string
  amount:         number
  payment_method: string | null
  cartao_vezes?:  number | null
  is_paid:        boolean
  paid_at:        string | null
  due_date:       string | null
  created_at:     string
  /** O pago, no dia do pagamento; o em aberto, no vencimento (ou na criação). */
  data_de_referencia?: string | null
  /** CR-07: a parcela (as formas de uma parcela viram uma linha). */
  parcela_numero?: number | null
  parcela_total?:  number | null
  branch_id:      string
  branchName:     string
  /** De quem é o lançamento (2026-10-21): o cliente, quando há. */
  clienteNome?:   string | null
  /** `'Estornada'` marca a ponta estornada — o estorno sai dos dois lados. */
  notes:          string | null
  /** Por que foi estornado (A36): na original e no estorno. */
  estorno_motivo?: string | null
  /** D13 da 9ª: em aberto com o vencimento antes de hoje (decidido no servidor). */
  vencida?: boolean
  /** A37 da 9ª: as remarcações do vencimento. */
  vencimentos_anteriores?: RemarcacaoDoVencimento[] | null
  /** O desconto e o motivo, embaixo do valor (fin-01). */
  desconto_texto?: string | null
  /** A36 da 11ª: "Pago R$ 1.100,00 · R$ 990,00 estornados" (o estorno parcial). */
  estorno_parcial_texto?: string | null
  /** R69: o valor da linha — o de antes do estorno parcial (o estorno é a outra linha). */
  valor_na_lista?: number | null
  /** A37 da 11ª: o uso do crédito na clínica não é receita. */
  uso_de_credito_texto?: string | null
  /** Da venda de produto: o estorno é da venda e pergunta se o produto voltou (H2). */
  product_sale_id?: string | null
  /** Da venda de crédito na clínica (decisão 1 da 9ª): o estorno é da venda e devolve o saldo não usado. */
  credito_vendido_id?: string | null
  /** O recebimento de um atendimento: estornar reabre a cobrança dele (A51). */
  appointment_id?: string | null
  /** A23 da 10ª: o pagamento de R$ 0, todo com o voucher ou os pontos. */
  pago_sem_dinheiro?: string | null
  /** A3 da 43ª (CF-17): a despesa paga de um fechamento de comissões vivo — estorna-se pelo fechamento. */
  do_fechamento_das_comissoes?: boolean
  /** PD-03: o pago com pontos/voucher embaixo da forma, também com dinheiro junto. */
  pago_com_fidelidade?: string | null
  /** A31 da 10ª: a taxa e o líquido da receita paga (do banco), o fornecedor e a nota — para o CSV. */
  taxa?:        number | null
  liquido?:     number | null
  /** D9 e A45 da 12ª: o que ele conta no caixa, com o sinal (do banco; nulo = não conta). */
  no_caixa?:    number | null
  fornecedor?:  string | null
  nota_fiscal?: string | null
  /** A44 da 12ª: a bandeira, o desconto em reais e a profissional — para o CSV da contadora. */
  cartao_bandeira?:   string | null
  /** R49 (o Heitor, 28/11): a bandeira ainda se informa (nenhuma parcela da operadora paga). */
  bandeira_editavel?: boolean
  /** A18 da 14ª: o nome da maquininha (só com mais de uma na rede). */
  maquininha_nome?:   string | null
  desconto_valor?:    number | null
  profissional_nome?: string | null
  vendedor_nome?: string | null
}

/** A série e a composição do período (lib/metrics): os cartões do Resumo. */
interface DetalhesDoRecorte { serie: PontoDaSerie[]; composicao: ComposicaoFinanceira }

interface Props {
  period:           string
  /** O início do período (ISO): onde a evolução começa. */
  periodStart?:     string
  /** D11 da 39ª (FN-02): a evolução, as formas e as categorias da rede e de cada unidade. */
  detalhesDoPeriodo?: { total: DetalhesDoRecorte; porUnidade: Record<string, DetalhesDoRecorte> }
  periodLabel:      string
  /** A7 da 54ª: o rótulo do período com que os cartões comparam (`rotuloDoAnterior`). */
  comparadoCom?:    string | null
  /** PI-05: o período anterior INTEIRO, o lado do "vs" do A pagar. */
  comparadoComInteiro?: string | null
  /** PI-05: o a pagar da rede no período anterior inteiro. */
  prevAPagar?:      number
  /** A1 da 57ª (FU-04): o relógio em que o rótulo do anterior foi escrito. */
  fusoDoRecorte?:   string
  customFrom?:      string
  customTo?:        string
  totalRevenue:     number
  totalExpenses:    number
  totalResult:      number
  /** As parcelas do resultado da rede (lib/metrics): a conta embaixo do cartão (D8 da 8ª). */
  totalConta:       ResultadoDoPeriodo
  /** A5 da 28ª: o que o caixa da rede tem e o resultado não desconta de novo. */
  totalForaDoLucro?: ForaDoLucro
  totalCommissions: number
  /** A receber e a pagar no período (lib/metrics: revenuePending, metrics_a_pagar). */
  totalAReceber:    number
  /** R105 (o Heitor, 10/12: "A nota separa o sem vencimento"): as duas partes do `totalAReceber`. */
  totalAReceberVence?: number
  totalAReceberSemVencimento?: number
  /** D-14: todo o a receber em aberto da rede, de qualquer vencimento (getAReceberEmAberto). */
  totalAReceberEmAberto: number
  /** A17 da 30ª: a parte do em aberto da rede sem cliente (a sublocação), que a nota diz. */
  totalAReceberSemCliente?: number
  /** D13 da 9ª: o que já venceu na rede (getAReceberVencido). */
  totalVencidas?:   AReceberVencido
  /** "Reforça", item 4: os atendimentos concluídos sem pagamento da rede, separados dos lançamentos. */
  totalConcluidosSemPagamento?: ConcluidosSemPagamento
  /** A10 da 45ª: o PDV da rede, a quem recebe — o "Concluídos sem pagamento" leva à comanda. */
  pdvDosConcluidos?: string | null
  totalAPagar:      number
  /** A43 da 12ª: todo o a pagar em aberto da rede, de qualquer vencimento (getAPagarEmAberto). */
  totalAPagarEmAberto?: number
  /**
   * F2c: o cartão em N vezes que a OPERADORA ainda deposita (a cliente já
   * pagou tudo) — o total das ativas e cada unidade (lib/metrics/operadora).
   */
  aReceberDaOperadora: { total: AReceberDaOperadora; porUnidade: Record<string, AReceberDaOperadora> }
  /** A38 da 11ª: o débito do período (a composição por forma), que conta como recebido no dia. */
  debitoNoPeriodo?: number
  /** D8 da 13ª: o débito do período de cada unidade (o recorte do filtro). */
  debitoPorUnidade?: Record<string, number>
  /**
   * CX6 (2026-11-14): as taxas da maquininha estimadas e a venda sem taxa
   * cadastrada, no período — o total e cada unidade (eram do Fechamento do dia).
   */
  taxasDoPeriodo?: { total: TaxasDoPeriodo; porUnidade: Record<string, TaxasDoPeriodo> }
  /** D6 da 34ª (MQ-10): quem cadastra a taxa, a quem não cadastra (nulo: a pessoa cadastra). */
  quemCadastraATaxa?: string[] | null
  /** As parcelas da operadora: todo o em aberto e o que vence no período (D3). */
  parcelasDaOperadora: ParcelaDaOperadora[]
  /** r2-fin-04: o fluxo de caixa dos próximos meses — o do recorte e o de cada unidade. */
  fluxoDeCaixa?: { total: MesDoFluxo[]; porUnidade: Record<string, MesDoFluxo[]> }
  /** O próximo vencimento da rede depois do período, de cada lado (getEmAberto). */
  totalProximoAReceber?: ProximoVencimento | null
  totalProximoAPagar?:   ProximoVencimento | null
  /** O total de movimentações (metrics_movimentacoes), a mesma conta da coluna. */
  totalMovimentacoes: number
  prevRevenue:      number
  prevExpenses:     number
  branchStats:      BranchStat[]
  /** A rede tem UMA unidade ativa (D-19): sem "Por unidade", "Total rede" nem o filtro de unidade. */
  umaUnidade?:      boolean
  transactions:     AdminTx[]
  /** D13 da 9ª: o A receber só com as VENCIDAS (`?aba=a-receber&aberto=vencidas`). */
  soAsVencidas?:    boolean
  /** A44 da 8ª: o nome do CSV das movimentações. */
  nomeDoCsv?:       string
  /** D2 da 82ª (PG-02): com a fidelidade da rede desligada, o CSV sai sem a coluna dos pontos. */
  fidelidadeLigada?: boolean
  branchSlugMap:    Record<string, string>
  /** As unidades de leitura (F72): `ativa: false` é a desativada com o que ficou — aparece, mas não recebe lançamento novo. */
  branches:         { id: string; name: string; slug: string; ativa?: boolean; fuso?: string | null }[]
  /**
   * Unidade já recortada ao abrir (`?unidade=` na URL).
   *
   * É o destino do "ver o financeiro desta unidade" — no dashboard da rede e na
   * própria tabela por unidade, que antes saíam para o portal da unidade.
   */
  unidadeInicial?:  string
  /** Lança (Financeiro em Gerenciar): sem isso, o "Novo lançamento" não aparece (D7, 2026-11-01). */
  canWrite?:        boolean
  /** Recebe (caixa ou financeiro): marca pendência como paga e dá crédito. */
  canPay?:          boolean
  /** Estorna: só `financial: Gerenciar` — estorno mexe em lançamento fechado. */
  canReverse?:      boolean
  /** FI1: a aba aberta (Comissões é a página dela). */
  aba:              Exclude<AbaDoFinanceiro, 'comissoes'>
  /** O plano da rede tem comissões: a aba aparece. */
  comComissoes:     boolean
  /** O vocabulário da rede (lido no servidor): as opções do filtro de Tags das listas. */
  tagsDaRede?:      string[]
  /** As tags marcadas (`?tags=`): a lista já veio filtrada do servidor. */
  tags?:            string[]
}

// --- Helpers -----------------------------------------------------------------

const fmtBRL = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const PERIOD_OPTIONS = [
  { value: 'today',      label: 'Hoje' },
  { value: 'week',       label: 'Esta semana' },
  { value: 'month',      label: 'Este mês' },
  { value: 'last_month', label: 'Mês anterior' },
  { value: 'quarter',    label: 'Últimos 90 dias' },
  { value: 'custom',     label: 'Personalizado' },
]

// A variação é a de lib/metrics (§13.1, IND-06 da varredura de 18/11): sem
// base, nula; com a base negativa, sobre o módulo dela.
const pctDelta = variacaoPercentual

// --- KPI Card ----------------------------------------------------------------

export function KpiCard({
  label, value, delta, icon, brand = false, chave, nota, dica, comparadoCom,
}: {
  /** A7 da 54ª: com o que a variação compara ("ontem até 02:30"). Nulo: "período anterior". */
  comparadoCom?: string | null
  /** `data-kpi`, para o teste achar o cartão. */
  chave?: string
  /** A explicação do número: no "i" ao lado do rótulo, não na tela (2026-11-16). */
  dica?:  React.ReactNode
  /** Uma linha a mais embaixo (o "pelo vencimento" e o próximo). */
  nota?:  React.ReactNode
  label:  string
  value:  string
  /** A variação contra o período anterior. Nula: sem base, "sem dados anteriores"
   *  (PI-02). Sem a prop: o cartão não compara. */
  delta?: { pct: number; up: boolean } | null
  icon:   React.ReactNode
  brand?: boolean
}) {
  return (
    <div className="card" data-kpi={chave} style={{
      padding: '20px 22px',
      background: brand ? 'var(--brand)' : 'var(--surface)',
      display: 'flex', flexDirection: 'column', gap: 10,
      boxShadow: brand ? '0 4px 16px -4px rgba(195,77,107,.35)' : undefined,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', gap: 4,
          fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
          color: brand ? 'rgba(255,255,255,0.75)' : 'var(--text-muted)',
        }}><span>{label}</span>{dica && <Dica rotulo={`Sobre ${label.toLowerCase()}`}>{dica}</Dica>}</span>
        <div style={{
          width: 32, height: 32, borderRadius: 8,
          background: brand ? 'rgba(255,255,255,0.18)' : 'var(--brand-soft)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {icon}
        </div>
      </div>
      <span data-valor-do-kpi style={{
        fontSize: 'clamp(20px, 5.4vw, 26px)', fontWeight: 800, letterSpacing: '-0.025em',
        color: brand ? 'var(--on-brand)' : 'var(--text)', whiteSpace: 'nowrap',
      }}>{value}</span>
      {delta !== null && delta !== undefined && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {delta.up
            ? <ArrowUpRight size={13} color={brand ? 'rgba(255,255,255,0.8)' : 'var(--success)'} />
            : <ArrowDownRight size={13} color={brand ? 'rgba(255,255,255,0.6)' : 'var(--danger)'} />
          }
          <span style={{
            fontSize: 'var(--text-2xs)', fontWeight: 700,
            color: brand ? 'rgba(255,255,255,0.8)' : delta.up ? 'var(--success)' : 'var(--danger)',
          }}>
            {delta.pct.toFixed(1).replace('.', ',')}% vs. {comparadoCom ?? 'período anterior'}
          </span>
        </div>
      )}
      {/* Simulação de Noronha (PI-01/PI-02): o anterior zero escondia a comparação. */}
      {delta === null && (
        <span style={{ fontSize: 'var(--text-2xs)', color: brand ? 'var(--on-brand)' : 'var(--text-muted)', opacity: brand ? 0.8 : 1 }}>
          sem dados anteriores{comparadoCom ? ` (${comparadoCom})` : ''}
        </span>
      )}
      {nota && <div style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{nota}</div>}
    </div>
  )
}

// --- Main component -----------------------------------------------------------

export function AdminFinancialView({
  period, periodStart, detalhesDoPeriodo, periodLabel, comparadoCom: comparadoComSemRelogio = null, comparadoComInteiro = null, prevAPagar, fusoDoRecorte, customFrom, customTo,
  totalRevenue, totalExpenses, totalResult, totalConta, totalForaDoLucro, totalCommissions, totalAReceber, totalAReceberVence, totalAReceberSemVencimento = 0, totalAReceberEmAberto, totalAReceberSemCliente, totalVencidas, totalConcluidosSemPagamento, pdvDosConcluidos = null, totalAPagar, totalAPagarEmAberto = 0, totalMovimentacoes,
  aReceberDaOperadora, parcelasDaOperadora, fluxoDeCaixa, debitoNoPeriodo = 0, debitoPorUnidade = {}, taxasDoPeriodo, quemCadastraATaxa = null,
  totalProximoAReceber = null, totalProximoAPagar = null,
  prevRevenue, prevExpenses,
  branchStats, umaUnidade = false, transactions, soAsVencidas = false, nomeDoCsv = 'lancamentos.csv', fidelidadeLigada = true, branchSlugMap, branches, unidadeInicial = '',
  canWrite = false, canPay = false, canReverse = false, aba, comComissoes, tagsDaRede = [], tags = [],
}: Props) {
  const fuso = useFuso()
  // A1 da 57ª: "vs ontem até 14:45 · Horário de Manaus" (FU-04).
  const comparadoCom = anteriorComORelogio(comparadoComSemRelogio, fusoDoRecorte ?? fuso)
  const router      = useRouter()
  const [estornando, startT] = useTransition()
  // O lançamento esperando a confirmação do estorno (era um clique só, sem volta).
  // A34 da 8ª: a devolução de PARTE da venda de produto (a janela do estorno a oferece).
  const [aDevolverParte, setADevolverParte] = useState<string | null>(null)
  // Decisão 1 da 9ª: o estorno da venda de crédito na clínica (volta o saldo não usado).
  const [creditoAEstornar, setCreditoAEstornar] = useState<{ id: string; descricao: string } | null>(null)
  const [aEstornar, setAEstornar] = useState<{ id: string; slug: string; descricao: string; valor: number; vendaDeProduto?: boolean; cancelarVenda?: boolean; doAtendimento?: boolean; pagoSemDinheiro?: string | null } | null>(null)

  // A unidade da ação vem da própria transação — não há o que perguntar.
  // O resultado das actions não pode ser descartado: as duas falham devolvendo
  // `{ error }`, e engolir isso deixava a tela dar um refresh e mostrar a linha
  // exatamente como estava — indistinguível de "ainda não atualizou".
  // r3-f13-01: no cartão, a baixa pergunta a bandeira antes (opcional).
  // D6: a receita SEM meio (a parcela do crediário) pergunta a forma na mesma janela.
  const [noCartao, setNoCartao] = useState<{ id: string; slug: string; descricao: string; metodo: string | null; valor: number; cliente: string | null } | null>(null)
  // A15 da 9ª: a despesa sem forma pergunta a forma na baixa.
  const [despesaAPagar, setDespesaAPagar] = useState<{ id: string; slug: string; descricao: string; valor: number; forma: string | null; fornecedor: string | null } | null>(null)
  function marcarPago(id: string, slug: string, bandeira?: string | null, vezes?: number, forma?: string | null, maquininha?: string | null, partes?: ParteDaBaixa[] | null) {
    startT(async () => {
      const r = await markTransactionPaid(id, slug, bandeira ?? null, vezes ?? null, forma ?? null, maquininha ?? null, partes ?? null)
      if (r?.error) toast.error(r.error)
      else { setNoCartao(null); setDespesaAPagar(null); router.refresh() }
    })
  }
  function estornar(id: string, slug: string, motivo: string, voltou?: boolean, novo?: PagamentoDoUsado | null, esperado?: number) {
    startT(async () => {
      const r = await reverseTransaction(id, slug, motivo, voltou, novo, esperado)
      if (r?.error) { toast.error(r.error); return }
      setAEstornar(null)
      toast.success(aEstornar?.cancelarVenda ? 'Venda cancelada.' : 'Lançamento estornado.')
      router.refresh()
    })
  }
  const [filterBranch, setFilterBranch] = useState<string>(unidadeInicial || 'all')
  const [customF, setCustomF] = useState(customFrom ?? '')
  const [customT, setCustomT] = useState(customTo   ?? '')

  // O período (ou a unidade) muda e a aba fica (FI1).
  function navigate(p: string, f?: string, t?: string, unidade: string = filterBranch) {
    // A8 da 54ª: o "até" antes do "de" vale do menor para o maior (era R$ 0,00).
    const [de, ate] = intervaloEmOrdem(f, t)
    // PI-03: os campos dizem o intervalo que vale, e não o digitado ao contrário.
    if (p === 'custom') { setCustomF(de ?? ''); setCustomT(ate ?? '') }
    startT(() => {
      const q = new URLSearchParams()
      if (aba !== 'resumo') q.set('aba', aba)
      if (aba === 'a-receber' && soAsVencidas) q.set('aberto', 'vencidas')
      q.set('period', p)
      if (p === 'custom' && de) q.set('from', de)
      if (p === 'custom' && ate) q.set('to',   ate)
      if (unidade && unidade !== 'all') q.set('unidade', unidade)
      // As Tags ficam (CLAUDE.md §1): o filtro da lista não some ao trocar o período ou a unidade.
      if (tags.length) q.set('tags', tagsParaAUrl(tags))
      router.push(`/admin/financeiro?${q}`)
    })
  }

  /** Recorta a tela para uma unidade sem sair do portal da rede. */
  function verUnidade(id: string) {
    setFilterBranch(id)
    navigate(period, customF, customT, id)
  }

  const visibleTxs = filterBranch === 'all'
    ? transactions
    : transactions.filter(t => t.branch_id === filterBranch)
  const caixaDaLista = resultadoDaLista(visibleTxs as Parameters<typeof resultadoDaLista>[0])
  // CR-07: a parcela recebida em várias formas é UMA linha, com o total e as formas ("Pix R$ 400,00 +
  // Dinheiro R$ 200,00"); o recibo e o estorno seguem por forma. No CSV, uma linha por forma, com "(forma 1 de 2)".
  const linhas = juntarAsFormasDaParcela(visibleTxs)
  const linhasDoCsv = () => {
    const pos = posicaoNaParcela(visibleTxs)
    return visibleTxs.map(t => {
      const l = linhaDoLancamento(t, branches.find(b => b.id === t.branch_id)?.name ?? null)
      const p = pos.get(t.id)
      return p ? { ...l, descricao: `${l.descricao} (${p})` } : l
    })
  }

  // Com uma unidade recortada, os números do topo são os DELA — senão a tela
  // diria "receita total" mostrando a rede inteira enquanto a lista embaixo já
  // está filtrada, e os dois blocos se contradiriam.
  const statDaUnidade = filterBranch === 'all'
    ? null
    : branchStats.find(b => b.id === filterBranch) ?? null
  const revenue     = statDaUnidade ? statDaUnidade.revenue     : totalRevenue
  const expenses    = statDaUnidade ? statDaUnidade.expenses    : totalExpenses
  const result      = statDaUnidade ? statDaUnidade.result      : totalResult
  const conta       = statDaUnidade ? statDaUnidade.conta       : totalConta
  const daDespesa   = (statDaUnidade ? statDaUnidade.foraDoLucro : totalForaDoLucro) ?? { compraDeEstoque: 0, despesaDeComissoes: 0 }
  const commissions = statDaUnidade ? statDaUnidade.commissions : totalCommissions
  const aReceber    = statDaUnidade ? statDaUnidade.aReceber    : totalAReceber
  const aReceberVence = statDaUnidade ? statDaUnidade.aReceberVence : totalAReceberVence
  const aReceberSemVencimento = statDaUnidade ? statDaUnidade.aReceberSemVencimento ?? 0 : totalAReceberSemVencimento
  const aReceberEmAberto = statDaUnidade ? statDaUnidade.aReceberEmAberto ?? 0 : totalAReceberEmAberto
  const aReceberSemCliente = statDaUnidade ? statDaUnidade.aReceberSemCliente ?? 0 : totalAReceberSemCliente
  const vencidas = statDaUnidade ? statDaUnidade.vencidas : totalVencidas
  const concluidosSemPagamento = statDaUnidade ? statDaUnidade.concluidosSemPagamento : totalConcluidosSemPagamento
  const aPagar      = statDaUnidade ? statDaUnidade.aPagar      : totalAPagar
  const aPagarEmAberto = statDaUnidade ? statDaUnidade.aPagarEmAberto ?? 0 : totalAPagarEmAberto
  const proximoAReceber = statDaUnidade ? statDaUnidade.proximoAReceber ?? null : totalProximoAReceber
  const proximoAPagar   = statDaUnidade ? statDaUnidade.proximoAPagar ?? null   : totalProximoAPagar
  const SEM_OPERADORA: AReceberDaOperadora = { aReceber: 0, aReceberBruto: 0, recebido: 0, emAberto: 0, emAbertoBruto: 0, proximo: null }
  const operadora = statDaUnidade ? aReceberDaOperadora.porUnidade[statDaUnidade.id] ?? SEM_OPERADORA : aReceberDaOperadora.total
  const parcelasVisiveis = filterBranch === 'all' ? parcelasDaOperadora : parcelasDaOperadora.filter(p => p.branchId === filterBranch)

  const iconColor    = (brand: boolean) => brand ? 'var(--surface)' : 'var(--brand)'
  // PI-01: o cartão compara com o anterior do recorte — o da unidade filtrada
  // (getByBranch do período anterior) ou o da rede. O anterior zero é `null`:
  // "sem dados anteriores" (PI-02).
  const deltaRevenue  = pctDelta(revenue,  statDaUnidade ? statDaUnidade.prevRevenue  : prevRevenue)
  const deltaExpenses = pctDelta(expenses, statDaUnidade ? statDaUnidade.prevExpenses : prevExpenses)

  const aPagarAnterior = statDaUnidade ? statDaUnidade.prevAPagar : prevAPagar

  // Sort branchStats by revenue desc for the table
  const sortedStats = [...branchStats].sort((a, b) => b.revenue - a.revenue)

  /** Uma linha da lista (receber e estornar sem sair do portal da rede). */
  function linhaDaTabela(t: AdminTx & { formasDaParcela: FormaDaParcela[] | null }, ultima: boolean) {
    const isIncome  = t.type === 'INCOME'
    const estornada = t.notes === 'Estornada'
    const slugDaTx  = branchSlugMap[t.branch_id] ?? ''
    return (
      <tr
        key={t.id}
        data-lancamento={t.id}
        style={{
          borderBottom: ultima ? 'none' : '1px solid var(--hairline)',
          transition: 'background 0.1s',
          opacity: estornada ? 0.5 : 1,
        }}
        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
        onMouseLeave={e => (e.currentTarget.style.background = '')}
      >
        <td data-label="Data" data-par style={{ padding: '11px 16px', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {/* A4 da 36ª (princípio 3), R101: o em aberto sem data diz que não tem, e não a criação. */}
          {emAbertoSemVencimento({ pago: t.is_paid, vencimento: t.due_date, estornado: estornada })
            ? <span data-sem-vencimento>{SEM_VENCIMENTO}</span>
            : !t.is_paid && t.due_date
            ? `Vence ${new Date(t.due_date).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
            : new Date(t.data_de_referencia ?? t.created_at).toLocaleDateString('pt-BR', { timeZone: fuso })}
        </td>
        {/* A36 da 12ª: a 1440 px a tabela passava do cartão e cortava as ações. A descrição
            quebra em até duas linhas (o nowrap fazia dela a largura mínima da coluna), e o
            limite mora no span — o maxWidth do td a tabela ignora. */}
        <td data-label="" style={{ padding: '11px 16px', fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--text)' }}>
          <span title={t.description || undefined} style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', maxWidth: 280, overflowWrap: 'anywhere' }}>
            {t.description || '—'}
          </span>
          {/* A52: o contra-lançamento diz o que é — não é despesa, anula a receita.
              D3 da 12ª: o de uma DESPESA (a entrada) anula a despesa. */}
          {t.category === 'Estorno' && (t.type === 'INCOME'
            ? <span data-anula-a-despesa style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)' }}>Anula a despesa estornada</span>
            : <span data-anula-a-receita style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)' }}>Anula a receita estornada</span>
          )}
          <VencimentoRemarcado historico={t.vencimentos_anteriores} />
          {t.estorno_motivo && (
            <span data-motivo-do-estorno style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)' }}>Motivo: {t.estorno_motivo}</span>
          )}
        </td>
        <td data-label="Cliente" data-par style={{ padding: '11px 16px', fontSize: 'var(--text-sm-sz)', color: t.clienteNome ? 'var(--text)' : 'var(--text-faint)' }}>
          <span style={{ display: 'block', maxWidth: 200 }}>{t.clienteNome ?? '—'}</span>
        </td>
        {!umaUnidade && <td data-label="Unidade" data-par style={{ padding: '11px 16px' }}>
          <span style={{
            fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 8px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--bg-app)', color: 'var(--text-muted)',
            border: '1px solid var(--border)',
          }}>
            {t.branchName}
          </span>
        </td>}
        <td data-label="Método" data-par style={{ padding: '11px 16px', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          {/* A1 da 80ª (MQ-16 com a MQ-14): sem o seletor da bandeira (a parcela antecipada), a bandeira vai na forma. */}
          {t.formasDaParcela ? <span data-formas-da-parcela>{formasDaParcelaEmTexto(t.formasDaParcela)}</span>
            : t.payment_method ? rotuloDaForma(t.payment_method, t.cartao_vezes, { maquininha: t.maquininha_nome, bandeira: t.bandeira_editavel && canWrite ? null : t.cartao_bandeira })
            // A23 da 10ª: o R$ 0 pago todo com o voucher ou os pontos diz isso.
            : t.pago_sem_dinheiro ? <span data-pago-sem-dinheiro>{t.pago_sem_dinheiro}</span> : '—'}
          {/* R49 (o Heitor, 28/11): a bandeira informada depois, na linha do recebimento no cartão. */}
          {!t.formasDaParcela && t.bandeira_editavel && canWrite && (
            <span style={{ display: 'block', marginTop: 6 }}>
              <BandeiraDoRecebimento lancamentoId={t.id} bandeira={t.cartao_bandeira} />
            </span>
          )}
          {!t.formasDaParcela && t.payment_method && t.pago_com_fidelidade && (
            <span data-pago-com-fidelidade style={{ display: 'block', marginTop: 4, fontSize: 'var(--text-overline)', color: 'var(--text-muted)' }}>
              {t.pago_com_fidelidade}
            </span>
          )}
        </td>
        <td data-label="Tipo" data-par style={{ padding: '11px 16px' }}>
          <span data-tipo-do-lancamento className={isIncome ? 'chip chip-success' : 'chip chip-muted'} style={{ fontSize: 'var(--text-overline)' }}>
            {t.category === 'Estorno' ? 'Estorno' : isIncome ? 'Receita' : 'Despesa'}
          </span>
        </td>
        {/* Situação — a tabela da rede era só leitura e nem dizia se
            o lançamento estava pago. */}
        <td data-label="Situação" data-par style={{ padding: '11px 16px' }}>
          {estornada ? (
            // R50 (o Heitor, 28/11): a conta a pagar que caiu sem pagamento foi cancelada, não estornada.
            <span className="chip chip-muted" style={{ fontSize: 'var(--text-overline)' }}>{contaCancelada(t) || caiuSemPagamento(t) ? 'Cancelada' : 'Estornada'}</span>
          ) : t.is_paid ? (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 9px', borderRadius: 99,
              background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid var(--success-border)',
            }}>
              <CheckCircle2 size={10} /> Pago
            </span>
          ) : (
            <SituacaoDoEmAberto vencida={t.vencida} vencimento={t.due_date} />
          )}
        </td>

        <td data-label="Valor" data-par style={{ padding: '11px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 700, color: isIncome ? 'var(--success)' : 'var(--text)', whiteSpace: 'nowrap' }}>
          {isIncome ? '+' : '−'} {fmtBRL(t.valor_na_lista ?? t.amount)}
          {t.desconto_texto && (
            <span data-desconto-do-lancamento style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)', whiteSpace: 'normal', maxWidth: 220, marginLeft: 'auto' }}>
              {t.desconto_texto}
            </span>
          )}
          {t.estorno_parcial_texto && (
            <span data-estorno-parcial-do-lancamento style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'normal', maxWidth: 220, marginLeft: 'auto' }}>
              {t.estorno_parcial_texto}
            </span>
          )}
          {t.uso_de_credito_texto && (
            <span data-uso-de-credito style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)', whiteSpace: 'normal', maxWidth: 220, marginLeft: 'auto' }}>
              {t.uso_de_credito_texto}
            </span>
          )}
          {/* A12 da 45ª (princípio 3): a taxa deste lançamento, na linha dele. */}
          {textoDaTaxaDoLancamento(t.taxa) && (
            <span data-taxa-do-lancamento style={{ display: 'block', fontSize: 'var(--text-2xs)', fontWeight: 500, color: 'var(--text-muted)' }}>
              {textoDaTaxaDoLancamento(t.taxa)}
            </span>
          )}
        </td>

        {/* Receber e estornar sem sair do portal da rede. */}
        <td data-label="" style={{ padding: '11px 16px', width: 1 }}>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap', minWidth: 120 }}>
            {!t.is_paid && !estornada && canPay && (
              <button type="button" onClick={() => t.type === 'INCOME'
                ? setNoCartao({ id: t.id, slug: slugDaTx, descricao: t.description ?? 'Lançamento', metodo: t.payment_method ?? null, valor: Number(t.amount), cliente: t.clienteNome ?? null })
                : t.type === 'EXPENSE'
                ? setDespesaAPagar({ id: t.id, slug: slugDaTx, descricao: t.description ?? 'Despesa', valor: Number(t.amount), forma: t.payment_method ?? null, fornecedor: t.fornecedor ?? null })
                : marcarPago(t.id, slugDaTx)} title={t.type === 'INCOME' ? 'Receber' : 'Marcar como pago'} style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                border: '1.5px solid var(--success)', background: 'var(--success-bg)',
                color: 'var(--success)', cursor: 'pointer', whiteSpace: 'nowrap',
              }}>
                {/* A2 da 16ª: a conta a receber se RECEBE; a despesa se paga. */}
                <CheckCircle2 size={12} /> {t.type === 'INCOME' ? 'Receber' : 'Pagar'}
              </button>
            )}
            {/* A37 da 9ª: remarcar o vencimento do que está em aberto. */}
            {!t.is_paid && !estornada && canWrite && (
              <RemarcarVencimento lancamento={{ id: t.id, descricao: t.description, valor: Number(t.amount), vencimento: t.due_date }} />
            )}
            {/* R50 (o Heitor, 28/11): a conta a pagar pendente se cancela, com o motivo, e se lançam as partes. */}
            {!t.is_paid && !estornada && canWrite && t.type === 'EXPENSE' && t.category !== 'Estorno' && (
              <CancelarContaAPagar conta={{ id: t.id, descricao: t.description, valor: Number(t.amount) }} />
            )}
            {/* CR-07: a parcela em várias formas — o recibo e o estorno de cada forma. */}
            {t.formasDaParcela && (
              <div data-acoes-das-formas style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                {t.formasDaParcela.map(f => {
                  const rotulo = rotuloDaForma(f.forma, f.vezes)
                  return (
                    <div key={f.id} data-forma-da-parcela={f.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{rotulo}</span>
                      <a href={`/api/recibos/${f.id}`} target="_blank" rel="noopener" aria-label={`Recibo (${rotulo})`} title="Recibo (PDF): imprimir ou baixar" style={{
                        width: 30, height: 30, borderRadius: 7, border: '1px solid var(--border)', background: 'var(--surface)',
                        color: 'var(--text-faint)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <FileText size={12} />
                      </a>
                      {canReverse && (
                        <button type="button" data-estornar aria-label={`Estornar (${rotulo})`} title={`Estornar o ${rotulo}`}
                          onClick={() => t.credito_vendido_id
                            ? setCreditoAEstornar({ id: f.id, descricao: t.description })
                            : setAEstornar({ id: f.id, slug: slugDaTx, descricao: t.description, valor: f.valor, vendaDeProduto: !!t.product_sale_id, doAtendimento: !!t.appointment_id })} style={{
                          display: 'inline-flex', alignItems: 'center', gap: 5,
                          fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                          border: '1px solid var(--border)', background: 'var(--surface)',
                          color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap',
                        }}>
                          <RotateCcw size={12} aria-hidden /> Estornar
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {/* ven-06: o recibo do que foi pago (PDF — imprimir ou baixar). */}
            {!t.formasDaParcela && isIncome && t.is_paid && !estornada && t.category !== 'Estorno' && (
              <a href={`/api/recibos/${t.id}`} target="_blank" rel="noopener" aria-label="Recibo" title="Recibo (PDF): imprimir ou baixar" style={{
                width: 30, height: 30, borderRadius: 7,
                border: '1px solid var(--border)', background: 'var(--surface)',
                color: 'var(--text-faint)', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <FileText size={12} />
              </a>
            )}
            {/* Estorno não se estorna (o banco também recusa): desfazer é
                coisa do financeiro, não um segundo clique. */}
            {!t.formasDaParcela && t.is_paid && !estornada && t.category !== 'Estorno' && !t.do_fechamento_das_comissoes && canReverse && (
              // A32 da 9ª: o "Estornar" com texto (era só o ícone de 30 px).
              <button type="button" data-estornar title={t.pago_sem_dinheiro ? 'Desfazer o pagamento' : 'Estornar'} onClick={() => t.credito_vendido_id
                ? setCreditoAEstornar({ id: t.id, descricao: t.description })
                : setAEstornar({ id: t.id, slug: slugDaTx, descricao: t.description, valor: Number(t.amount), vendaDeProduto: !!t.product_sale_id, doAtendimento: !!t.appointment_id, pagoSemDinheiro: t.pago_sem_dinheiro ?? null })} style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                border: '1px solid var(--border)', background: 'var(--surface)',
                color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap',
              }}>
                <RotateCcw size={12} aria-hidden /> {t.pago_sem_dinheiro ? 'Desfazer o pagamento' : 'Estornar'}
              </button>
            )}
            {/* A venda de produto toda a receber não tem o que estornar: se
                CANCELA (a mesma pergunta do produto, produto_estornar_venda). A6 da 47ª:
                  com o nome, como o Estornar (era só o ícone de 30 px). */}
            {!t.is_paid && !estornada && !!t.product_sale_id && canReverse && (
              <button type="button" data-cancelar-venda onClick={() => setAEstornar({ id: t.id, slug: slugDaTx, descricao: t.description, valor: Number(t.amount), vendaDeProduto: true, cancelarVenda: true })} title="Cancelar venda" style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                border: '1px solid var(--border)', background: 'var(--surface)',
                color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap',
              }}>
                <XCircle size={12} aria-hidden /> Cancelar venda
              </button>
            )}
          </div>
        </td>
      </tr>
    )
  }

  // FI1: o link de cada aba guarda o período e a unidade; a mudança de período guarda a aba.
  const base = '/admin/financeiro'
  const manter = {
    period,
    from: period === 'custom' ? customFrom : undefined,
    to:   period === 'custom' ? customTo : undefined,
    unidade: filterBranch !== 'all' ? filterBranch : undefined,
    tags: tags.length ? tagsParaAUrl(tags) : undefined,
  }
  const daAba = (a: AbaDoFinanceiro, extra: Record<string, string> = {}) => linkDaAba(base, a, manter, extra)
  // A42 da 12ª: quem só vê o Financeiro lia "use Pagar na linha" sem botão nenhum.
  // A2 da 16ª: a frase cita o botão que a linha mostra — "Receber" na conta a receber, "Pagar" na conta a pagar.
  const fraseDaBaixa = canPay ? 'Para dar baixa, use “Pagar” na linha.' : 'Dar baixa é de quem tem o PDV ou o Financeiro em Gerenciar.'
  const fraseDoReceber = canPay ? 'Para receber, use “Receber” na linha.' : 'Receber é de quem tem o PDV ou o Financeiro em Gerenciar.'

  // A receber e a pagar (2026-10-21): a unidade mostrava, a rede não.
  const cartaoAReceber = (naAba: boolean) => (
    <KpiCard
      chave="a-receber"
      label={ROTULO_DO_A_RECEBER_DA_CLIENTE}
      // A17 da 23ª: o número grande é o em aberto; o que vence no período vai na nota.
      value={fmtBRL(aReceberEmAberto)}
      nota={<NotaDoVencimento noTopoOEmAberto valor={aReceber} venceNoPeriodo={aReceberVence} semVencimento={aReceberSemVencimento} proximo={proximoAReceber} emAbertoTotal={aReceberEmAberto} semCliente={aReceberSemCliente} concluidosSemPagamento={concluidosSemPagamento}
        pdvDosConcluidos={pdvDosConcluidos} unidadeDosConcluidos={filterBranch !== 'all' ? filterBranch : null}
        hrefDaBaixa={naAba ? undefined : daAba('a-receber')} podeDarBaixa={canPay}
        vencidas={vencidas} hrefDasVencidas={naAba && soAsVencidas ? undefined : daAba('a-receber', { aberto: 'vencidas' })} />}
      dica={<DicaDoVencimento noTopoOEmAberto valor={aReceber} emAbertoTotal={aReceberEmAberto} concluidos={(concluidosSemPagamento?.n ?? 0) > 0} semCliente={(aReceberSemCliente ?? 0) > 0} />}
      icon={<Clock size={16} color="var(--brand)" />}
    />
  )
  // F2c: o que a operadora ainda deposita do cartão em N vezes — não é
  // dívida da cliente (ela pagou tudo na maquininha).
  const cartaoDaOperadora = (naAba: boolean) => (
    <KpiCard
      chave="a-receber-operadora"
      // A27 da 24ª: o número grande é o em aberto, como o "A receber" da cliente (A17 da 23ª).
      label="A receber da operadora"
      value={fmtBRL(operadora.emAberto)}
      nota={<>
        <NotaDoVencimento noTopoOEmAberto valor={operadora.aReceber} proximo={operadora.proximo} emAbertoTotal={operadora.emAberto} />
        {/* D3: o cartão leva à lista das parcelas (no A receber). */}
        <LinkDasParcelas temParcelas={parcelasVisiveis.length > 0} href={naAba ? undefined : daAba('a-receber')} />
      </>}
      dica={<>
        <DicaDoVencimento noTopoOEmAberto valor={operadora.aReceber} emAbertoTotal={operadora.emAberto}
          bruto={{ periodo: operadora.aReceberBruto, emAberto: operadora.emAbertoBruto }} />
        {/* A38 da 11ª: o débito conta como recebido no dia. */}
        <NotaDoDebito debito={statDaUnidade ? debitoPorUnidade[statDaUnidade.id] ?? 0 : debitoNoPeriodo} />
      </>}
      icon={<CreditCard size={16} color="var(--brand)" />}
    />
  )
  const cartaoAPagar = (naAba: boolean) => (
    <KpiCard
      chave="a-pagar"
      label={ROTULO_DO_A_PAGAR}
      value={fmtBRL(aPagar)}
      delta={aPagarAnterior === undefined ? undefined : pctDelta(aPagar, aPagarAnterior)}
      comparadoCom={anteriorComORelogio(comparadoComInteiro, fusoDoRecorte ?? fuso)}
      nota={<NotaDoVencimento valor={aPagar} proximo={proximoAPagar} emAbertoTotal={aPagarEmAberto} despesa podeDarBaixa={canPay}
        hrefDaBaixa={naAba ? undefined : daAba('a-pagar')} />}
      dica={<DicaDoVencimento valor={aPagar} emAbertoTotal={aPagarEmAberto} />}
      icon={<Clock size={16} color="var(--brand)" />}
    />
  )

  /** A lista dos lançamentos (A receber, A pagar e Movimentações): a mesma tabela, com o título de cada aba. */
  // O que a lista mostra e quem dá baixa: na dica do título (2026-11-16 — era
  // uma faixa azul fixa em cima da tabela).
  const sobreAReceber = (
    <span data-so-o-em-aberto>
      {soAsVencidas
        ? 'Só as vencidas: as contas a receber em aberto com o vencimento antes de hoje, de qualquer mês.'
        : 'Todas as contas a receber em aberto, de qualquer vencimento: as atrasadas primeiro, e as parcelas do crediário também.'}{' '}
      {fraseDoReceber}
    </span>
  )
  const sobreAPagar = (
    <span data-so-o-em-aberto>
      Todas as contas a pagar em aberto, de qualquer vencimento — a que vence primeiro no topo.{' '}
      {fraseDaBaixa}
    </span>
  )
  const tabela = (titulo: string, sobre?: { rotulo: string; texto: React.ReactNode }) => (
    <div id="movimentacoes" className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
          {titulo}
          {sobre && <span style={{ marginLeft: 6 }}><Dica rotulo={sobre.rotulo}>{sobre.texto}</Dica></span>}
        </span>

        {/* A44 da 8ª: o CSV de todas as movimentações do recorte (a tela mostra as 100 primeiras). */}
        <button type="button" className="btn-secondary" disabled={visibleTxs.length === 0}
          onClick={() => baixarCsv(nomeDoCsv, csvDosLancamentos(linhasDoCsv(), fuso, { fidelidadeLigada }))}>
          <Download size={14} aria-hidden /> Exportar CSV
        </button>
        {/* CX6: a planilha do Fechamento do dia (era o "Exportar CSV" do Fechamento) — é do extrato. */}
        {aba === 'movimentacoes' && (
          <CsvDoFechamentoDoDia unidades={branches.map(b => ({ id: b.id, name: b.name }))} unidadeInicial={filterBranch !== 'all' ? filterBranch : null} />
        )}

        {/* As Tags (CLAUDE.md §1), ao lado dos filtros fixos: vão à URL e a lista vem filtrada do servidor. */}
        <FiltroDeTags tagsDaRede={tagsDaRede} escolhidas={tags}
          sobre="Só os lançamentos das clientes com TODAS as tags marcadas; o que não tem cliente (a despesa, o fornecedor) sai. Os cartões acima não mudam com a tag." />

        {/* Filtro por unidade — só com mais de uma (D-19). Vai à URL: as abas o levam junto. */}
        {!umaUnidade && <select
          className="filtro-select"
          aria-label="Unidade"
          value={filterBranch}
          onChange={e => verUnidade(e.target.value)}
          style={{ width: 200 }}
        >
          <option value="all">Todas as unidades</option>
          {branchStats.map(b => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>}
        {/* D10 da 39ª (FN-13): a mesma linha da unidade — quantos e o caixa da lista (lib/metrics). */}
        <CaixaDaLista lancamentos={linhas.length} caixa={caixaDaLista} />
      </div>

      {visibleTxs.length === 0 ? (
        <div style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
          {aba === 'movimentacoes' ? 'Nenhuma movimentação no período.' : 'Nada em aberto.'}
        </div>
      ) : (
        <div className="table-wrap">
        {/* Oito colunas: no celular cada movimentacao vira um bloco. */}
        <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              {/* A36 da 12ª: a 1440 px a linha cortava "Remarcar vencimento" e "Estornar" —
                  a coluna Unidade sai na rede de uma unidade, e as ações quebram a linha. */}
              {['Data', 'Descrição', 'Cliente', ...(umaUnidade ? [] : ['Unidade']), 'Método', 'Tipo', 'Situação', 'Valor', ''].map(h => (
                <th key={h} style={{
                  padding: '10px 16px', textAlign: h === 'Valor' ? 'right' : 'left',
                  fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)',
                  letterSpacing: '0.06em', textTransform: 'uppercase',
                }}>
                  {h}{h === 'Data' && <span style={{ textTransform: 'none', letterSpacing: 0 }}><NotaDoFuso prefixo=" · " /></span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, 100).map((t, i) => linhaDaTabela(t, i >= Math.min(linhas.length, 100) - 1))}
          </tbody>
        </table>
        </div>
      )}
      {linhas.length > 100 && (
        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--hairline)', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', textAlign: 'center' }}>
          Exibindo 100 de {linhas.length} registros. Use o filtro de unidade para refinar.
        </div>
      )}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

      {aEstornar && (
        <ConfirmarEstorno alvo={aEstornar} estornando={estornando}
          onConfirmar={(motivo, voltou, novo, esperado) => estornar(aEstornar.id, aEstornar.slug, motivo, voltou, novo, esperado)} onVoltar={() => setAEstornar(null)}
          onDevolverParte={aEstornar.vendaDeProduto && !aEstornar.cancelarVenda ? () => { setADevolverParte(aEstornar.id); setAEstornar(null) } : undefined} />
      )}
      {aDevolverParte && <DevolverParteDaVenda transacaoId={aDevolverParte} onFechar={() => setADevolverParte(null)} />}
      {creditoAEstornar && (
        <EstornarVendaDeCredito transacaoId={creditoAEstornar.id} descricao={creditoAEstornar.descricao} onFechar={() => setCreditoAEstornar(null)} />
      )}
      {despesaAPagar && (
        <PagarDespesa descricao={despesaAPagar.descricao} valor={despesaAPagar.valor} fornecedor={despesaAPagar.fornecedor} formaInicial={despesaAPagar.forma} pendente={estornando}
          aoConfirmar={f => marcarPago(despesaAPagar.id, despesaAPagar.slug, null, undefined, f)} aoFechar={() => setDespesaAPagar(null)} />
      )}
      {noCartao && (
        <ReceberNoCartao descricao={noCartao.descricao} metodo={noCartao.metodo} pending={estornando}
          valor={noCartao.valor} cliente={noCartao.cliente}
          aoConfirmar={(b, v, f, m, partes) => marcarPago(noCartao.id, noCartao.slug, b, v, f, m, partes)} aoFechar={() => setNoCartao(null)} />
      )}

      {/* Header: título (esquerda) + período e o "Novo lançamento" (direita) — FI7: só ele no topo. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
            {/* A3 da 50ª: com uma unidade filtrada, o título diz a unidade (como o dashboard, DB-04). */}
            {tituloDoFinanceiroDaRede({ umaUnidade, unidade: statDaUnidade?.name ?? null })}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', marginTop: 3 }}>
            {/* A14 da 37ª (UU-01): com uma unidade, sem o "1 unidade" (como o dashboard). */}
            {periodLabel}{statDaUnidade
              ? ` · ${statDaUnidade.name}`
              : umaUnidade ? '' : ` · ${branchStats.length} ${branchStats.length === 1 ? 'unidade' : 'unidades'}`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <SegSelect
            options={PERIOD_OPTIONS.map(o => ({ key: o.value, label: o.label }))}
            value={period}
            onSelect={(k) => navigate(k)}
            ariaLabel="Selecionar período"
          />
          {period === 'custom' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <input type="date" value={customF} max={customT || undefined} onChange={e => setCustomF(e.target.value)} className="field" style={{ width: 140, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }} />
              <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>até</span>
              <input type="date" value={customT} min={customF || undefined} onChange={e => setCustomT(e.target.value)} className="field" style={{ width: 140, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }} />
              <button type="button" className="btn-primary" style={{ fontSize: 'var(--text-sm-sz)', padding: '5px 12px' }} onClick={() => navigate('custom', customF, customT)}>
                Aplicar
              </button>
            </div>
          )}
          {/* Com o Financeiro em Ver, o botão aparecia e a recusa chegava em inglês (D7). */}
          {canWrite && <FinancialTransactionModal
            branches={branches.filter(b => b.ativa !== false)}
            trigger={
              <button type="button" className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginLeft: 8 }}>
                <Plus size={15} />
                Novo lançamento
              </button>
            }
          />}
        </div>
      </div>

      {/* FI1: as cinco perguntas de quem cuida do dinheiro. */}
      <AbasDoFinanceiro base={base} atual={aba} manter={manter} comComissoes={comComissoes} />

      {/* -- Resumo (FI2): o período — entrou, saiu, resultado — e, embaixo, o que vem pela frente. */}
      {aba === 'resumo' && <>
        {/* A37 da 12ª: o resultado do período numa linha (sem esticar os vizinhos do
            lucro líquido, que tem a conta embaixo) e o em aberto noutra. */}
        <div className="kpi-grid" style={{ gap: 14, alignItems: 'start' }} data-aba-do-financeiro="resumo">
          <KpiCard
            chave="receita"
            label={statDaUnidade ? `${NOMES_DO_RESUMO.receita} da unidade` : NOMES_DO_RESUMO.receita}
            value={fmtBRL(revenue)}
            delta={deltaRevenue}
            comparadoCom={comparadoCom}
            icon={<TrendingUp size={16} color={iconColor(true)} />}
            brand
          />
          {/* A24 da 10ª: o cartão é o CAIXA (com a compra de estoque e o pagamento das comissões). */}
          <KpiCard
            chave="despesas"
            label={statDaUnidade ? 'Despesas pagas da unidade (caixa)' : NOMES_DO_RESUMO.despesas}
            // A5 da 28ª: quanto do caixa fica fora do resultado, com o valor (lib/metrics).
            dica={<DespesasDoCaixa compraDeEstoque={daDespesa.compraDeEstoque} despesaDeComissoes={daDespesa.despesaDeComissoes} nomeDoLucro={NOMES_DO_RESUMO.lucro} />}
            value={fmtBRL(expenses)}
            delta={deltaExpenses}
            comparadoCom={comparadoCom}
            icon={<TrendingDown size={16} color="var(--brand)" />}
          />
          <KpiCard
            chave="resultado"
            label={NOMES_DO_RESUMO.lucro}
            value={fmtBRL(result)}
            dica={<ContaDoResultado receita={revenue} resultado={conta} despesasDoCaixa={expenses} aPagar={aPagar} />}
            icon={<Wallet size={16} color="var(--brand)" />}
          />
          <KpiCard
            chave="comissoes"
            label="Comissões"
            value={fmtBRL(commissions)}
            icon={<Users size={16} color="var(--brand)" />}
          />
        </div>

        {/* O que vem pela frente: o a receber e o a pagar, e o fluxo de caixa dos próximos meses. */}
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em', marginBottom: -12 }}>
          O que vem pela frente
        </p>
        <div className="rg-3" style={{ gap: 14, alignItems: 'start' }}>
          {cartaoAReceber(false)}
          {cartaoDaOperadora(false)}
          {cartaoAPagar(false)}
        </div>
        {/* r2-fin-04: o fluxo de caixa dos próximos meses (o da unidade filtrada, ou o do recorte). */}
        {fluxoDeCaixa && (
          <FluxoDeCaixa meses={filterBranch === 'all' ? fluxoDeCaixa.total : (fluxoDeCaixa.porUnidade[filterBranch] ?? [])} />
        )}

        {/* D11 da 39ª (FN-02): os mesmos cartões da unidade, com os números do recorte (a rede ou a unidade filtrada). */}
        {detalhesDoPeriodo && periodStart && (() => {
          const d = filterBranch === 'all' ? detalhesDoPeriodo.total : detalhesDoPeriodo.porUnidade[filterBranch]
          return d ? <DetalhesDoPeriodo serie={d.serie} period={period} periodStart={periodStart}
            composicao={d.composicao} receita={revenue} despesa={expenses} /> : null
        })()}

        {/* Por unidade — só com mais de uma unidade (D-19). */}
        {!umaUnidade && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>Por unidade</span>
            <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>{periodLabel}</span>
          </div>

          <div className="table-wrap">
          {/* Sete colunas nao cabem em 390px: no celular cada unidade vira um
              bloco de rotulo e valor, em vez de a tabela rolar dentro do card. */}
          <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {['Unidade', 'Receita', 'Despesas', 'Resultado', 'Comissões', 'Movim.', ''].map(h => (
                  <th key={h} style={{
                    padding: '10px 16px', textAlign: h === 'Unidade' ? 'left' : 'right',
                    fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)',
                    letterSpacing: '0.06em', textTransform: 'uppercase',
                    width: h === '' ? 80 : undefined,
                  }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedStats.map((b, i) => (
                <tr
                  key={b.id}
                  style={{
                    borderBottom: i < sortedStats.length - 1 ? '1px solid var(--hairline)' : 'none',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                  onMouseLeave={e => (e.currentTarget.style.background = '')}
                >
                  <td data-label="" style={{ padding: '13px 16px' }}>
                    <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{b.name}</span>
                  </td>
                  <td data-label="Receita" data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--success)' }}>
                    {fmtBRL(b.revenue)}
                  </td>
                  <td data-label="Despesas" data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
                    {fmtBRL(b.expenses)}
                  </td>
                  <td data-label="Resultado" data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 700, color: b.result >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                    {fmtBRL(b.result)}
                  </td>
                  <td data-label="Comissões" data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
                    {fmtBRL(b.commissions)}
                  </td>
                  <td data-label="Movim." data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>
                    {b.txCount}
                  </td>
                  <td data-label="" style={{ padding: '13px 16px', textAlign: 'right' }}>
                    {/* Recorta a própria tela, em vez de abrir o portal da
                        unidade: quem está na rede continua na rede. */}
                    <button
                      type="button"
                      onClick={() => verUnidade(b.id === filterBranch ? 'all' : b.id)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4,
                        fontSize: 'var(--text-2xs)', fontWeight: 700,
                        color: b.id === filterBranch ? 'var(--text-muted)' : 'var(--brand)',
                        background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                      }}
                    >
                      {b.id === filterBranch ? 'Ver a rede' : 'Ver'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {/* Totais */}
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--border)', background: 'var(--bg-app)' }}>
                <td style={{ padding: '13px 16px', fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total rede</td>
                <td style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--success)' }}>{fmtBRL(totalRevenue)}</td>
                <td style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text-muted)' }}>{fmtBRL(totalExpenses)}</td>
                <td style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: totalResult >= 0 ? 'var(--success)' : 'var(--danger)' }}>{fmtBRL(totalResult)}</td>
                <td style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text-muted)' }}>{fmtBRL(totalCommissions)}</td>
                <td style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text-faint)' }}>{totalMovimentacoes}</td>
                <td />
              </tr>
            </tfoot>
          </table>
          </div>{/* end table-wrap */}
        </div>
        )}
      </>}

      {/* -- A receber (FI3): das clientes (as atrasadas primeiro) e da operadora do cartão. */}
      {aba === 'a-receber' && <>
        <div className="rg-2" style={{ gap: 14, alignItems: 'start' }} data-aba-do-financeiro="a-receber">
          {cartaoAReceber(true)}
          {cartaoDaOperadora(true)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: -12 }}>
          <SegSelect
            ariaLabel="Quais a receber"
            value={soAsVencidas ? 'vencidas' : 'todas'}
            onSelect={k => startT(() => { router.push(daAba('a-receber', k === 'vencidas' ? { aberto: 'vencidas' } : {})) })}
            options={[{ key: 'todas', label: 'Todas' }, { key: 'vencidas', label: 'Só as vencidas' }]}
          />
        </div>
        {tabela('Das clientes', { rotulo: 'Sobre as contas a receber', texto: sobreAReceber })}
        {/* F2c: as parcelas que a operadora deposita, mês a mês. */}
        <ParcelasDaOperadora parcelas={parcelasVisiveis} podeMarcar={canWrite}
          unidades={umaUnidade ? undefined : Object.fromEntries(branches.map(b => [b.id, b.name]))} />
      </>}

      {/* -- A pagar (FI4): as despesas em aberto, a que vence primeiro no topo. */}
      {aba === 'a-pagar' && <>
        <div className="rg-3" style={{ gap: 14, alignItems: 'start' }} data-aba-do-financeiro="a-pagar">
          {cartaoAPagar(true)}
        </div>
        {tabela('Contas a pagar', { rotulo: 'Sobre as contas a pagar', texto: sobreAPagar })}
      </>}

      {/* -- Movimentações (FI5): o extrato do período, os CSVs e os avisos das taxas (CX6). */}
      {aba === 'movimentacoes' && <>
        {/* CX6: a venda sem taxa e as taxas estimadas do período (eram do Fechamento do dia). */}
        {taxasDoPeriodo && <AvisosDasTaxas dados={filterBranch === 'all' ? taxasDoPeriodo.total : taxasDoPeriodo.porUnidade[filterBranch]} quemCadastra={quemCadastraATaxa} />}
        <div data-aba-do-financeiro="movimentacoes">{tabela('Movimentações')}</div>
      </>}
    </div>
  )
}

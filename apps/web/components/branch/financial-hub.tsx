'use client'

import { NOMES_DO_RESUMO } from '@/lib/financeiro/nomes-do-resumo'
import { NotaDoDebito } from '@/components/shared/nota-do-debito'
import { useTransition, createContext, useContext } from 'react'
import type { PontoDaSerie } from '@/lib/financeiro/barras'
import { useFuso } from '@/components/shared/fuso'
import { dayKeyTZ } from '@/lib/datetime'
import { DetalhesDoPeriodo } from '@/components/shared/detalhes-do-periodo'
import type { ComposicaoFinanceira } from '@/lib/metrics'
import { anteriorComORelogio } from '@/lib/metrics/period'
import { useRouter } from 'next/navigation'
import {
  TrendingUp, TrendingDown, Wallet,
  Clock, BarChart2, Plus, ArrowUpRight, ArrowDownRight,
  CreditCard,
} from 'lucide-react'
import { FinancialTransactionModal }                        from './financial-transaction-modal'
import { FinancialTable, Transaction }                      from './financial-table'
import { SegSelect }                                        from '@/components/shared/seg-select'
import { iniciaisDoNome } from '@estetica-os/utils'
import { resultadoDoPeriodo, variacaoPercentual, type EstoqueNoResultado } from '@/lib/metrics/resultado'
import { totaisDasComissoes } from '@/lib/metrics/comissoes'
import { situacaoDoLancamento } from '@/lib/comissoes/extrato-texto'
import { ContaDoResultado } from '@/components/shared/conta-do-resultado'
import type { EmAberto } from '@/lib/metrics/queries'
import { NotaDoVencimento, DicaDoVencimento } from '@/components/shared/nota-do-vencimento'
import { Dica } from '@/components/shared/dica'
import { DEFINICOES } from '@/lib/metrics/definicoes'
import { intervaloEmOrdem } from '@/lib/metrics/period'
import { ParcelasDaOperadora, LinkDasParcelas } from '@/components/shared/parcelas-da-operadora'
import { AvisosDasTaxas, CsvDoFechamentoDoDia } from '@/components/shared/caixa-no-financeiro'
import type { TaxasDoPeriodo } from '@/lib/metrics/queries'
import type { AReceberDaOperadora, ParcelaDaOperadora } from '@/lib/metrics/operadora'
import { FluxoDeCaixa } from '@/components/shared/fluxo-de-caixa'
import type { AReceberVencido } from '@/lib/metrics/vencidas'
import type { MesDoFluxo } from '@/lib/metrics/fluxo-de-caixa'
import { AbasDoFinanceiro } from '@/components/shared/abas-do-financeiro'
import { linkDaAba, ROTULO_DO_A_RECEBER_DA_CLIENTE, ROTULO_DO_A_PAGAR, type AbaDoFinanceiro } from '@/lib/financeiro/abas'
import { DespesasDoCaixa } from '@/components/shared/despesas-do-caixa'
import { FiltroDeTags } from '@/components/shared/filtro-de-tags'
import { tagsParaAUrl } from '@/lib/tags/filtro-na-url'
import type { ConcluidosSemPagamento } from '@/lib/pdv/quem-deve'

// --- Types --------------------------------------------------------

interface CommissionEntry {
  id:               string
  professionalId:   string
  professionalName: string
  amount:           number
  isPaid:           boolean
  createdAt:        string
  /** LIBERACAO, AJUSTE ou ESTORNO: o estorno diz a situação do extrato (CF-14). */
  kind?:            string
}

/** O que `metrics_core` devolve e esta tela consome. */
interface TotaisDoPeriodo {
  revenueCash:           number
  revenuePending:        number
  expensesCash:          number
  serviceRevenue:        number
  appointmentsCompleted: number
  appointmentsCharged:   number
}

interface Props {
  /**
   * Receita, despesa e ticket do período — agregados no Postgres.
   *
   * Vinham de uma soma sobre `transactions` aqui dentro, e isso dava DOIS
   * problemas que só apareceriam com a clínica em uso: a lista chega filtrada
   * por `created_at` (uma parcela criada em agosto e paga em setembro cairia
   * no mês errado) e o ticket médio era `receita ÷ nº de lançamentos`, que é
   * outra definição da que o dashboard usa — `serviceRevenue ÷ atendimentos
   * concluídos`, do CLAUDE.md §13.1. Dois números com o mesmo rótulo em telas
   * vizinhas é o defeito que mais custa confiança.
   */
  totais:           TotaisDoPeriodo
  /** Formas de pagamento e categorias do período — de lib/metrics, não da lista. */
  composicao:       ComposicaoFinanceira
  totaisAnteriores: TotaisDoPeriodo
  /** Ticket médio do período: o pago pelas clientes ÷ as que pagaram (lib/metrics). Nulo = "—". */
  ticketMedio:      number | null
  /** As clientes que pagaram no período: a base do ticket, na dica (TM-02, D9 da 48ª). */
  clientesQuePagaram?: number
  /** A compra de estoque paga e o insumo consumido do período (o lucro desconta o insumo, não a compra). */
  estoqueNoResultado:         EstoqueNoResultado
  estoqueNoResultadoAnterior: EstoqueNoResultado
  /** D-14: todo o a receber em aberto, de qualquer vencimento (lib/metrics). */
  aReceberEmAberto: number
  /** A17 da 30ª: a parte do em aberto sem cliente (a sublocação), que a nota diz. */
  aReceberSemCliente?: number
  /** "Reforça", item 4: os atendimentos concluídos sem pagamento, separados dos lançamentos. */
  concluidosSemPagamento?: ConcluidosSemPagamento
  /** A10 da 45ª: o PDV da unidade, a quem recebe — o "Concluídos sem pagamento" leva à comanda. */
  pdvDosConcluidos?: string | null
  /** F2c: o cartão em N vezes que a operadora ainda deposita (não é dívida da cliente). */
  aReceberDaOperadora: AReceberDaOperadora
  /** As parcelas da operadora com vencimento no período. */
  parcelasDaOperadora: ParcelaDaOperadora[]
  /** r2-fin-04: o fluxo de caixa dos próximos meses da unidade. */
  fluxoDeCaixa?: MesDoFluxo[]
  branchId:         string
  branchName:       string
  slug:             string
  period:           string
  periodLabel:      string
  /** A7 da 54ª: com o que a variação compara, curto ("ontem até 02:30"), de `rotuloDoAnterior`. */
  comparadoCom?:    string | null
  /** PI-05: o período anterior INTEIRO, o lado do "vs" do A pagar (`rotuloDoAnteriorInteiro`). */
  comparadoComInteiro?: string | null
  /** A1 da 57ª (FU-04): o relógio em que o rótulo do anterior foi escrito. */
  fusoDoRecorte?:   string
  periodStart:      string
  customFrom?:      string
  customTo?:        string
  transactions:     Transaction[]
  /** D13 da 9ª: o A receber só com as VENCIDAS (`?aba=a-receber&aberto=vencidas`). */
  soAsVencidas?:    boolean
  /** A43 da 12ª: todo o a pagar em aberto da unidade, de qualquer vencimento. */
  aPagarEmAberto?:  number
  /** D13 da 9ª: o a receber da cliente que já venceu (getAReceberVencido). */
  vencidas?:        AReceberVencido
  /** A44 da 8ª: o nome do CSV das movimentações (o recorte da lista). */
  nomeDoCsv?:       string
  /** D2 da 82ª (PG-02): com a fidelidade da rede desligada, o CSV sai sem a coluna dos pontos. */
  fidelidadeLigada?: boolean
  /** A série de receita × despesa do período (metrics_series). */
  serie:            PontoDaSerie[]
  /** A despesa a pagar do período e do anterior (metrics_a_pagar). */
  /** A receber e a pagar do período, pelo vencimento, e o próximo vencimento (getEmAberto). */
  emAberto:         EmAberto
  /** O em aberto do período anterior INTEIRO (getEmAberto até `prevFullTo`): a base da variação. */
  emAbertoAnterior: EmAberto
  commissions:      CommissionEntry[]
  canReverse:       boolean
  canWrite:         boolean
  canPay:           boolean
  /** FI1: a aba aberta (Comissões é a página dela). */
  aba:              Exclude<AbaDoFinanceiro, 'comissoes'>
  /** O plano da rede tem comissões: a aba aparece. */
  comComissoes:     boolean
  /** CX6 (2026-11-14): as taxas estimadas e a venda sem taxa do período (eram do Fechamento do dia). */
  taxasDoPeriodo?:  TaxasDoPeriodo
  /** D6 da 34ª (MQ-10): quem cadastra a taxa, a quem não cadastra (nulo: a pessoa cadastra). */
  quemCadastraATaxa?: string[] | null
  /** O vocabulário da rede (lido no servidor): as opções do filtro de Tags das listas. */
  tagsDaRede?:      string[]
  /** As tags marcadas (`?tags=`): a lista já veio filtrada do servidor. */
  tags?:            string[]
}

// --- Helpers ------------------------------------------------------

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


// --- KPI Card -----------------------------------------------------

/** O rótulo do período com que os cartões comparam (A7 da 54ª), dado uma vez pelo hub. */
const ComparadoCom = createContext<string | null>(null)

function KpiCardFull({
  label, curr, prev, icon, iconBg, valueColor, invertDelta = false, format = fmtBRL, highlight = false, chave, nota, dica, rotuloDaDica, comparadoCom: comparadoComDoCartao,
}: {
  /** Com o que ESTE cartão compara, quando não é o período do hub (o A pagar, PI-05). */
  comparadoCom?: string | null
  /** `data-kpi`, para o teste achar o cartão. */
  chave?:        string
  /** A explicação do número: no "i" ao lado do rótulo, não na tela (2026-11-16). */
  dica?:         React.ReactNode
  /** O nome da dica, quando é a de um número do sistema ("Como o ticket médio é contado"). */
  rotuloDaDica?: string
  /** Uma linha a mais embaixo (o "pelo vencimento" e o próximo, no A receber/A pagar). */
  nota?:         React.ReactNode
  label:         string
  /** Nulo = sem base para o número ("—", C48 da F68: o ticket sem cliente que pagou). */
  curr:          number | null
  /** Sem a prop, o cartão não compara: é um saldo, ou o anterior não é carregado (PI-05). */
  prev?:         number
  icon:          React.ReactNode
  iconBg:        string
  valueColor?:   string
  invertDelta?:  boolean
  format?:       (v: number) => string
  highlight?:    boolean
}) {
  // A variação é a de lib/metrics (C46/C-17 da F68: o hub tinha a sua cópia).
  // Sem base (anterior = 0, ou o número nulo), "sem dados anteriores" — nunca "▲ 100%".
  const compara = prev !== undefined
  const v = curr === null || !compara ? null : variacaoPercentual(curr, prev)
  const doHub = useContext(ComparadoCom)
  const comparadoCom = comparadoComDoCartao ?? doHub
  const d = { pct: v?.pct ?? 0, up: v?.up ?? true, neutral: v === null }
  const isGood = invertDelta ? !d.up : d.up

  const hl = highlight
  const cardBg     = hl ? 'var(--brand)'           : undefined
  const labelColor = hl ? 'rgba(255,255,255,0.65)'  : 'var(--text-muted)'
  const valColor   = hl ? 'var(--surface)'                    : (valueColor ?? 'var(--text)')
  const iconBgFin  = hl ? 'rgba(255,255,255,0.18)'  : iconBg
  const deltaGood  = hl ? 'var(--surface)'                    : (isGood ? 'var(--success)' : 'var(--danger)')
  const deltaBad   = hl ? 'rgba(255,255,255,0.65)'  : (isGood ? 'var(--success)' : 'var(--danger)')
  const deltaColor = isGood ? deltaGood : deltaBad
  const mutedColor = hl ? 'rgba(255,255,255,0.5)'   : 'var(--text-faint)'

  return (
    <div className="card" data-kpi={chave} style={{
      padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8,
      background: cardBg,
      boxShadow: hl ? '0 4px 16px rgba(195,77,107,0.35)' : undefined,
      border: hl ? 'none' : undefined,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <p style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-overline)', fontWeight: 700, color: labelColor, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
          <span>{label}</span>{dica && <Dica rotulo={rotuloDaDica ?? `Sobre ${label.toLowerCase()}`}>{dica}</Dica>}
        </p>
        <div style={{
          width: 26, height: 26, borderRadius: 7, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: iconBgFin,
        }}>
          {icon}
        </div>
      </div>
      {/* A25 da 10ª: o valor numa linha só — o "-" do negativo ficava sozinho em cima. */}
      <p data-valor-do-kpi style={{ fontSize: 'clamp(18px, 5vw, 24px)', fontWeight: 800, letterSpacing: '-0.025em', color: valColor, lineHeight: 1, whiteSpace: 'nowrap' }}>
        {curr === null ? '—' : format(curr)}
      </p>
      {!compara ? null : !d.neutral ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          {d.up
            ? <ArrowUpRight   size={10} style={{ color: deltaColor }} />
            : <ArrowDownRight size={10} style={{ color: deltaColor }} />}
          <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: deltaColor }}>
            {d.pct.toFixed(1).replace('.', ',')}%
          </span>
          <span style={{ fontSize: 'var(--text-overline)', color: mutedColor }}>vs {comparadoCom ?? 'anterior'}</span>
        </div>
      ) : (
        <span style={{ fontSize: 'var(--text-overline)', color: mutedColor }}>sem dados anteriores{comparadoCom ? ` (${comparadoCom})` : ''}</span>
      )}
      {nota && <div style={{ fontSize: 'var(--text-overline)', color: hl ? 'var(--on-brand)' : 'var(--text-muted)', opacity: hl ? 0.85 : 1, lineHeight: 1.4 }}>{nota}</div>}
    </div>
  )
}

// --- Commissions Card ---------------------------------------------

const chipDaComissao = (pago: boolean) => ({
  fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 5px', borderRadius: 99, whiteSpace: 'nowrap' as const,
  background: pago ? 'var(--success-bg)' : 'var(--warning-soft)',
  color:      pago ? 'var(--success)' : 'var(--warning)',
  border:     `1px solid ${pago ? 'var(--success-border)' : 'var(--warning-border)'}`,
})

function CommissionsCard({ entries }: { entries: CommissionEntry[] }) {
  const fuso = useFuso()
  // Os totais e os grupos por profissional (na ordem do banco) vêm de lib/metrics (C46/C-17).
  const totais = totaisDasComissoes(entries)
  const totalComm = totais.total
  const totalPaid = totais.pago
  const groups = totais.porProfissional.map(g => ({ id: g.id, name: g.name, total: g.total, items: g.itens }))

  return (
    <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Header */}
      <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em', marginBottom: 4 }}>
        Comissões
      </p>
      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginBottom: 14 }}>
        {groups.length} {groups.length === 1 ? 'profissional' : 'profissionais'} · {entries.length} lançamentos
      </p>

      {/* Total */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--hairline)' }}>
        <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)' }}>TOTAL</span>
        <div style={{ textAlign: 'right' }}>
          <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--brand)' }}>
            {fmtBRL(totalComm)}
          </span>
          {totalPaid > 0 && totalPaid < totalComm && (
            <p style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)', marginTop: 1 }}>
              {fmtBRL(totalPaid)} pago
            </p>
          )}
        </div>
      </div>

      {/* Lista por profissional */}
      {entries.length === 0 ? (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', textAlign: 'center', padding: '12px 0' }}>
          Sem comissões no período
        </p>
      ) : (
        <div style={{ overflowY: 'auto', flex: 1, maxHeight: 280 }}>
          {groups.map((group, gi) => {
            const groupTotal = group.total
            const initials   = iniciaisDoNome(group.name)
            return (
              <div key={group.id} style={{ marginBottom: gi < groups.length - 1 ? 12 : 0 }}>
                {/* Profissional header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                  <div style={{
                    width: 22, height: 22, borderRadius: 99, flexShrink: 0,
                    background: 'var(--brand-soft)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 'var(--text-overline)', fontWeight: 800, color: 'var(--brand)',
                  }}>
                    {initials}
                  </div>
                  <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {group.name}
                  </span>
                  <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text)', flexShrink: 0 }}>
                    {fmtBRL(groupTotal)}
                  </span>
                </div>

                {/* Itens do profissional */}
                <div style={{ paddingLeft: 29, display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {group.items.map((item, ii) => (
                    <div key={item.id} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '5px 0',
                      borderBottom: ii < group.items.length - 1 ? '1px solid var(--hairline)' : 'none',
                    }}>
                      <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                        {new Date(item.createdAt).toLocaleDateString('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit' })}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text)' }}>
                          {fmtBRL(item.amount)}
                        </span>
                        {/* A1 da 53ª (CF-14): o estorno não é pago nem a pagar — "A descontar" / "Descontada", como no extrato. */}
                        {item.kind === 'ESTORNO' ? (
                          <span style={chipDaComissao(item.isPaid)}>
                            {situacaoDoLancamento({ kind: 'ESTORNO', status: item.isPaid ? 'PAID' : 'OPEN' })}
                          </span>
                        ) : (
                          <span style={chipDaComissao(item.isPaid)}>
                            {item.isPaid ? 'Paga' : 'A pagar'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// --- Main Hub -----------------------------------------------------

export function FinancialHub({
  totais, totaisAnteriores, ticketMedio, clientesQuePagaram = 0, estoqueNoResultado, estoqueNoResultadoAnterior, aReceberEmAberto, aReceberSemCliente, concluidosSemPagamento, pdvDosConcluidos = null, aReceberDaOperadora, parcelasDaOperadora, fluxoDeCaixa, composicao,
  branchId, branchName, slug,
  period, periodLabel, comparadoCom = null, comparadoComInteiro = null, fusoDoRecorte, periodStart,
  customFrom, customTo,
  transactions, soAsVencidas = false, aPagarEmAberto = 0, vencidas, nomeDoCsv, fidelidadeLigada = true, serie, emAberto, emAbertoAnterior,
  commissions,
  canReverse,
  canWrite,
  canPay,
  taxasDoPeriodo,
  quemCadastraATaxa = null,
  aba,
  comComissoes,
  tagsDaRede = [],
  tags = [],
}: Props) {
  const router              = useRouter()
  const [, startTransition] = useTransition()
  const fusoDaTela          = useFuso()

  // O período muda e a aba fica (FI1).
  function navigatePeriod(p: string, from?: string, to?: string) {
    const q = new URLSearchParams()
    if (aba !== 'resumo') q.set('aba', aba)
    if (aba === 'a-receber' && soAsVencidas) q.set('aberto', 'vencidas')
    q.set('period', p)
    // A8 da 54ª: o "até" antes do "de" vale do menor para o maior (era R$ 0,00).
    const [de, ate] = intervaloEmOrdem(from, to)
    if (p === 'custom' && de) q.set('from', de)
    if (p === 'custom' && ate) q.set('to', ate)
    // As Tags ficam (CLAUDE.md §1): o filtro da lista não some ao trocar o período.
    if (tags.length) q.set('tags', tagsParaAUrl(tags))
    startTransition(() => { router.push(`?${q.toString()}`) })
  }

  // -- KPIs ------------------------------------------------------
  // Estorno sai dos DOIS lados (a "Estornada" e a contra-transação "Estorno"):
  // a regra mora no banco, nas métricas de onde vêm todos os números abaixo.

  // Nada disto é somado aqui: vem de `metrics_core`, a mesma conta que o
  // dashboard e os relatórios usam. O que a tela fazia à mão tinha a regra de
  // estorno certa, mas media sobre a LISTA — filtrada por `created_at` — e
  // chamava de "ticket médio" uma divisão diferente da canônica.
  const income         = totais.revenueCash
  const expense        = totais.expensesCash
  // Pelo vencimento, até o FIM do período (getEmAberto): ia só até agora.
  const pendingIncome  = emAberto.aReceber
  const prevIncome     = totaisAnteriores.revenueCash
  const prevExpense    = totaisAnteriores.expensesCash

  // Ticket médio, na definição do §13.1: a média de quanto cada CLIENTE gasta
  // — o pago pelas clientes ÷ as que pagaram (2026-10-29), contado no banco e
  // dividido em lib/metrics. Antes era receita ÷ nº de lançamentos, que sobe
  // quando alguém paga em duas parcelas e desce quando paga numa.
  // Nulo = nenhuma cliente pagou: "—", não R$ 0,00 (C48 da F68).
  const avgTicket = ticketMedio

  // A despesa a pagar vem do banco (metrics_a_pagar): era somada na lista.
  const pendingExpense     = emAberto.aPagar
  const prevPendingExpense = emAbertoAnterior.aPagar

  // O lucro do período vem de lib/metrics (resultadoDoPeriodo), como nos
  // Relatórios: desconta o insumo consumido; a compra de estoque fica nas
  // despesas (o caixa) e fora do lucro (2026-10-29).
  const resultado = resultadoDoPeriodo({ ...totais, ...estoqueNoResultado })
  const saldo     = resultado.lucro
  const prevSaldo = resultadoDoPeriodo({ ...totaisAnteriores, ...estoqueNoResultadoAnterior }).lucro

  // FI1: o link de cada aba guarda o período; a mudança de período guarda a aba.
  const base = `/${slug}/financeiro`
  const manter = { period, from: period === 'custom' ? customFrom : undefined, to: period === 'custom' ? customTo : undefined, tags: tags.length ? tagsParaAUrl(tags) : undefined }
  const daAba = (a: AbaDoFinanceiro, extra: Record<string, string> = {}) => linkDaAba(base, a, manter, extra)
  const cartaoAReceber = (naAba: boolean) => (
    <KpiCardFull
      chave="a-receber"
      // A17 da 23ª: o número grande é o em aberto; o que vence no período vai na nota (sem comparação: é um saldo).
      nota={<NotaDoVencimento noTopoOEmAberto valor={pendingIncome} venceNoPeriodo={emAberto.aReceberVence} semVencimento={emAberto.aReceberSemVencimento} proximo={emAberto.proximoAReceber} emAbertoTotal={aReceberEmAberto} semCliente={aReceberSemCliente} concluidosSemPagamento={concluidosSemPagamento} pdvDosConcluidos={pdvDosConcluidos}
        hrefDaBaixa={naAba ? undefined : daAba('a-receber')} podeDarBaixa={canPay}
        vencidas={vencidas} hrefDasVencidas={naAba && soAsVencidas ? undefined : daAba('a-receber', { aberto: 'vencidas' })} />}
      dica={<DicaDoVencimento noTopoOEmAberto valor={pendingIncome} emAbertoTotal={aReceberEmAberto} concluidos={(concluidosSemPagamento?.n ?? 0) > 0} semCliente={(aReceberSemCliente ?? 0) > 0} />}
      label={ROTULO_DO_A_RECEBER_DA_CLIENTE}
      curr={aReceberEmAberto}
      icon={<Clock size={13} style={{ color: 'var(--success)' }} />}
      iconBg="var(--success-bg)"
      valueColor={aReceberEmAberto > 0 ? 'var(--success)' : 'var(--text)'}
    />
  )
  // F2c: o que a OPERADORA ainda deposita do cartão em N vezes — a cliente já
  // pagou tudo; não é dívida dela (lib/metrics/operadora).
  const cartaoDaOperadora = (naAba: boolean) => (
    <KpiCardFull
      // A27 da 24ª: o número grande é o em aberto, como o "A receber" da cliente (A17 da 23ª).
      chave="a-receber-operadora"
      nota={<>
        <NotaDoVencimento noTopoOEmAberto valor={aReceberDaOperadora.aReceber} proximo={aReceberDaOperadora.proximo} emAbertoTotal={aReceberDaOperadora.emAberto} />
        {/* D3: o cartão leva à lista das parcelas (no A receber). */}
        <LinkDasParcelas temParcelas={parcelasDaOperadora.length > 0} href={naAba ? undefined : daAba('a-receber')} />
      </>}
      dica={<>
        <DicaDoVencimento noTopoOEmAberto valor={aReceberDaOperadora.aReceber} emAbertoTotal={aReceberDaOperadora.emAberto}
          bruto={{ periodo: aReceberDaOperadora.aReceberBruto, emAberto: aReceberDaOperadora.emAbertoBruto }} />
        {/* A38 da 11ª: o débito conta como recebido no dia. */}
        <NotaDoDebito debito={composicao.formas.find(f => f.chave === 'DEBIT_CARD')?.valor ?? 0} />
      </>}
      label="A receber da operadora"
      curr={aReceberDaOperadora.emAberto}
      icon={<CreditCard size={13} style={{ color: 'var(--success)' }} />}
      iconBg="var(--success-bg)"
      valueColor={aReceberDaOperadora.emAberto > 0 ? 'var(--success)' : 'var(--text)'}
    />
  )
  const cartaoAPagar = (naAba: boolean) => (
    <KpiCardFull
      chave="a-pagar"
      nota={<NotaDoVencimento valor={pendingExpense} proximo={emAberto.proximoAPagar} emAbertoTotal={aPagarEmAberto} despesa podeDarBaixa={canPay}
        hrefDaBaixa={naAba ? undefined : daAba('a-pagar')} />}
      dica={<DicaDoVencimento valor={pendingExpense} emAbertoTotal={aPagarEmAberto} />}
      label={ROTULO_DO_A_PAGAR}
      curr={pendingExpense} prev={prevPendingExpense}
      comparadoCom={anteriorComORelogio(comparadoComInteiro, fusoDoRecorte ?? fusoDaTela)}
      icon={<Clock size={13} style={{ color: 'var(--warning)' }} />}
      iconBg="var(--warning-soft)"
      valueColor={pendingExpense > 0 ? 'var(--warning)' : 'var(--text)'}
      invertDelta
    />
  )
  // A42 da 12ª: quem só vê o financeiro não tem o "Pagar" na linha.
  // A2 da 16ª: a frase cita o botão que a linha mostra — "Receber" na conta a receber, "Pagar" na conta a pagar.
  const fraseDaBaixa = canPay ? 'Para dar baixa, use “Pagar” na linha.' : 'Dar baixa é de quem tem o PDV ou o Financeiro em Gerenciar.'
  const fraseDoReceber = canPay ? 'Para receber, use “Receber” na linha.' : 'Receber é de quem tem o PDV ou o Financeiro em Gerenciar.'
  const tabela = (ordemInicial: 'asc' | 'desc') => (
    <FinancialTable
      nomeDoCsv={nomeDoCsv}
      fidelidadeLigada={fidelidadeLigada}
      transactions={transactions}
      branchId={branchId}
      slug={slug}
      canReverse={canReverse}
      canPay={canPay}
      podeRemarcar={canWrite}
      podeLancar={canWrite}
      ordemInicial={ordemInicial}
      // As Tags (CLAUDE.md §1), ao lado dos filtros fixos da lista.
      filtroDeTags={<FiltroDeTags tagsDaRede={tagsDaRede} escolhidas={tags}
        sobre="Só os lançamentos das clientes com TODAS as tags marcadas; o que não tem cliente (a despesa, o fornecedor) sai. Os cartões acima não mudam com a tag." />}
    />
  )
  const tituloDeSecao: React.CSSProperties = { fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }

  return (
    <ComparadoCom.Provider value={anteriorComORelogio(comparadoCom, fusoDoRecorte ?? fusoDaTela)}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Header: título (esquerda) + período e o "Novo lançamento" (direita) — FI7: só ele no topo. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
            Financeiro
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>
            {branchName} · {periodLabel}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <SegSelect
            options={PERIOD_OPTIONS.map(o => ({ key: o.value, label: o.label }))}
            value={period}
            onSelect={(k) => navigatePeriod(k)}
            ariaLabel="Selecionar período"
          />
          {period === 'custom' && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="date"
                key={`de-${customFrom ?? ''}`}
                defaultValue={customFrom}
                max={customTo}
                onChange={e => navigatePeriod('custom', e.target.value, customTo ?? dayKeyTZ(new Date(), fusoDaTela))}
                className="field"
                style={{ width: 140, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }}
              />
              <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>até</span>
              <input
                type="date"
                key={`ate-${customTo ?? ''}`}
                defaultValue={customTo}
                min={customFrom}
                onChange={e => navigatePeriod('custom', customFrom ?? dayKeyTZ(new Date(), fusoDaTela), e.target.value)}
                className="field"
                style={{ width: 140, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }}
              />
            </div>
          )}
          {canWrite && (
            <FinancialTransactionModal
              branchId={branchId}
              slug={slug}
              trigger={<button type="button" className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Plus size={15} />Novo lançamento</button>}
            />
          )}
        </div>
      </div>

      {/* FI1: as cinco perguntas de quem cuida do dinheiro. */}
      <AbasDoFinanceiro base={base} atual={aba} manter={manter} comComissoes={comComissoes} />

      {/* -- Resumo (FI2): o período — entrou, saiu, resultado — e, embaixo, o que vem pela frente. */}
      {aba === 'resumo' && <>
        <div className="kpi-grid-auto" data-aba-do-financeiro="resumo">
          <KpiCardFull
            chave="lucro"
            label={NOMES_DO_RESUMO.lucro}
            curr={saldo} prev={prevSaldo}
            // D8 da 8ª: a conta do resultado — na dica (2026-11-16).
            dica={<ContaDoResultado receita={income} resultado={resultado} despesasDoCaixa={expense} aPagar={pendingExpense} />}
            icon={<Wallet size={13} style={{ color: 'var(--on-brand)' }} />}
            iconBg="rgba(255,255,255,0.18)"
            highlight
          />
          <KpiCardFull
            chave="receita"
            label={NOMES_DO_RESUMO.receita}
            curr={income} prev={prevIncome}
            icon={<TrendingUp size={13} style={{ color: 'var(--success)' }} />}
            iconBg="var(--success-bg)"
            valueColor="var(--success)"
          />
          {/* A24 da 10ª: o cartão é o CAIXA — com a compra de estoque e o pagamento
              das comissões, que ficam fora do lucro. */}
          <KpiCardFull
            chave="despesas"
            label={NOMES_DO_RESUMO.despesas}
            // A5 da 28ª: quanto do caixa fica fora do lucro, com o valor (lib/metrics).
            dica={<DespesasDoCaixa compraDeEstoque={estoqueNoResultado.compraDeEstoque} despesaDeComissoes={estoqueNoResultado.despesaDeComissoes ?? 0} nomeDoLucro={NOMES_DO_RESUMO.lucro} />}
            curr={expense} prev={prevExpense}
            icon={<TrendingDown size={13} style={{ color: 'var(--danger)' }} />}
            iconBg="var(--danger-soft)"
            valueColor="var(--danger)"
            invertDelta
          />
          {/* O ticket médio do §13.1, o mesmo que a rede mostra. */}
          <KpiCardFull
            label="Ticket médio"
            curr={avgTicket}
            // D9 da 48ª (TM-02): a mesma dica das outras telas, com a conta.
            rotuloDaDica={DEFINICOES.ticket.rotulo}
            dica={<>{DEFINICOES.ticket.texto}{' '}<span data-conta-do-ticket>{`Pago pelas clientes ÷ ${clientesQuePagaram} ${clientesQuePagaram === 1 ? 'cliente que pagou' : 'clientes que pagaram'}.`}</span></>}
            icon={<BarChart2 size={13} style={{ color: 'var(--info)' }} />}
            iconBg="var(--info-soft)"
            valueColor="var(--info)"
          />
        </div>

        {/* O que vem pela frente: o a receber e o a pagar, e o fluxo de caixa dos próximos meses. */}
        <p style={{ ...tituloDeSecao, marginBottom: -8 }}>O que vem pela frente</p>
        <div className="rg-3" style={{ gap: 14, alignItems: 'start' }}>
          {cartaoAReceber(false)}
          {cartaoDaOperadora(false)}
          {cartaoAPagar(false)}
        </div>
        {/* r2-fin-04: o fluxo de caixa dos próximos meses. */}
        {fluxoDeCaixa && <FluxoDeCaixa meses={fluxoDeCaixa} />}

        {/* Os detalhes do período: os mesmos cartões da rede (D11 da 39ª, FN-02). */}
        <DetalhesDoPeriodo serie={serie} period={period} periodStart={periodStart}
          composicao={composicao} receita={income} despesa={expense}
          comissoes={<CommissionsCard entries={commissions} />} />
      </>}

      {/* -- A receber (FI3): das clientes (as atrasadas primeiro) e da operadora do cartão. */}
      {aba === 'a-receber' && <>
        <div className="rg-2" style={{ gap: 14, alignItems: 'start' }} data-aba-do-financeiro="a-receber">
          {cartaoAReceber(true)}
          {cartaoDaOperadora(true)}
        </div>
        <div id="lancamentos" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            {/* O que a lista mostra e quem recebe: na dica do título (2026-11-16 — era uma faixa azul fixa). */}
            <p style={{ ...tituloDeSecao, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Das clientes</span>
              <Dica rotulo="Sobre as contas a receber">
                <span data-so-o-em-aberto>
                  {soAsVencidas
                    ? 'Só as vencidas: as contas a receber em aberto com o vencimento antes de hoje, de qualquer mês.'
                    : 'Todas as contas a receber em aberto, de qualquer vencimento: as atrasadas primeiro, e as parcelas do crediário também.'}{' '}
                  {fraseDoReceber}
                </span>
              </Dica>
            </p>
            <SegSelect
              ariaLabel="Quais a receber"
              value={soAsVencidas ? 'vencidas' : 'todas'}
              onSelect={k => startTransition(() => { router.push(daAba('a-receber', k === 'vencidas' ? { aberto: 'vencidas' } : {})) })}
              options={[{ key: 'todas', label: 'Todas' }, { key: 'vencidas', label: 'Só as vencidas' }]}
            />
          </div>
          {tabela('asc')}
        </div>
        {/* F2c: as parcelas que a operadora deposita, mês a mês. */}
        <ParcelasDaOperadora parcelas={parcelasDaOperadora} podeMarcar={canWrite} slug={slug} />
      </>}

      {/* -- A pagar (FI4): as despesas em aberto, a que vence primeiro no topo. */}
      {aba === 'a-pagar' && <>
        <div className="rg-3" style={{ gap: 14, alignItems: 'start' }} data-aba-do-financeiro="a-pagar">
          {cartaoAPagar(true)}
        </div>
        <div id="lancamentos" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ ...tituloDeSecao, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>Contas a pagar</span>
            <Dica rotulo="Sobre as contas a pagar">
              <span data-so-o-em-aberto>
                Todas as contas a pagar em aberto, de qualquer vencimento — a que vence primeiro no topo.{' '}
                {fraseDaBaixa}
              </span>
            </Dica>
          </p>
          {tabela('asc')}
        </div>
      </>}

      {/* -- Movimentações (FI5): o extrato do período, os CSVs e os avisos das taxas (CX6). */}
      {aba === 'movimentacoes' && <>
        {/* CX6: a venda sem taxa e as taxas estimadas do período (eram do Fechamento do dia). */}
        <AvisosDasTaxas dados={taxasDoPeriodo} quemCadastra={quemCadastraATaxa} />
        <div id="lancamentos" data-aba-do-financeiro="movimentacoes">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <p style={tituloDeSecao}>Lançamentos</p>
            {/* CX6: a planilha do Fechamento do dia (era o "Exportar CSV" do Fechamento). */}
            <CsvDoFechamentoDoDia unidades={[{ id: branchId, name: branchName }]} unidadeInicial={branchId} />
          </div>
          {tabela('desc')}
        </div>
      </>}
    </div>
    </ComparadoCom.Provider>
  )
}

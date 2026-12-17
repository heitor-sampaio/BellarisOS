'use client'

import { useState, useMemo, useTransition } from 'react'
import {
  Search, X, TrendingUp, TrendingDown, CheckCircle2,
  RotateCcw, ChevronUp, ChevronDown, XCircle, FileText, Download,
} from 'lucide-react'
import { markTransactionPaid, reverseTransaction } from '@/actions/financial'
import { ReceberNoCartao } from '@/components/shared/receber-no-cartao'
import type { ParteDaBaixa } from '@/lib/financeiro/baixa-em-formas'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { SegSelect } from '@/components/shared/seg-select'
import { ConfirmarEstorno } from '@/components/shared/confirmar-estorno'
import type { PagamentoDoUsado } from '@/lib/financeiro/pagamento-do-usado'
import { DevolverParteDaVenda } from '@/components/shared/devolver-parte-da-venda'
import { EstornarVendaDeCredito } from '@/components/shared/estornar-venda-de-credito'
import { SituacaoDoEmAberto } from '@/components/shared/situacao-do-em-aberto'
import { PagarDespesa } from '@/components/shared/pagar-despesa'
import { RemarcarVencimento, VencimentoRemarcado, type RemarcacaoDoVencimento } from '@/components/shared/remarcar-vencimento'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { diaSemHora, emAbertoSemVencimento, SEM_VENCIMENTO } from '@/lib/financeiro/vencimentos'
import { resultadoDaLista } from '@/lib/metrics/resultado'
import { CaixaDaLista } from '@/components/shared/caixa-da-lista'
import { csvDosLancamentos, linhaDoLancamento, baixarCsv } from '@/lib/financeiro/csv-dos-lancamentos'
import { juntarAsFormasDaParcela, formasDaParcelaEmTexto, posicaoNaParcela } from '@/lib/financeiro/formas-da-parcela'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { vazioDaListaDoFinanceiro } from '@/lib/financeiro/vazio-da-lista'
import { contaCancelada, caiuSemPagamento } from '@/lib/financeiro/conta-a-pagar-cancelada'
import { BandeiraDoRecebimento } from '@/components/shared/bandeira-do-recebimento'
import { CancelarContaAPagar } from '@/components/shared/cancelar-conta-a-pagar'
import { textoDaTaxaDoLancamento } from '@/lib/financeiro/taxa-do-lancamento'

export interface Transaction {
  id:             string
  type:           'INCOME' | 'EXPENSE'
  category:       string
  description:    string
  amount:         number
  payment_method: string | null
  /** Crédito em N vezes, pago na hora (A33: a lista dizia só "Crédito"). */
  cartao_vezes?:  number | null
  /** A18 da 14ª: o nome da maquininha do cartão (só com mais de uma na rede). */
  maquininha_nome?: string | null
  is_paid:        boolean
  paid_at:        string | null
  due_date:       string | null
  notes:          string | null
  /** Por que foi estornado (A36): na original e no estorno. */
  estorno_motivo?: string | null
  /** O desconto e o motivo, embaixo do valor (fin-01): "Desconto R$ 20,00 · cliente antiga". */
  desconto_texto?: string | null
  /** A36 da 11ª: "Pago R$ 1.100,00 · R$ 990,00 estornados" (o estorno parcial). */
  estorno_parcial_texto?: string | null
  /** R69: o valor da linha — o de antes do estorno parcial (o estorno é a outra linha). */
  valor_na_lista?: number | null
  /** A37 da 11ª: o uso do crédito na clínica não é receita. */
  uso_de_credito_texto?: string | null
  created_at:     string
  appointment_id: string | null
  /** Da venda de produto: o estorno é da venda e pergunta se o produto voltou (H2). */
  product_sale_id?: string | null
  /** Da venda de crédito na clínica (decisão 1 da 9ª): o estorno é da venda e devolve o saldo não usado. */
  credito_vendido_id?: string | null
  /** A parcela do crediário (limite da 21ª: as formas da mesma parcela numa linha). */
  parcela_numero?: number | null
  parcela_total?:  number | null
  /** O pago, no dia do pagamento; o em aberto, no vencimento (ou na criação). */
  data_de_referencia?: string | null
  /** D13 da 9ª: em aberto com o vencimento antes de hoje (decidido no servidor). */
  vencida?:       boolean
  /** A37 da 9ª: as remarcações do vencimento. */
  vencimentos_anteriores?: RemarcacaoDoVencimento[] | null
  /** De quem é o lançamento (2026-10-21). */
  cliente?: { name: string } | null
  /** A23 da 10ª: o pagamento de R$ 0, todo com o voucher ou os pontos ("Pago com pontos: R$ 180,00"). */
  pago_sem_dinheiro?: string | null
  /** A3 da 43ª (CF-17): a despesa paga de um fechamento de comissões vivo — estorna-se pelo fechamento. */
  do_fechamento_das_comissoes?: boolean
  /** PD-03: o pago com pontos/voucher embaixo da forma, também com dinheiro junto. */
  pago_com_fidelidade?: string | null
  /** A31 da 10ª: a taxa da maquininha e o líquido da receita paga (do banco), o fornecedor e a nota — para o CSV. */
  taxa?:        number | null
  liquido?:     number | null
  /** D9 e A45 da 12ª: o que ele conta no caixa, com o sinal (do banco; nulo = não conta). */
  no_caixa?:    number | null
  fornecedor?:  string | null
  nota_fiscal?: string | null
  /** R49 (o Heitor, 28/11): a bandeira do cartão e se ela ainda se informa (nenhuma parcela da operadora paga). */
  cartao_bandeira?:   string | null
  bandeira_editavel?: boolean
}

interface Props {
  transactions: Transaction[]
  branchId:     string
  slug:         string
  canReverse:   boolean
  canPay:       boolean
  /** A37 da 9ª: remarca o vencimento (o Financeiro em Gerenciar). */
  podeRemarcar?: boolean
  /** A44 da 8ª: o nome do CSV das movimentações (o recorte da tela). */
  nomeDoCsv?:   string
  /**
   * A ordem ao abrir (FI3/FI4): o A receber e o A pagar abrem pelo vencimento
   * mais antigo — as atrasadas primeiro; as Movimentações, pelo mais recente.
   */
  ordemInicial?: 'asc' | 'desc'
  /** O filtro de Tags (`FiltroDeTags`): a lista já chega filtrada do servidor (`?tags=`). */
  filtroDeTags?: React.ReactNode
  /** A12 da 27ª: tem o "Novo lançamento" (o Financeiro em Gerenciar) — a lista vazia só sugere lançar a ele. */
  podeLancar?:  boolean
  /** D2 da 82ª (PG-02): com a fidelidade da rede desligada, o CSV sai sem a coluna dos pontos. */
  fidelidadeLigada?: boolean
}

const PM_COLORS: Record<string, { bg: string; color: string }> = {
  CASH:            { bg: 'var(--success-bg)', color: 'var(--success)' },
  PIX:             { bg: 'var(--info-soft)', color: 'var(--info)' },
  DEBIT_CARD:      { bg: 'var(--surface)', color: 'var(--cat-4)' },
  CREDIT_CARD:     { bg: 'var(--cat-5-soft)', color: 'var(--cat-5)' },
  INTERNAL_CREDIT: { bg: 'var(--brand-soft)', color: 'var(--brand)' },
}

function fmtBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}
function fmtDatetime(iso: string, fuso = 'America/Sao_Paulo') {
  // A24 da 32ª: o pago só com a data mostra só a data — a hora da âncora (meio-dia de Brasília) ninguém registrou.
  const dia = diaSemHora(iso)
  if (dia) return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: fuso, day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit',
  })
}

type FilterType = 'all' | 'INCOME' | 'EXPENSE'
type SortDir    = 'asc' | 'desc'

export function FinancialTable({ transactions, slug, canReverse, canPay, podeRemarcar = false, nomeDoCsv = 'lancamentos.csv', ordemInicial = 'desc', filtroDeTags, podeLancar = false, fidelidadeLigada = true }: Props) {
  const fuso = useFuso()
  const [search,     setSearch]     = useState('')
  const [filterType, setFilterType] = useState<FilterType>('all')
  const [filterPaid, setFilterPaid] = useState<'all' | 'paid' | 'pending' | 'overdue'>('all')
  const [sortDir,    setSortDir]    = useState<SortDir>(ordemInicial)

  const router        = useRouter()
  const [estornando, startTx] = useTransition()
  // O lançamento esperando a confirmação do estorno. Era um clique só, sem
  // volta (simulação de um dia de clínica, 2026-10-20).
  const [aEstornar, setAEstornar] = useState<{ id: string; descricao: string; valor: number; vendaDeProduto?: boolean; cancelarVenda?: boolean; doAtendimento?: boolean; pagoSemDinheiro?: string | null } | null>(null)

  // As actions devolvem `{ error }` quando não conseguem — descartar isso
  // fazia a tela recarregar e mostrar a linha igual, que é o mesmo que a
  // pessoa veria se a operação simplesmente não tivesse efeito ainda.
  // r3-f13-01: no cartão, a baixa pergunta a bandeira antes (opcional).
  // D6: a receita SEM meio (a parcela do crediário) pergunta a forma na mesma janela.
  // A34 da 8ª: a devolução de PARTE da venda de produto (a janela do estorno a oferece).
  const [aDevolverParte, setADevolverParte] = useState<string | null>(null)
  // Decisão 1 da 9ª: o estorno da venda de crédito na clínica (volta o saldo não usado).
  const [creditoAEstornar, setCreditoAEstornar] = useState<{ id: string; descricao: string } | null>(null)
  const [noCartao, setNoCartao] = useState<{ id: string; descricao: string; metodo: string | null; valor: number; cliente: string | null } | null>(null)
  // A15 da 9ª: a despesa sem forma pergunta a forma na baixa.
  const [despesaAPagar, setDespesaAPagar] = useState<{ id: string; descricao: string; valor: number; forma: string | null; fornecedor: string | null } | null>(null)
  function handleMarkPaid(id: string, bandeira?: string | null, vezes?: number, forma?: string | null, maquininha?: string | null, partes?: ParteDaBaixa[] | null) {
    startTx(async () => {
      const r = await markTransactionPaid(id, slug, bandeira ?? null, vezes ?? null, forma ?? null, maquininha ?? null, partes ?? null)
      if (r?.error) toast.error(r.error)
      else { setNoCartao(null); setDespesaAPagar(null); router.refresh() }
    })
  }

  function handleReverse(id: string, motivo: string, voltou?: boolean, novo?: PagamentoDoUsado | null, esperado?: number) {
    startTx(async () => {
      const r = await reverseTransaction(id, slug, motivo, voltou, novo, esperado)
      if (r?.error) { toast.error(r.error); return }
      setAEstornar(null)
      toast.success(aEstornar?.cancelarVenda ? 'Venda cancelada.' : 'Lançamento estornado.')
      router.refresh()
    })
  }

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return [...transactions]
      .filter(tx => {
        if (filterType !== 'all' && tx.type !== filterType) return false
        if (filterPaid === 'paid'    && !tx.is_paid) return false
        if (filterPaid === 'pending' &&  tx.is_paid) return false
        if (filterPaid === 'overdue' && !tx.vencida) return false
        if (q && !tx.description.toLowerCase().includes(q) && !tx.category.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => {
        const diff = new Date(a.data_de_referencia ?? a.created_at).getTime() - new Date(b.data_de_referencia ?? b.created_at).getTime()
        return sortDir === 'desc' ? -diff : diff
      })
  }, [transactions, filterType, filterPaid, search, sortDir])

  // O resultado do que está na tela, com sinal (J-48) — a conta mora em lib/metrics.
  const totalFiltered = resultadoDaLista(filtered)
  // Limite da 21ª: a parcela recebida em várias formas é UMA linha ("Pix R$ 400,00 + Dinheiro R$ 200,00");
  // o recibo e o estorno seguem por forma. No CSV, uma linha por forma, com "forma 1 de 2".
  const linhas = useMemo(() => juntarAsFormasDaParcela(filtered), [filtered])
  const csv = () => {
    const pos = posicaoNaParcela(filtered)
    return csvDosLancamentos(filtered.map(t => {
      const l = linhaDoLancamento(t)
      const p = pos.get(t.id)
      return p ? { ...l, descricao: `${l.descricao} (${p})` } : l
    }), fuso, { fidelidadeLigada })
  }

  const thStyle: React.CSSProperties = {
    fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)',
    letterSpacing: '0.05em', padding: '10px 16px', textAlign: 'left',
    background: 'var(--bg-app)', borderBottom: '1px solid var(--border)',
    whiteSpace: 'nowrap',
  }

  return (
    <>
    {aEstornar && (
      <ConfirmarEstorno alvo={aEstornar} estornando={estornando}
        onConfirmar={(motivo, voltou, novo, esperado) => handleReverse(aEstornar.id, motivo, voltou, novo, esperado)} onVoltar={() => setAEstornar(null)}
        onDevolverParte={aEstornar.vendaDeProduto && !aEstornar.cancelarVenda ? () => { setADevolverParte(aEstornar.id); setAEstornar(null) } : undefined} />
    )}
    {aDevolverParte && <DevolverParteDaVenda transacaoId={aDevolverParte} onFechar={() => setADevolverParte(null)} />}
    {creditoAEstornar && (
      <EstornarVendaDeCredito transacaoId={creditoAEstornar.id} descricao={creditoAEstornar.descricao} onFechar={() => setCreditoAEstornar(null)} />
    )}
    {despesaAPagar && (
      <PagarDespesa descricao={despesaAPagar.descricao} valor={despesaAPagar.valor} fornecedor={despesaAPagar.fornecedor} formaInicial={despesaAPagar.forma} pendente={estornando}
        aoConfirmar={f => handleMarkPaid(despesaAPagar.id, null, undefined, f)} aoFechar={() => setDespesaAPagar(null)} />
    )}
    {noCartao && (
      <ReceberNoCartao descricao={noCartao.descricao} metodo={noCartao.metodo} pending={estornando}
        valor={noCartao.valor} cliente={noCartao.cliente}
        aoConfirmar={(b, v, f, m, partes) => handleMarkPaid(noCartao.id, b, v, f, m, partes)} aoFechar={() => setNoCartao(null)} />
    )}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Filtros */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {/* Busca */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          border: '1px solid var(--border)', borderRadius: 10,
          background: 'var(--surface)', padding: '7px 12px', flex: 1, minWidth: 200,
        }}>
          <Search size={14} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar descrição ou categoria…"
            style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: 'var(--text-base-sz)', color: 'var(--text)', width: '100%' }}
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-faint)', display: 'flex' }}>
              <X size={13} />
            </button>
          )}
        </div>

        {/* Tipo — três opções fixas e curtas: é segmento, e o segmento do
            sistema é o SegSelect. Estava reimplementado à mão aqui, com outro
            raio, outra altura e uma sombra que superfície neutra não usa. */}
        <SegSelect
          ariaLabel="Tipo de lançamento"
          value={filterType}
          onSelect={v => setFilterType(v as FilterType)}
          options={[
            { key: 'all',     label: 'Todos' },
            { key: 'INCOME',  label: 'Receitas' },
            { key: 'EXPENSE', label: 'Despesas' },
          ]}
        />

        {/* Status */}
        <select value={filterPaid} onChange={e => setFilterPaid(e.target.value as 'all' | 'paid' | 'pending' | 'overdue')} className="filtro-select" aria-label="Situação">
          <option value="all">Todos os status</option>
          <option value="paid">Pago</option>
          <option value="pending">Pendente</option>
          <option value="overdue">Vencidas</option>
        </select>

        {/* Ordenar */}
        <button
          type="button" className="filtro-toggle"
          onClick={() => setSortDir(d => d === 'desc' ? 'asc' : 'desc')}
        >
          {sortDir === 'desc' ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          {sortDir === 'desc' ? 'Mais recente' : 'Mais antigo'}
        </button>

        {filtroDeTags}

        {/* A44 da 8ª: o CSV do que está na lista (os filtros valem), para a contadora. */}
        <button type="button" className="btn-secondary" disabled={filtered.length === 0}
          onClick={() => baixarCsv(nomeDoCsv, csv())}>
          <Download size={14} aria-hidden /> Exportar CSV
        </button>

        {/* Resultado filtrado: o caixa da lista (A31 da 9ª), a mesma linha da rede. */}
        <CaixaDaLista lancamentos={linhas.length} caixa={totalFiltered} />
      </div>

      {/* Tabela */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '52px 24px' }}>
            <p style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: 'var(--text-base-sz)' }}>Nenhum lançamento encontrado</p>
            <p style={{ color: 'var(--text-faint)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>
              {vazioDaListaDoFinanceiro(podeLancar)}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {/* A1 da 44ª (FU-04): fora de Brasília, o relógio das datas e horas. */}
                  <th style={thStyle}>DATA<NotaDoFuso fuso={fuso} prefixo=" · " /></th>
                  <th style={thStyle}>DESCRIÇÃO</th>
                  <th style={thStyle}>CLIENTE</th>
                  <th style={thStyle}>CATEGORIA</th>
                  <th style={thStyle}>PAGAMENTO</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>VALOR</th>
                  <th style={thStyle}>STATUS</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>AÇÕES</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((tx, i) => {
                  const isIncome  = tx.type === 'INCOME'
                  const pmStyle   = tx.payment_method ? (PM_COLORS[tx.payment_method] ?? { bg: 'var(--bg-app)', color: 'var(--text-muted)' }) : null
                  const isReversed = tx.notes === 'Estornada'

                  return (
                    <tr key={tx.id} data-lancamento={tx.id} style={{
                      borderBottom: i < linhas.length - 1 ? '1px solid var(--hairline)' : 'none',
                      background: isReversed ? 'var(--bg-app)' : i % 2 === 0 ? 'var(--surface)' : 'transparent',
                      opacity: isReversed ? 0.5 : 1,
                    }}>
                      {/* Data */}
                      <td data-label="Data" data-par style={{ padding: '13px 16px', whiteSpace: 'nowrap' }}>
                        {/* O em aberto mostra o VENCIMENTO (cada parcela no seu dia); o pago, o dia do pagamento.
                            A4 da 36ª (princípio 3): o em aberto sem data diz que não tem, e não a criação. */}
                        {emAbertoSemVencimento({ pago: tx.is_paid, vencimento: tx.due_date, estornado: isReversed }) ? (
                          <p data-sem-vencimento style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text-muted)' }}>
                            {SEM_VENCIMENTO}
                          </p>
                        ) : !tx.is_paid && tx.due_date ? (
                          <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text-muted)' }}>
                            Vence {new Date(tx.due_date).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
                          </p>
                        ) : (
                          <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text-muted)' }}>
                            {fmtDatetime(tx.is_paid && tx.paid_at ? tx.paid_at : tx.created_at, fuso)}
                          </p>
                        )}
                      </td>

                      {/* Descrição */}
                      {/* A2 da 48ª (a regra da A36 da 12ª): o limite de largura mora dentro — o de um td a tabela ignora.
                          A8 da 62ª: a palavra não se parte ("Drenage m") e a coluna não encolhe até uma letra. */}
                      <td data-label="" style={{ padding: '13px 16px' }}>
                        <div data-descricao-do-lancamento style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 140, maxWidth: 260, overflowWrap: 'break-word' }}>
                          <div style={{
                            width: 28, height: 28, borderRadius: 8, flexShrink: 0,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            background: isIncome ? 'var(--success-bg)' : 'var(--danger-soft)',
                          }}>
                            {isIncome
                              ? <TrendingUp   size={13} style={{ color: 'var(--success)' }} />
                              : <TrendingDown size={13} style={{ color: 'var(--danger)' }} />}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            {/* A8 da 62ª: até duas linhas; o texto inteiro no title. */}
                            <p title={tx.description ?? undefined} style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: isReversed ? 'var(--text-muted)' : 'var(--text)', lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                              {tx.description}
                            </p>
                            {/* A52: o contra-lançamento diz o que é — não é despesa, anula a receita.
                                D3 da 12ª: o de uma DESPESA (a entrada) anula a despesa. */}
                            {tx.category === 'Estorno' && (tx.type === 'INCOME'
                              ? <p data-anula-a-despesa style={{ fontSize: 'var(--text-overline)', color: 'var(--text-muted)', marginTop: 1 }}>Anula a despesa estornada</p>
                              : <p data-anula-a-receita style={{ fontSize: 'var(--text-overline)', color: 'var(--text-muted)', marginTop: 1 }}>Anula a receita estornada</p>
                            )}
                            {tx.estorno_motivo && (
                              <p data-motivo-do-estorno style={{ fontSize: 'var(--text-overline)', color: 'var(--text-muted)', marginTop: 1 }}>Motivo: {tx.estorno_motivo}</p>
                            )}
                            <VencimentoRemarcado historico={tx.vencimentos_anteriores} />
                            {tx.appointment_id && (
                              <p style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)', marginTop: 1 }}>Atendimento</p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Cliente */}
                      {/* A2 da 48ª: o nome quebra em até duas linhas (o nowrap fazia dele a largura mínima da coluna). */}
                      <td data-label="Cliente" data-par style={{ padding: '13px 16px', fontSize: 'var(--text-sm-sz)', color: tx.cliente?.name ? 'var(--text)' : 'var(--text-faint)' }}>
                        <span data-cliente-do-lancamento title={tx.cliente?.name ?? undefined} style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', maxWidth: 180, overflowWrap: 'anywhere' }}>
                          {tx.cliente?.name ?? '—'}
                        </span>
                      </td>

                      {/* Categoria */}
                      <td data-label="Categoria" data-par style={{ padding: '13px 16px' }}>
                        <span style={{
                          fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '3px 9px', borderRadius: 99,
                          background: tx.category === 'Estorno' ? 'var(--danger-soft)' : 'var(--bg-app)',
                          color: tx.category === 'Estorno' ? 'var(--danger)' : 'var(--text-muted)',
                          border: `1px solid ${tx.category === 'Estorno' ? 'var(--danger-border)' : 'var(--border)'}`,
                        }}>
                          {tx.category}
                        </span>
                      </td>

                      {/* Pagamento */}
                      <td data-label="Pagamento" data-par style={{ padding: '13px 16px' }}>
                        {tx.formasDaParcela ? (
                          <span data-formas-da-parcela style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text)', whiteSpace: 'normal' }}>
                            {formasDaParcelaEmTexto(tx.formasDaParcela)}
                          </span>
                        ) : tx.payment_method && pmStyle ? (
                          <>
                            <span style={{
                              fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '3px 9px', borderRadius: 99,
                              background: pmStyle.bg, color: pmStyle.color,
                              border: `1px solid ${pmStyle.color}30`,
                            }}>
                              {/* A1 da 80ª (MQ-16 com a MQ-14): sem o seletor da bandeira (a parcela antecipada), a bandeira vai na forma. */}
                              {rotuloDaForma(tx.payment_method, tx.cartao_vezes, { maquininha: tx.maquininha_nome, bandeira: tx.bandeira_editavel && podeRemarcar ? null : tx.cartao_bandeira })}
                            </span>
                            {/* R49 (o Heitor, 28/11): a bandeira informada depois, na linha do recebimento no cartão. */}
                            {tx.bandeira_editavel && podeRemarcar && (
                              <span style={{ display: 'block', marginTop: 6 }}>
                                <BandeiraDoRecebimento lancamentoId={tx.id} bandeira={tx.cartao_bandeira} />
                              </span>
                            )}
                            {tx.pago_com_fidelidade && (
                              <span data-pago-com-fidelidade style={{ display: 'block', marginTop: 4, fontSize: 'var(--text-overline)', color: 'var(--text-muted)' }}>
                                {tx.pago_com_fidelidade}
                              </span>
                            )}
                          </>
                        ) : tx.pago_sem_dinheiro ? (
                          // A23 da 10ª: o R$ 0 pago todo com o voucher ou os pontos diz isso.
                          <span data-pago-sem-dinheiro style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'normal' }}>
                            {tx.pago_sem_dinheiro}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-faint)', fontSize: 'var(--text-sm-sz)' }}>—</span>
                        )}
                      </td>

                      {/* Valor */}
                      <td data-label="Valor" data-par style={{ padding: '13px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <span style={{
                          fontSize: 'var(--text-base-sz)', fontWeight: 800, letterSpacing: '-0.01em',
                          color: isIncome ? 'var(--success)' : 'var(--danger)',
                        }}>
                          {isIncome ? '+' : '- '}{fmtBRL(tx.valor_na_lista ?? tx.amount)}
                        </span>
                        {tx.desconto_texto && (
                          <p data-desconto-do-lancamento style={{ fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'normal', maxWidth: 220, marginLeft: 'auto' }}>
                            {tx.desconto_texto}
                          </p>
                        )}
                        {tx.estorno_parcial_texto && (
                          <p data-estorno-parcial-do-lancamento style={{ fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'normal', maxWidth: 220, marginLeft: 'auto' }}>
                            {tx.estorno_parcial_texto}
                          </p>
                        )}
                        {tx.uso_de_credito_texto && (
                          <p data-uso-de-credito style={{ fontSize: 'var(--text-overline)', fontWeight: 500, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'normal', maxWidth: 220, marginLeft: 'auto' }}>
                            {tx.uso_de_credito_texto}
                          </p>
                        )}
                        {/* A12 da 45ª (princípio 3): a taxa deste lançamento, na linha dele. */}
                        {textoDaTaxaDoLancamento(tx.taxa) && (
                          <p data-taxa-do-lancamento style={{ fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--text-muted)', marginTop: 2 }}>
                            {textoDaTaxaDoLancamento(tx.taxa)}
                          </p>
                        )}
                      </td>

                      {/* Status */}
                      <td data-label="Status" data-par style={{ padding: '13px 16px' }}>
                        {isReversed ? (
                          <span style={{
                            fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 9px', borderRadius: 99,
                            background: 'var(--bg-app)', color: 'var(--text-faint)',
                            border: '1px solid var(--border)',
                          }}>
                            {/* R50 (o Heitor, 28/11): a conta a pagar que caiu sem pagamento foi cancelada, não estornada. */}
                            {contaCancelada(tx) || caiuSemPagamento(tx) ? 'Cancelada' : 'Estornada'}
                          </span>
                        ) : tx.is_paid ? (
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 9px', borderRadius: 99,
                            background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid var(--success-border)',
                          }}>
                            <CheckCircle2 size={10} /> Pago
                          </span>
                        ) : (
                          <SituacaoDoEmAberto vencida={tx.vencida} vencimento={tx.due_date} />
                        )}
                      </td>

                      {/* Ações — A2 da 48ª: quebram a linha em vez de passar do cartão. */}
                      <td data-label="" style={{ padding: '13px 16px' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap', minWidth: 120 }}>
                          {!tx.is_paid && !isReversed && canPay && (
                            <button type="button" onClick={() => tx.type === 'INCOME'
                              ? setNoCartao({ id: tx.id, descricao: tx.description ?? 'Lançamento', metodo: tx.payment_method ?? null, valor: Number(tx.amount), cliente: tx.cliente?.name ?? null })
                              : tx.type === 'EXPENSE'
                              ? setDespesaAPagar({ id: tx.id, descricao: tx.description ?? 'Despesa', valor: Number(tx.amount), forma: tx.payment_method ?? null, fornecedor: tx.fornecedor ?? null })
                              : handleMarkPaid(tx.id)} title={tx.type === 'INCOME' ? 'Receber' : 'Marcar como pago'} style={{
                              display: 'inline-flex', alignItems: 'center', gap: 5,
                              fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                              border: '1.5px solid var(--success)', background: 'var(--success-bg)',
                              color: 'var(--success)', cursor: 'pointer',
                            }}>
                              <CheckCircle2 size={12} />
                              {/* A2 da 16ª: a conta a receber se RECEBE; a despesa se paga. */}
                              {tx.type === 'INCOME' ? 'Receber' : 'Pagar'}
                            </button>
                          )}
                          {/* A37 da 9ª: remarcar o vencimento do que está em aberto. */}
                          {!tx.is_paid && !isReversed && podeRemarcar && (
                            <RemarcarVencimento lancamento={{ id: tx.id, descricao: tx.description, valor: Number(tx.amount), vencimento: tx.due_date }} />
                          )}
                          {/* R50 (o Heitor, 28/11): a conta a pagar pendente se cancela, com o motivo, e se lançam as partes. */}
                          {!tx.is_paid && !isReversed && podeRemarcar && tx.type === 'EXPENSE' && tx.category !== 'Estorno' && (
                            <CancelarContaAPagar conta={{ id: tx.id, descricao: tx.description, valor: Number(tx.amount) }} />
                          )}
                          {/* Limite da 21ª: a parcela em várias formas — o recibo e o estorno de cada forma. */}
                          {tx.formasDaParcela && (
                            <div data-acoes-das-formas style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                              {tx.formasDaParcela.map(f => {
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
                                        onClick={() => tx.credito_vendido_id
                                          ? setCreditoAEstornar({ id: f.id, descricao: tx.description })
                                          : setAEstornar({ id: f.id, descricao: tx.description, valor: f.valor, vendaDeProduto: !!tx.product_sale_id, doAtendimento: !!tx.appointment_id })} style={{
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
                          {!tx.formasDaParcela && isIncome && tx.is_paid && !isReversed && tx.category !== 'Estorno' && (
                            <a href={`/api/recibos/${tx.id}`} target="_blank" rel="noopener" aria-label="Recibo" title="Recibo (PDF): imprimir ou baixar" style={{
                            width: 30, height: 30, borderRadius: 7,
                            border: '1px solid var(--border)', background: 'var(--surface)',
                            color: 'var(--text-faint)', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            <FileText size={12} />
                          </a>
                          )}
                          {/* Estorno não se estorna — o banco também recusa. */}
                          {!tx.formasDaParcela && tx.is_paid && !isReversed && tx.category !== 'Estorno' && !tx.do_fechamento_das_comissoes && canReverse && (
                            // A32 da 9ª: o "Estornar" com texto (era só o ícone de 30 px).
                            <button type="button" data-estornar title={tx.pago_sem_dinheiro ? "Desfazer o pagamento" : "Estornar"} onClick={() => tx.credito_vendido_id
                              ? setCreditoAEstornar({ id: tx.id, descricao: tx.description })
                              : setAEstornar({ id: tx.id, descricao: tx.description, valor: tx.amount, vendaDeProduto: !!tx.product_sale_id, doAtendimento: !!tx.appointment_id, pagoSemDinheiro: tx.pago_sem_dinheiro ?? null })} style={{
                              display: 'inline-flex', alignItems: 'center', gap: 5,
                              fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '5px 10px', borderRadius: 7,
                              border: '1px solid var(--border)', background: 'var(--surface)',
                              color: 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap',
                            }}>
                              <RotateCcw size={12} aria-hidden /> {tx.pago_sem_dinheiro ? 'Desfazer o pagamento' : 'Estornar'}
                            </button>
                          )}
                        {/* A venda de produto toda a receber não tem o que estornar: se
                            CANCELA (a mesma pergunta do produto, produto_estornar_venda). A6 da 47ª:
                              com o nome, como o Estornar (era só o ícone de 30 px). */}
                        {!tx.is_paid && !isReversed && !!tx.product_sale_id && canReverse && (
                          <button type="button" data-cancelar-venda onClick={() => setAEstornar({ id: tx.id, descricao: tx.description, valor: tx.amount, vendaDeProduto: true, cancelarVenda: true })} title="Cancelar venda" style={{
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
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  </>
  )
}

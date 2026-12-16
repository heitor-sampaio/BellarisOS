'use client'

import { useState, useEffect, type ReactNode } from 'react'
import { variacaoPercentual, mediaPorAtendimento } from '@/lib/metrics/resultado'
import { rotulosDoPeriodo } from '@/lib/rotulos-do-periodo'
import { anteriorComORelogio } from '@/lib/metrics/period'
import Link from 'next/link'
import { SeloUnidadeDesativada } from '@/components/shared/selo-unidade-desativada'
import { Dica } from '@/components/shared/dica'
import { TEXTO_DA_NOTA_DO_PROCEDIMENTO } from '@/lib/avaliacao/notas'
import { dicaDaReceitaDosAtendimentos, DEFINICOES, type DefinicaoDoNumero } from '@/lib/metrics/definicoes'
import {
  TrendingUp, TrendingDown, Users, Calendar,
  ArrowUpRight, ArrowDownRight, ExternalLink,
  ClipboardList, Package, CheckCircle2,
  Clock, Zap,
} from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip as RechartsTip, ResponsiveContainer } from 'recharts'
import { EvolutionChart, type ChartPoint } from './evolution-chart'
import { HotmapSection, type RawBranch } from './hotmap-section'
import { PeriodSelector, type Period } from './period-selector'
import type { ResolvedPermissions, AppModule } from '@estetica-os/types'
import { ALL_MODULES, MODULE_LABELS } from '@/lib/permissions'
import { DashboardEmptyState } from '@/components/shared/dashboard-empty-state'
import { haQuantoTempo } from '@/lib/tempo-desde'
import { LotesVencendo, type LoteNoDashboard } from '@/components/shared/lotes-vencendo'
import { useFuso } from '@/components/shared/fuso'
import { haAvisosNoDashboard } from '@/lib/dashboard/avisos'
import { FunnelSelect } from '@/components/shared/funnel-select'

// --- Types -------------------------------------------------------------------

export interface BranchStat {
  id:           string
  name:         string
  slug:         string
  revenue:      number
  appointments: number
  ticketMedio:  number
  /** D15 da 28ª (TM-02): as clientes que pagaram nesta unidade — a conta do ticket. */
  clientesQuePagaram?: number
}

export interface TodayBranchStat {
  id:         string
  name:       string
  slug:       string
  total:      number
  scheduled:  number
  confirmed:  number
  inProgress: number
  completed:  number
}

export interface AlertPendingPlan {
  id:         string
  clientName: string
  branchName: string
  branchSlug: string
  createdAt:  string
}

export interface AlertLowStock {
  productName:  string
  branchName:   string
  branchSlug:   string
  /** O saldo na unidade de consumo, pronto ("268 UI") — lib/estoque/situacao (J-43). */
  saldo:        string
  /** O mínimo na mesma unidade ("300 UI"). */
  minimo:       string
  /** "Abaixo do mínimo", "No mínimo" ou "Sem estoque". */
  situacao:     string
}

export interface AdminDashboardProps {
  permissions:      ResolvedPermissions
  /**
   * Os atendimentos de dias anteriores ainda abertos e os agendados que
   * passaram sem chegada, de todas as unidades do recorte (H3, "a dona vê
   * tudo, sempre": só existiam no dashboard da unidade). Vem pronto do servidor.
   */
  avisoDosAbertos?: ReactNode
  /** Quantos avisos do topo a página mostra (D8 da 48ª): sem eles, nada de "Tudo em ordem" ao lado. */
  avisosDoTopo?: { parcelasVencidas: number; abertosDeAntes: number; semChegada: number }
  /**
   * "Clientes no período" e "Reativar clientes" (F7b, H3): só existiam no
   * dashboard da unidade. Vêm prontos do servidor, com os números de lib/metrics.
   */
  quadrosDeClientes?: ReactNode
  userName:         string
  /** O cargo é o "Não definido" (item 20 de 18/11): o painel vazio diz que ela está sem cargo. */
  semCargo?:        boolean
  /** D2 da 76ª (PG-02): a dica da receita dos atendimentos só fala de voucher e pontos com a fidelidade ligada. */
  fidelidadeLigada?: boolean
  /** A1 da 77ª: só quem muda a configuração da rede (a Admin da rede) vê o "Configurar →" das integrações. */
  mudaAConfigDaRede?: boolean
  leadFunnel:       { name: string; count: number }[]
  funnels:          { id: string; name: string }[]
  activeFunnelId:   string
  leadsTotal:       number
  /** As oportunidades na etapa de GANHO do funil (a conversão é da oportunidade). */
  leadsGanhos:      number
  /** Ganhas ÷ do funil; nulo sem etapa de ganho ou sem oportunidade ("—"). */
  conversionRate:   number | null
  /** O funil tem etapa de ganho (sem ela, a conversão não existe). */
  funilTemGanho:    boolean
  marketing:        { connected: boolean; comAnuncios: boolean; spend: number | null; reach: number | null; activeCampaigns: number; totalCampaigns: number; notifActive: number } | null
  monthLabel:       string
  /** O cargo vê o dinheiro do dashboard: o Financeiro ou a aba Financeiro dos Relatórios (D2). */
  veDinheiro:       boolean
  totalRevenue:      number
  totalCost:         number
  totalAppointments: number
  /** Só na rede (o Heitor, 18/11): nulo no recorte de uma unidade — o cartão some. */
  newClients:       number | null
  ticketMedio:      number | null
  /** O denominador do ticket: as clientes que pagaram no período. */
  clientesQuePagaram: number
  /** O total de clientes da rede; nulo quando o cargo não lê nenhum módulo do núcleo (D10 da 15ª: some o número). */
  totalClientsEver: number | null
  branchCount:      number
  /**
   * A rede tem UMA unidade ativa (D-19): somem o ranking de unidades e os
   * termos de rede ("da rede", "por unidade"). Volta com a segunda unidade.
   */
  umaUnidade?:      boolean
  /** O nome da unidade do `?unidade=` (J-54): o dashboard da rede recortado a ela. */
  unidadeRecortada?: string | null
  /** A unidade recortada foi desativada (F72): o cabeçalho leva o selo. */
  recorteDesativado?: boolean
  /** A volta à rede inteira, com o período escolhido. */
  hrefDaRede?:      string
  prevRevenue:      number
  prevAppointments: number
  prevNewClients:   number | null
  branchStats:      BranchStat[]
  todayTotal:       number
  todayByBranch:    TodayBranchStat[]
  pendingPlans:       AlertPendingPlan[]
  /** Quantos planos aguardam (a lista traz só os primeiros — IND-02). */
  pendingPlansTotal?: number
  lowStockItems:      AlertLowStock[]
  /** D22 da 31ª: quantas linhas (produto numa unidade) a lista tem — a lista traz só as 20 primeiras. */
  totalDoEstoqueCritico?: number
  /** Os lotes que vencem em 30 dias (A41 da 7ª), a quem tem o Estoque. */
  lotesVencendo?:     LoteNoDashboard[]
  /** O instante do servidor, para o "venceu" da lista não depender do relógio do navegador. */
  agora?:             string
  stockStatus:        'healthy' | 'warning' | 'critical'
  zeroStockCount:     number
  lowStockCount:      number
  stockTurnover:      number
  // Gráfico de evolução
  evolutionData: ChartPoint[]
  // Ocupação
  branchOccupancy: {
    name: string; slug: string
    completed: number; cancelled: number; noShow: number
    total: number; occupancyPct: number
  }[]
  // Analytics avançados
  topProcedures:          { name: string; count: number; pct: number }[]
  topProceduresByRevenue: { name: string; revenue: number; pct: number }[]
  topRecurring:           { name: string; repeatVisits: number }[]
  topProfessionals:              { name: string; count: number; pct: number }[]
  topProfessionalsByRevenue:     { name: string; revenue: number; pct: number }[]
  topProfessionalsByCommission:  { name: string; amount: number; pct: number }[]
  /** Ver quanto cada um ganha: financeiro com escopo de todos (o ranking vem vazio sem). */
  verComissoesDaEquipe: boolean
  /**
   * A vista pessoal do dinheiro (quem atende ou vende sem o Financeiro —
   * `vistaPessoal(ctx, 'financial')`): o dinheiro é o da pessoa (a receita, o
   * ticket, a evolução, os rankings de valor), e o que não se atribui a ela
   * (custo, lucro, margem do catálogo, o ranking de unidades) não aparece.
   */
  recorteProprio?: boolean
  procedureMargins:   { name: string; price: number; cost: number; marginPct: number }[]

  bestRatedPros:      { name: string; avgRating: number; count: number }[]
  worstRatedPros:     { name: string; avgRating: number; count: number }[]
  bestRatedProcedures:  { name: string; avgRating: number; count: number }[]
  worstRatedProcedures: { name: string; avgRating: number; count: number }[]
  topClients:              { id: string; name: string; totalSpent: number; appointmentCount: number }[]
  topClientsByRecurrence:  { name: string; count: number; pct: number }[]
  clientAgeGroups:         { label: string; count: number; pct: number }[]
  topClientsByLocation:    { city: string; count: number; pct: number }[]
  hotmapRawBranches:       RawBranch[]
  hotmapRawCepCounts:      Record<string, number>
  hotmapRawCepLtv:         Record<string, number>
  currentPeriod:  Period
  /** O período com que a variação compara, curto (A7 da 54ª: "ontem até 02:30"); `rotuloDoAnterior`. */
  comparadoCom?:  string | null
  /** A1 da 57ª (FU-04): o relógio em que o rótulo do anterior foi escrito. */
  fusoDoRecorte?: string
  customFrom?:    string
  customTo?:      string
  granularity:    'hour' | 'day'
}

// --- Helpers -----------------------------------------------------------------

const fmtBRL = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const fmtShort = (v: number) => {
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1).replace('.', ',')}M`
  if (v >= 1_000)     return `R$ ${(v / 1_000).toFixed(1).replace('.', ',')}k`
  return fmtBRL(v)
}

const pctDelta = variacaoPercentual

const AGE_PIE_COLORS = ['var(--brand)', 'var(--cat-4)', 'var(--info)', 'var(--success)', 'var(--warning)', 'var(--text-muted)']

// --- Animation primitives -----------------------------------------------------

/**
 * O número com o valor da conta, desde o primeiro quadro (D3 da 31ª; princípio
 * 3). Contava de 0 até o valor em 0,9 s: o "Giro do mês" de R$ 14,10 foi lido
 * como R$ 12,53 e R$ 12,70 por quem olhou no meio, e o servidor desenhava
 * R$ 0,00. O design system não tem animação de entrada (lumiere-design).
 */
function AnimatedNum({
  value, format = 'int', style,
}: {
  value:   number
  format?: 'brl' | 'brl-short' | 'int' | 'pct'
  style?:  React.CSSProperties
}) {
  const v = value
  const display =
    format === 'brl'       ? fmtBRL(v) :
    format === 'brl-short' ? fmtShort(v) :
    format === 'pct'       ? `${v.toFixed(0)}%` :
    Math.round(v).toLocaleString('pt-BR')
  return <span style={style}>{display}</span>
}

function AnimatedBar({
  pct, color, height = 3, borderRadius = 2,
  background = 'var(--hairline)', maxWidth,
}: {
  pct:          number
  color:        string
  height?:      number
  borderRadius?: number
  background?:  string
  maxWidth?:    number
}) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const id = setTimeout(() => setWidth(pct), 30)
    return () => clearTimeout(id)
  }, [pct])
  return (
    <div style={{ height, borderRadius, background, overflow: 'hidden', ...(maxWidth ? { maxWidth, width: '100%' } : {}) }}>
      <div style={{
        height: '100%', borderRadius,
        background: color,
        width: `${width}%`,
        transition: 'width 0.85s cubic-bezier(0.16, 1, 0.3, 1)',
      }} />
    </div>
  )
}


// --- Section Header ----------------------------------------------------------

/** O título de um quadro com o "i" ao lado (DI-03): o que o número do quadro conta. */
function ComDica({ dica, children }: { dica: DefinicaoDoNumero; children: ReactNode }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span>{children}</span>
      <Dica rotulo={dica.rotulo}>{dica.texto}</Dica>
    </span>
  )
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
      <span style={{
        fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase',
        color: 'var(--text-muted)', flexShrink: 0,
      }}>
        {title}
      </span>
      <div style={{ flex: 1, height: 1, background: 'var(--hairline)' }} />
    </div>
  )
}

// --- Mini bar row (para rankings) --------------------------------------------

function MiniBarRow({
  rank, name, label, pct, accent = 'var(--brand)',
}: {
  rank:    number
  name:    string
  label:   string
  pct:     number
  accent?: string
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0' }}>
      <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text-faint)', width: 16, flexShrink: 0, textAlign: 'right' }}>
        {rank}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {name}
          </span>
          <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', flexShrink: 0, marginLeft: 8 }}>
            {label}
          </span>
        </div>
        <AnimatedBar pct={pct} color={accent} height={3} />
      </div>
    </div>
  )
}

// --- Star display -------------------------------------------------------------

function RatingBadge({ value, max = 5 }: { value: number; max?: number }) {
  const pct = (value / max) * 100
  const color = pct >= 80 ? 'var(--success)' : pct >= 60 ? 'var(--warning)' : 'var(--danger)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color, letterSpacing: '-0.01em' }}>
        {value.toFixed(1)}
      </span>
      <span style={{ fontSize: 'var(--text-2xs)', color }}>★</span>
      <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>/ {max}</span>
    </div>
  )
}

// --- KPI Card ----------------------------------------------------------------

function KpiCard({
  label, value, format = 'brl', sub, delta, icon, brand = false, anterior = 'mês anterior', semBase = false, dica, sobre,
}: {
  /** O que o número conta e qual data usa (J-56). */
  dica?:   DefinicaoDoNumero
  /**
   * O "como se calcula" do cartão (a base, a conta): mora na dica ao lado do
   * rótulo, junto da definição — não embaixo do número (o Heitor, 2026-11-16;
   * docs/regras/design.md, "A explicação mora na dica").
   */
  sobre?:  ReactNode
  /** Não há período anterior com o que comparar: o cartão diz, em vez de calar. */
  semBase?: boolean
  /** Com o que o delta compara ("ontem", "mês anterior"); nulo esconde o delta. */
  anterior?: string | null
  label:   string
  /** Nulo = sem base para o número: "—" (C48 da F68). */
  value:   number | null
  format?: 'brl' | 'int'
  /** Um DADO embaixo do número ("1.234 no total"); a explicação vai em `sobre`. */
  sub?:    string
  delta?:  { pct: number; up: boolean } | null
  icon:    ReactNode
  brand?:  boolean
}) {
  return (
    <div data-kpi={label} className="card kpi-hero" style={{
      padding: '20px 22px',
      background: brand ? 'var(--brand)' : 'var(--surface)',
      display: 'flex', flexDirection: 'column', gap: 10,
      boxShadow: brand ? '0 4px 20px -4px rgba(195,77,107,.40)' : undefined,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
          color: brand ? 'rgba(255,255,255,.72)' : 'var(--text-muted)',
          display: 'inline-flex', alignItems: 'center', gap: 4,
        }}>
          <span>{label}</span>
          {(dica != null || sobre != null) && (
            <Dica rotulo={dica?.rotulo ?? `Sobre: ${label}`}>
              {dica?.texto}
              {dica && sobre != null ? <span style={{ display: 'block', marginTop: 6 }}>{sobre}</span> : sobre}
            </Dica>
          )}
        </span>
        <div style={{
          width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: brand ? 'rgba(255,255,255,.18)' : 'var(--brand-soft)',
        }}>
          {icon}
        </div>
      </div>

      {value === null ? (
        <span data-sem-valor style={{
          fontSize: 'clamp(21px, 5.4vw, 28px)', fontWeight: 800, letterSpacing: '-0.028em', lineHeight: 1,
          color: brand ? 'var(--on-brand)' : 'var(--text)',
        }}>—</span>
      ) : (
      <AnimatedNum
        value={value}
        format={format}
        style={{
          fontSize: 'clamp(21px, 5.4vw, 28px)', fontWeight: 800, letterSpacing: '-0.028em', lineHeight: 1,
          color: brand ? 'var(--on-brand)' : 'var(--text)',
        }}
      />
      )}

      {sub && (
        <span style={{ fontSize: 'var(--text-2xs)', color: brand ? 'rgba(255,255,255,.6)' : 'var(--text-faint)' }}>
          {sub}
        </span>
      )}

      {delta == null && semBase && anterior && (
        <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 500, marginTop: -2, color: brand ? 'rgba(255,255,255,.65)' : 'var(--text-faint)' }}>
          — sem dados anteriores ({anterior})
        </span>
      )}
      {delta != null && anterior && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: -2 }}>
          {delta.up
            ? <ArrowUpRight  size={12} color={brand ? 'rgba(255,255,255,.8)' : 'var(--success)'} />
            : <ArrowDownRight size={12} color={brand ? 'rgba(255,255,255,.55)' : 'var(--danger)'} />}
          <span style={{
            fontSize: 'var(--text-2xs)', fontWeight: 700,
            color: brand
              ? (delta.up ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.55)')
              : (delta.up ? 'var(--success)' : 'var(--danger)'),
          }}>
            {delta.pct.toFixed(1).replace('.', ',')}% vs. {anterior}
          </span>
        </div>
      )}
    </div>
  )
}

// --- Status dot --------------------------------------------------------------

const STATUS_COLORS: Record<string, string> = {
  scheduled:  'var(--text-muted)',
  confirmed:  'var(--info)',
  inProgress: 'var(--warning)',
  completed:  'var(--success)',
}

function StatusPill({ label, count, colorKey }: { label: string; count: number; colorKey: string }) {
  if (count === 0) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <div style={{
        width: 7, height: 7, borderRadius: '50%',
        background: STATUS_COLORS[colorKey],
        flexShrink: 0,
      }} />
      <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', fontWeight: 600 }}>
        {count} {label}
      </span>
    </div>
  )
}

// --- Main component -----------------------------------------------------------

/** Os módulos que desenham um quadro no painel da rede (os Relatórios não: são um atalho). */
export const MODULOS_COM_QUADRO_NA_REDE: readonly AppModule[] = ['agenda', 'clients', 'financial', 'procedures', 'stock', 'team', 'crm']

export function AdminDashboardView({
  permissions, userName, semCargo = false, fidelidadeLigada = false, mudaAConfigDaRede = false, leadFunnel, funnels, activeFunnelId,
  leadsTotal, leadsGanhos, conversionRate, funilTemGanho, marketing,
  monthLabel, veDinheiro,
  totalRevenue, totalCost, totalAppointments, newClients, ticketMedio, clientesQuePagaram,
  totalClientsEver, branchCount, umaUnidade = false, unidadeRecortada = null, recorteDesativado = false, hrefDaRede = '/admin/dashboard',
  prevRevenue, prevAppointments, prevNewClients,
  branchStats, todayTotal, todayByBranch,
  pendingPlans, pendingPlansTotal, lowStockItems, totalDoEstoqueCritico = lowStockItems.length, lotesVencendo = [], agora = new Date().toISOString(), stockStatus, zeroStockCount, lowStockCount, stockTurnover,
  evolutionData,
  branchOccupancy,
  avisoDosAbertos,
  avisosDoTopo,
  quadrosDeClientes,
  topProcedures, topProceduresByRevenue, topRecurring, topProfessionals, topProfessionalsByRevenue, topProfessionalsByCommission, verComissoesDaEquipe, recorteProprio = false, procedureMargins,
  bestRatedPros, worstRatedPros, bestRatedProcedures, worstRatedProcedures,
  topClients, topClientsByRecurrence, clientAgeGroups, topClientsByLocation,
  hotmapRawBranches, hotmapRawCepCounts, hotmapRawCepLtv,
  currentPeriod, comparadoCom, fusoDoRecorte, customFrom, customTo, granularity,
}: AdminDashboardProps) {
  // "do mês" só no mês: com o filtro "Hoje" os cartões diziam "do mês" (D36).
  const rotulo = rotulosDoPeriodo(currentPeriod)
  // A7 da 54ª: o "vs" diz o pedaço com que compara ("ontem até 02:30"), não só "ontem".
  // O dia do lote vencido (F62b): o relógio da tela.
  const fusoDaTela = useFuso()
  // A1 da 57ª (FU-04): fora de Brasília, "ontem até 14:45 · Horário de Manaus".
  const anterior = rotulo.anterior === null ? null : (anteriorComORelogio(comparadoCom ?? null, fusoDoRecorte ?? fusoDaTela) ?? rotulo.anterior)

  const deltaRevenue      = pctDelta(totalRevenue,      prevRevenue)
  const deltaAppointments = pctDelta(totalAppointments, prevAppointments)
  const deltaNewClients   = newClients === null ? null : pctDelta(newClients, prevNewClients ?? 0)

  const maxRevenue  = Math.max(...branchStats.map(b => b.revenue), 1)
  const sortedStats = [...branchStats].sort((a, b) => b.revenue - a.revenue)

  // D8 da 48ª (princípio 3): todo aviso que a tela mostra tira o "Tudo em ordem".
  const hasAlerts = haAvisosNoDashboard({
    planosPendentes: pendingPlans.length, estoqueBaixo: lowStockItems.length,
    lotesVencendo: lotesVencendo.length,
    parcelasVencidas: avisosDoTopo?.parcelasVencidas ?? 0,
    abertosDeAntes: avisosDoTopo?.abertosDeAntes ?? 0, semChegada: avisosDoTopo?.semChegada ?? 0,
  })
  // IND-02 (varredura de 18/11): o número é o total do banco, não o tamanho da lista.
  const totalDePlanos = Math.max(pendingPlansTotal ?? 0, pendingPlans.length)

  const can = (m: AppModule) => permissions[m] !== 'NONE'
  // Os cartões de dinheiro: o Financeiro, ou a vista pessoal (o número DELA).
  const veCartoesDeDinheiro = can('financial') || recorteProprio
  // A da 74ª (princípio 7): só conta o módulo que desenha um quadro aqui. Quem só tem os Relatórios
  // (sem a aba Financeiro) via o cabeçalho e nada embaixo; agora vê o atalho para os Relatórios.
  const hasAnyWidget = veDinheiro || recorteProprio || MODULOS_COM_QUADRO_NA_REDE.some(m => can(m))
  const maxFunnel = Math.max(1, ...leadFunnel.map(f => f.count))
  const ADMIN_ROUTES: Partial<Record<AppModule, string>> = {
    agenda: '/admin/agenda', clients: '/admin/clients', financial: '/admin/financeiro',
    stock: '/admin/estoque', procedures: '/admin/procedures', crm: '/admin/oportunidades',
    marketing: '/admin/marketing', reports: '/admin/reports', team: '/admin/team', settings: '/admin/settings',
  }
  const shortcuts = ALL_MODULES.filter(m => ADMIN_ROUTES[m] && can(m)).map(m => ({ label: MODULE_LABELS[m], href: ADMIN_ROUTES[m]! }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* -- Header -- */}
      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{
            fontSize: 'var(--text-title)', fontWeight: 800,
            letterSpacing: '-0.022em', color: 'var(--text)', lineHeight: 1.1,
          }}>
            {unidadeRecortada ?? (umaUnidade ? 'Visão geral' : 'Visão geral da rede')}
          </h1>
          {recorteDesativado && <div style={{ marginTop: 6 }}><SeloUnidadeDesativada /></div>}
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', marginTop: 4 }}>
            {/* Recortada a uma unidade, ou na vista pessoal, o total segue o da REDE (H5: a cliente é da
                rede; D12 da 13ª: a vista pessoal não recorta a ficha) — e diz (A42). */}
            {monthLabel}{umaUnidade ? '' : ` · ${branchCount} ${branchCount === 1 ? 'unidade' : 'unidades'}`}{totalClientsEver !== null && <> · {totalClientsEver.toLocaleString('pt-BR')} {totalClientsEver === 1 ? 'cliente' : 'clientes'}{unidadeRecortada || recorteProprio ? ' da rede' : ''}</>}
            {unidadeRecortada && (
              <> · <Link href={hrefDaRede} style={{ color: 'var(--brand)', fontWeight: 700 }}>Ver a rede inteira</Link></>
            )}
          </p>
          {!hasAlerts && (
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '5px 10px', borderRadius: 'var(--radius-chip-token)', marginTop: 8,
              background: 'var(--success-bg)', border: '1.5px solid var(--success-border)',
            }}>
              <CheckCircle2 size={11} color="var(--success)" />
              <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--success)' }}>
                Tudo em ordem
              </span>
            </div>
          )}
        </div>
        {/* A3 da 75ª (princípio 7): sem número nenhum, o período não muda nada na tela. */}
        {hasAnyWidget && <PeriodSelector data-tour="dashboard-periodo" current={currentPeriod} fromDate={customFrom} toDate={customTo} />}
      </div>

      {/* D6 da 75ª: quem está sem cargo vê o aviso mesmo com a vista pessoal de quem atende (era assim até a 74ª). */}
      {/* D1 da 76ª (CG-28): quem abre um módulo sem quadro aqui (só o PDV) não lê que o cargo não abre nada. */}
      {(!hasAnyWidget || semCargo) && <DashboardEmptyState userName={userName} shortcuts={shortcuts} semCargo={semCargo}
        semAcesso={ALL_MODULES.every(m => !can(m))} />}

      {avisoDosAbertos}

      {/* -- KPI cards -- */}
      {(veCartoesDeDinheiro || can('agenda') || can('clients')) && (
      <div className="kpi-grid-auto" style={{ gap: 16 }}>
        {veCartoesDeDinheiro && <KpiCard
          brand
          label={recorteProprio ? `Minha receita ${rotulo.doPeriodo}` : `Receita bruta ${rotulo.doPeriodo}`}
          dica={DEFINICOES.receita}
          value={totalRevenue}
          format="brl"
          delta={deltaRevenue}
          semBase={prevRevenue === 0}
          anterior={anterior}
          icon={<TrendingUp size={16} color="var(--surface)" />}
        />}
        {can('financial') && !recorteProprio && <KpiCard
          // A54: o cartão é o CAIXA (decisão 5d) e o nome diz isso — o "Custo do
          // lucro" do gráfico soma também os insumos, os produtos vendidos, as taxas
          // da maquininha e as comissões (2026-11-04).
          label={`Despesas pagas ${rotulo.doPeriodo}`}
          dica={DEFINICOES.despesa}
          value={totalCost}
          format="brl"
          sobre={<span data-base-das-despesas>É o caixa; o custo do gráfico soma também os insumos.</span>}
          icon={<TrendingDown size={16} color="var(--brand)" />}
        />}
        {can('agenda') && <KpiCard
          label="Atendimentos"
          dica={DEFINICOES.atendimentos}
          value={totalAppointments}
          format="int"
          sobre={`Os concluídos ${rotulo.noPeriodo}.`}
          delta={deltaAppointments}
          semBase={prevAppointments === 0}
          anterior={anterior}
          icon={<Calendar size={16} color="var(--brand)" />}
        />}
        {/* "Novos clientes" só na rede (o Heitor, 18/11): no recorte de uma unidade, o número não existe. */}
        {can('clients') && newClients !== null && <KpiCard
          label="Novos clientes"
          dica={DEFINICOES.novosClientes}
          value={newClients}
          format="int"
          sub={totalClientsEver === null ? undefined : `${totalClientsEver.toLocaleString('pt-BR')} ${unidadeRecortada ? 'clientes da rede' : 'no total'}`}
          delta={deltaNewClients}
          semBase={prevNewClients === 0}
          anterior={anterior}
          icon={<Users size={16} color="var(--brand)" />}
        />}
        {/* R61 (o Heitor, 30/11): o ticket é métrica, não operação financeira — vai a quem vê os cartões. */}
        {<KpiCard
          label="Ticket médio"
          dica={DEFINICOES.ticket}
          value={ticketMedio}
          format="brl"
          sobre={<span data-conta-do-ticket>{`Pago pelas clientes ÷ ${clientesQuePagaram} ${clientesQuePagaram === 1 ? 'cliente que pagou' : 'clientes que pagaram'}.`}</span>}
          icon={<Zap size={16} color="var(--brand)" />}
        />}
      </div>
      )}

      {/* -- Middle: ranking + hoje -- */}
      {(veDinheiro || can('agenda') || can('stock')) && (
      <div className="grid-stack-md" style={{ display: 'grid', gridTemplateColumns: '7fr 3fr', gap: 16 }}>

        {/* A vista pessoal: a evolução só da receita DELA — sem o custo, o
            lucro e o ranking de unidades, que são o dinheiro da rede (D7). */}
        {veDinheiro && recorteProprio && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <EvolutionChart data={evolutionData} monthLabel={monthLabel} granularity={granularity} soReceita />
        </div>
        )}

        {/* Ranking de unidades + gráfico de evolução (com o lucro). */}
        {veDinheiro && !recorteProprio && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {/* Gráfico animado */}
          <EvolutionChart data={evolutionData} monthLabel={monthLabel} granularity={granularity} />

          {/* O ranking de unidades: o dinheiro e a agenda de cada unidade. */}
          {!umaUnidade && (<>
          <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {/* "Novos clientes" só na rede (o Heitor, 18/11: "o cliente é da rede"): o
                ranking não tem a coluna "Novos" — a cliente não é de uma unidade (A44 da 24ª). */}
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.rankingDeUnidades}>Ranking de unidades</ComDica></span>
            <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>{monthLabel}</span>
          </div>

          <div className="table-wrap">
          {/* `cards-mobile`: sete colunas nao cabem em 390px, e a tabela
              ganhava rolagem propria DENTRO do card -- rolar dentro de um card
              e pior do que rolar a pagina. No celular cada filial vira um
              bloco com rotulo e valor. */}
          <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {['#', 'Unidade', 'Receita', 'Atend.', 'Ticket médio', ''].map((h, i) => (
                  <th key={i} style={{
                    padding: i === 0 ? '9px 8px 9px 18px' : '9px 16px',
                    textAlign: i <= 1 ? 'left' : 'right',
                    fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)',
                    letterSpacing: '0.06em', textTransform: 'uppercase',
                    width: i === 0 ? 32 : i === 5 ? 56 : undefined,
                  }}>{h === 'Ticket médio' ? (
                    // D15 da 28ª (TM-02; design.md, "A explicação mora na dica"): a conta da coluna.
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {h}
                      <Dica rotulo="Sobre: Ticket médio por unidade">
                        Pago pelas clientes ÷ as clientes que pagaram na unidade, no período (não é a receita ÷ os atendimentos).
                      </Dica>
                    </span>
                  ) : h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedStats.map((b, i) => {
                const pct = maxRevenue > 0 ? (b.revenue / maxRevenue) * 100 : 0
                return (
                  <tr
                    key={b.id}
                    style={{ borderBottom: i < sortedStats.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}
                  >
                    <td data-label="" className="so-desktop" style={{ padding: '13px 8px 13px 18px', fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: 'var(--text-faint)', width: 32 }}>
                      {i + 1}
                    </td>
                    <td data-label="" style={{ padding: '13px 16px', maxWidth: 220 }}>
                      {/* O drill-down da rede (J-54): o dashboard recortado a ela. */}
                      <Link href={`/admin/dashboard?unidade=${b.slug}`} title="Ver o dashboard desta unidade"
                        style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', display: 'block', textDecoration: 'none' }}>{b.name}</Link>
                      {/* mini bar */}
                      <div style={{ marginTop: 5 }}>
                        <AnimatedBar pct={pct} color="var(--brand)" height={3} maxWidth={160} />
                      </div>
                    </td>
                    <td data-label="Receita" data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 700, color: b.revenue > 0 ? 'var(--success)' : 'var(--text-faint)', whiteSpace: 'nowrap' }}>
                      {fmtBRL(b.revenue)}
                    </td>
                    <td data-label="Atend." data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
                      {b.appointments}
                    </td>
                    <td data-label="Ticket médio" data-par style={{ padding: '13px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {b.ticketMedio > 0 ? (
                        <span data-conta-do-ticket-por-unidade
                          title={b.clientesQuePagaram ? `Pago pelas clientes ÷ ${b.clientesQuePagaram} ${b.clientesQuePagaram === 1 ? 'cliente que pagou' : 'clientes que pagaram'}` : undefined}>
                          {fmtBRL(b.ticketMedio)}
                        </span>
                      ) : '—'}
                    </td>
                    <td data-label="" style={{ padding: '13px 16px', textAlign: 'right' }}>
                      {/* A única saída de portal que sobrou, e de propósito: aqui
                          a intenção É entrar na unidade. Agenda, estoque,
                          financeiro e checkout resolvem dentro de /admin. O
                          rótulo diz o que acontece, em vez de um "Ver" que
                          trocava o portal sem avisar. */}
                      <a
                        href={`/${b.slug}/dashboard`}
                        title={`Abrir o portal da unidade ${b.name}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}
                      >
                        Abrir unidade <ExternalLink size={10} />
                      </a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {sortedStats.length === 0 && (
            <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
              Nenhuma unidade ativa.
            </div>
          )}
          </div>
          </>)}
        </div>
        )}

        {/* Coluna direita: Hoje na rede + Estoque */}
        {(can('agenda') || can('stock')) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Hoje na rede */}
        {can('agenda') && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Clock size={14} color="var(--text-muted)" />
              <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.hojeNaAgenda}>{umaUnidade ? 'Hoje' : 'Hoje na rede'}</ComDica></span>
            </div>
            <AnimatedNum
              value={todayTotal}
              format="int"
              style={{
                fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em',
                color: todayTotal > 0 ? 'var(--brand)' : 'var(--text-faint)',
              }}
            />
          </div>
          {todayByBranch.length === 0 ? (
            // Vazio em UMA linha, ícone ao lado do texto. Empilhado e
            // centralizado, este estado ocupava a altura de quatro unidades
            // listadas — e como a coluna da direita é mais curta que a
            // esquerda, o branco do card somava ao branco do fim da coluna.
            <div style={{
              padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 9,
            }}>
              <CheckCircle2 size={16} color="var(--text-faint)" style={{ flexShrink: 0 }} />
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Nenhum agendamento para hoje</p>
            </div>
          ) : umaUnidade ? (
            // A14 da 37ª (UU-01; E1, decisão do Claude, 27/11): com uma unidade
            // (ou recortado a uma), a linha dela repetia o nome e o total do
            // cabeçalho — fica só a conta do dia.
            // A linha é uma só (a unidade da rede, ou a do recorte).
            <div data-hoje-da-unidade-unica style={{ padding: '13px 18px', display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
              <StatusPill label="ag."    count={todayByBranch[0]!.scheduled}  colorKey="scheduled"  />
              <StatusPill label="conf."  count={todayByBranch[0]!.confirmed}  colorKey="confirmed"  />
              <StatusPill label="em at." count={todayByBranch[0]!.inProgress} colorKey="inProgress" />
              <StatusPill label="ok"     count={todayByBranch[0]!.completed}  colorKey="completed"  />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {[...todayByBranch]
                .sort((a, b) => b.total - a.total)
                .map((b, i) => (
                  <div
                    key={b.id}
                    style={{
                      padding: '13px 18px',
                      borderBottom: i < todayByBranch.length - 1 ? '1px solid var(--hairline)' : 'none',
                      display: 'flex', flexDirection: 'column', gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <a
                        href={`/admin/agenda?unidade=${b.slug}`}
                        style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', textDecoration: 'none' }}
                      >
                        {b.name}
                      </a>
                      <AnimatedNum value={b.total} format="int" style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }} />
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
                      <StatusPill label="ag."    count={b.scheduled}  colorKey="scheduled"  />
                      <StatusPill label="conf."  count={b.confirmed}  colorKey="confirmed"  />
                      <StatusPill label="em at." count={b.inProgress} colorKey="inProgress" />
                      <StatusPill label="ok"     count={b.completed}  colorKey="completed"  />
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
        )}

        {/* Card indicador de estoque */}
        {can('stock') && (() => {
          const cfg = {
            healthy:  { label: 'Saudável',   bg: 'var(--success-bg)', border: 'var(--success-border)', dot: 'var(--success)', text: 'var(--success)' },
            warning:  { label: 'Atenção',    bg: 'var(--warning-soft)', border: 'var(--warning-border)', dot: 'var(--warning)', text: 'var(--warning)' },
            critical: { label: 'Emergência', bg: 'var(--danger-soft)', border: 'var(--danger-border)', dot: 'var(--danger)', text: 'var(--danger)' },
          }[stockStatus]
          return (
            // `flex: 1` fecha a coluna na mesma altura da esquerda. A direita
            // tem menos conteúdo — gráfico e ranking de unidades somam bem mais
            // que dois cards —, e a sobra virava uma faixa nude de uns 200px
            // ao lado do ranking: a "coluna em branco". Com o card ocupando o
            // que resta, as duas colunas terminam juntas e o respiro fica
            // dentro de uma borda, que é o que o olho lê como acabado.
            <div className="card" style={{ padding: 0, overflow: 'hidden', flex: 1 }}>
              {/* Header */}
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Package size={14} color="var(--text-muted)" />
                  <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>Estoque</span>
                </div>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '3px 10px', borderRadius: 'var(--radius-chip-token)',
                  background: cfg.bg, border: `1.5px solid ${cfg.border}`,
                }}>
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
                  <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: cfg.text }}>{cfg.label}</span>
                </div>
              </div>

              {/* Giro */}
              <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}><ComDica dica={DEFINICOES.consumoNosAtendimentos}>Giro {rotulo.doPeriodo}</ComDica></span>
                <AnimatedNum value={stockTurnover} format="brl" style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }} />
              </div>

              {/* Zerados */}
              <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}><ComDica dica={DEFINICOES.produtosZerados}>Produtos zerados</ComDica></span>
                <AnimatedNum value={zeroStockCount} format="int" style={{
                  fontSize: 'var(--text-base-sz)', fontWeight: 800, letterSpacing: '-0.01em',
                  color: zeroStockCount > 0 ? 'var(--danger)' : 'var(--text-faint)',
                }} />
              </div>

              {/* Estoque baixo */}
              <div style={{ padding: '13px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}><ComDica dica={DEFINICOES.estoqueBaixo}>Estoque baixo</ComDica></span>
                <AnimatedNum value={lowStockCount} format="int" style={{
                  fontSize: 'var(--text-base-sz)', fontWeight: 800, letterSpacing: '-0.01em',
                  color: lowStockCount > 0 ? 'var(--warning)' : 'var(--text-faint)',
                }} />
              </div>
            </div>
          )
        })()}

        </div>
        )}{/* fim coluna direita */}
      </div>
      )}

      {/* -- Lotes vencendo (A41 da 7ª) -- */}
      {can('stock') && <LotesVencendo lotes={lotesVencendo} agora={agora} fuso={fusoDaTela} />}

      {/* -- Alertas -- */}
      {((can('procedures') && pendingPlans.length > 0) || (can('stock') && lowStockItems.length > 0)) && (
        <div className={(can('procedures') && pendingPlans.length > 0) && (can('stock') && lowStockItems.length > 0) ? 'rg-2' : undefined} style={{ gap: 16 }}>

          {/* Planos propostos: a cliente vai pensar (o aceite é na página do plano; o dinheiro, no PDV) */}
          {can('procedures') && pendingPlans.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden', border: '1.5px solid var(--warning-border)' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--warning-border)', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--warning-soft)' }}>
                <ClipboardList size={14} color="var(--warning)" />
                <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--warning)' }}>
                  Planos propostos — a cliente vai pensar
                </span>
                <span style={{
                  marginLeft: 'auto', fontSize: 'var(--text-2xs)', fontWeight: 800,
                  background: 'var(--warning)', color: 'var(--surface)',
                  padding: '2px 8px', borderRadius: 10,
                }}>
                  {totalDePlanos}
                </span>
              </div>
              <div>
                {pendingPlans.slice(0, 5).map((p, i) => (
                  <div
                    key={p.id}
                    style={{
                      padding: '11px 18px',
                      borderBottom: i < Math.min(pendingPlans.length, 5) - 1 ? '1px solid var(--hairline)' : 'none',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.clientName}
                      </p>
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {p.branchName} · {haQuantoTempo(p.createdAt)}
                      </p>
                    </div>
                    {/* D12 da 39ª: a página do plano é do Atendimento em Ver (PL-01). */}
                    {can('atendimento') && (
                      <a
                        href={`/admin/planejamentos/${p.id}`}
                        style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--warning)', textDecoration: 'none', whiteSpace: 'nowrap' }}
                      >
                        Ver o plano →
                      </a>
                    )}
                  </div>
                ))}
                {totalDePlanos > 5 && (
                  <div style={{ padding: '10px 18px', borderTop: '1px solid var(--hairline)', fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', textAlign: 'center' }}>
                    +{totalDePlanos - Math.min(pendingPlans.length, 5)} mais
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Estoque crítico */}
          {can('stock') && lowStockItems.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden', border: '1.5px solid var(--danger-border)' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--danger-border)', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--danger-soft)' }}>
                <Package size={14} color="var(--danger)" />
                <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--danger)' }}>
                  Estoque crítico
                </span>
                {/* D22 da 31ª (princípio 3): o "Estoque baixo" do quadro Estoque conta PRODUTOS; esta lista,
                    um produto em cada unidade — o mesmo produto em duas unidades são duas linhas. */}
                <Dica rotulo="O que a lista conta">
                  Cada linha é um produto numa unidade, no mínimo, abaixo dele ou sem estoque (com mínimo cadastrado). O mesmo produto em duas unidades aparece duas vezes; o “Estoque baixo” e os “Produtos zerados” do quadro Estoque contam cada produto uma vez.
                </Dica>
                <span style={{
                  marginLeft: 'auto', fontSize: 'var(--text-2xs)', fontWeight: 800,
                  background: 'var(--danger)', color: 'var(--surface)',
                  padding: '2px 8px', borderRadius: 10,
                }}>
                  {totalDoEstoqueCritico}
                </span>
              </div>
              <div>
                {lowStockItems.slice(0, 5).map((item, i) => (
                  <div
                    key={`${item.productName}-${item.branchName}`}
                    style={{
                      padding: '11px 18px',
                      borderBottom: i < Math.min(lowStockItems.length, 5) - 1 ? '1px solid var(--hairline)' : 'none',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.productName}
                      </p>
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {item.branchName} · {item.saldo} · mín. {item.minimo} · {item.situacao}
                      </p>
                    </div>
                    <a
                      href={`/admin/estoque?unidade=${item.branchSlug}`}
                      style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--danger)', textDecoration: 'none', whiteSpace: 'nowrap' }}
                    >
                      Ver →
                    </a>
                  </div>
                ))}
                {totalDoEstoqueCritico > 5 && (
                  <div style={{ padding: '10px 18px', borderTop: '1px solid var(--hairline)', fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', textAlign: 'center' }}>
                    +{totalDoEstoqueCritico - 5} mais
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}


      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: APROVEITAMENTO (ind-13: concluídos ÷ marcados — a
          "Ocupação" do dashboard da unidade é outra conta, horas ocupadas ÷
          horas livres; conta outra, nome outro)
      ══════════════════════════════════════════════════════════════ */}
      {can('agenda') && (<>
      <SectionHeader title={umaUnidade ? 'Aproveitamento' : 'Aproveitamento por unidade'} />

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span>Taxa de aproveitamento</span>
              <Dica rotulo={DEFINICOES.aproveitamento.rotulo}>
                {DEFINICOES.aproveitamento.texto}
                {/* Era a legenda ao lado do título (2026-11-16: a explicação mora na dica). */}
                <span data-conta-do-aproveitamento style={{ display: 'block', marginTop: 6 }}>Horários passados concluídos ÷ total marcado.</span>
              </Dica>
            </span>
          </div>
          <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>{monthLabel}</span>
        </div>

        {branchOccupancy.length === 0 ? (
          <p style={{ padding: '24px 20px', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            Sem agendamentos registrados no período.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {branchOccupancy.map((b, i) => {
              const pct    = b.occupancyPct
              const color  = pct >= 80 ? 'var(--success)' : pct >= 60 ? 'var(--warning)' : 'var(--danger)'
              const barBg  = pct >= 80 ? 'var(--success-soft)' : pct >= 60 ? 'var(--warning-soft)' : 'var(--danger-soft)'
              return (
                <div
                  key={b.slug}
                  className="occupancy-row"
                  style={{
                    padding: '14px 20px',
                    borderBottom: i < branchOccupancy.length - 1 ? '1px solid var(--hairline)' : 'none',
                    display: 'grid',
                    gridTemplateColumns: '180px 1fr 120px 200px',
                    alignItems: 'center',
                    gap: 20,
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                  onMouseLeave={e => (e.currentTarget.style.background = '')}
                >
                  {/* Nome */}
                  <a
                    href={`/admin/agenda?unidade=${b.slug}`}
                    className="occ-name"
                    style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', textDecoration: 'none' }}
                  >
                    {b.name}
                  </a>

                  {/* Barra */}
                  <div className="occ-bar">
                    <AnimatedBar pct={pct} color={color} height={8} borderRadius={4} />
                  </div>

                  {/* % */}
                  <div className="occ-pct" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AnimatedNum value={pct} format="pct" style={{
                      fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em',
                      color,
                    }} />
                    <span style={{
                      fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 6px', borderRadius: 6,
                      background: barBg, color,
                    }}>
                      {pct >= 80 ? 'Alta' : pct >= 60 ? 'Média' : 'Baixa'}
                    </span>
                  </div>

                  {/* Detalhes */}
                  <div className="occ-details" style={{ display: 'flex', gap: 12, fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                    <span style={{ color: 'var(--success)', fontWeight: 700 }}>{b.completed} concluídos</span>
                    <span>{b.cancelled} cancelados</span>
                    <span>{b.noShow} no-show</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      </>)}

      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: PROCEDIMENTOS
      ══════════════════════════════════════════════════════════════ */}
      {can('procedures') && (<>
      <SectionHeader title="Procedimentos" />

      <div className="kpi-grid cards-1-col" style={{ gap: 16 }}>

        {/* Ranking - Procedimentos realizados */}
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.execucoes}>Ranking — Procedimentos realizados</ComDica></span>
          </div>
          {topProcedures.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem dados de procedimentos no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topProcedures.map((p, i) => (
                <MiniBarRow
                  key={i} rank={i + 1} name={p.name}
                  label={`${p.count} atend.`} pct={p.pct}
                />
              ))}
            </div>
          )}
        </div>

        {/* Ranking - Recorrência */}
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.recorrenciaDoProcedimento}>Ranking — Recorrência</ComDica></span>
          </div>
          {topRecurring.filter(p => p.repeatVisits > 0).length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem retornos no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {(() => {
                const filtered = topRecurring.filter(p => p.repeatVisits > 0)
                const maxV = filtered[0]?.repeatVisits ?? 1
                return filtered.map((p, i) => (
                  <MiniBarRow
                    key={i} rank={i + 1} name={p.name}
                    label={`${p.repeatVisits} retorno${p.repeatVisits !== 1 ? 's' : ''}`}
                    pct={(p.repeatVisits / maxV) * 100}
                  />
                ))
              })()}
            </div>
          )}
        </div>

        {/* Receita por procedimento: na vista pessoal, a dos atendimentos dela. */}
        {/* Ranking - Procedimentos pela receita PAGA dos atendimentos (D3 da 5ª); só com o dinheiro (D2). */}
        {veDinheiro && <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>Ranking — Procedimentos por receita dos atendimentos<Dica rotulo={dicaDaReceitaDosAtendimentos(fidelidadeLigada).rotulo}>{dicaDaReceitaDosAtendimentos(fidelidadeLigada).texto}</Dica></span>
          </div>
          {topProceduresByRevenue.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem dados de receita no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topProceduresByRevenue.map((p, i) => (
                <MiniBarRow
                  key={i} rank={i + 1} name={p.name}
                  label={p.revenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} pct={p.pct}
                />
              ))}
            </div>
          )}
        </div>}

        {/* Ranking - Procedimentos por margem: o custo do catálogo, da rede —
            fora da vista pessoal (D7). */}
        {veDinheiro && !recorteProprio && (<>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.margemDoProcedimento}>Ranking — Procedimentos por margem</ComDica></span>
          </div>
          {procedureMargins.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '20px 18px' }}>
              Sem custo cadastrado nos procedimentos.
            </p>
          ) : (
            <div className="table-wrap">
            {/* A13: o card é estreito (1/4 da linha); colunas de largura fixa e o
                nome com reticências — a coluna Margem saía cortada ("MARGE"). */}
            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
              <colgroup><col /><col style={{ width: '38%' }} /><col style={{ width: '27%' }} /></colgroup>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Procedimento', 'Preço', 'Margem'].map(h => (
                    <th key={h} style={{
                      padding: '9px 10px', textAlign: h === 'Procedimento' ? 'left' : 'right', whiteSpace: 'nowrap',
                      fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)',
                      letterSpacing: '0.06em', textTransform: 'uppercase',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {procedureMargins.map((p, i) => (
                  <tr
                    key={i}
                    style={{ borderBottom: i < procedureMargins.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}
                  >
                    <td style={{ padding: '11px 10px', fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)' }}>
                      <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </span>
                    </td>
                    <td style={{ padding: '11px 10px', textAlign: 'right', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {p.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </td>
                    <td style={{ padding: '11px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <span style={{
                        fontSize: 'var(--text-sm-sz)', fontWeight: 800,
                        color: p.marginPct >= 70 ? 'var(--success)' : p.marginPct >= 40 ? 'var(--warning)' : 'var(--danger)',
                      }}>
                        {p.marginPct.toFixed(1).replace('.', ',')}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        </>)}

      </div>

      {/* Os dois cards de avaliação saem da grade de quatro colunas.
          Eram o 5º e o 6º item de uma grade de 4: a segunda linha nascia com
          metade vazia à direita, e em 1920px isso é meia tela de branco. Numa
          grade de duas, a linha fecha — e a largura dobrada cai bem para um
          card que mostra nome, nota e número de avaliações lado a lado. */}
      <div className="rg-2 cards-1-col" style={{ gap: 16, marginTop: 16 }}>

        {/* Procedimentos melhor avaliados */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--success-bg)' }}>
            <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--success)' }}>★ Procedimentos melhor avaliados<Dica rotulo="Sobre a nota dos procedimentos">{TEXTO_DA_NOTA_DO_PROCEDIMENTO}</Dica></span>
          </div>
          {bestRatedProcedures.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '20px 18px' }}>Sem avaliações no período.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {bestRatedProcedures.map((p, i) => (
                  <tr key={i} style={{ borderBottom: i < bestRatedProcedures.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <td style={{ padding: '10px 14px', width: 28 }}><span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text-faint)' }}>{i + 1}</span></td>
                    <td style={{ padding: '10px 8px', fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)' }}>{p.name}</td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}><RatingBadge value={p.avgRating} /></td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{p.count} aval.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Procedimentos pior avaliados */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--danger-soft)' }}>
            <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--danger)' }}><ComDica dica={{ rotulo: 'Sobre a nota dos procedimentos pior avaliados', texto: TEXTO_DA_NOTA_DO_PROCEDIMENTO }}>⚠ Procedimentos pior avaliados</ComDica></span>
          </div>
          {worstRatedProcedures.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '20px 18px' }}>{bestRatedProcedures.length > 0 ? 'Nenhum outro procedimento avaliado no período.' : 'Sem avaliações no período.'}</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {worstRatedProcedures.map((p, i) => (
                  <tr key={i} style={{ borderBottom: i < worstRatedProcedures.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <td style={{ padding: '10px 14px', width: 28 }}><span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text-faint)' }}>{i + 1}</span></td>
                    <td style={{ padding: '10px 8px', fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)' }}>{p.name}</td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}><RatingBadge value={p.avgRating} /></td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{p.count} aval.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

      </div>
      </>)}

      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: PROFISSIONAIS
      ══════════════════════════════════════════════════════════════ */}
      {can('team') && (<>
      <SectionHeader title="Profissionais" />

      {/* Três colunas, não quatro: são três rankings e dois cards de
          avaliação. Em quatro colunas o quinto card ficava sozinho na segunda
          linha, com três quartos de branco ao lado. */}
      <div className="rg-3 cards-1-col" style={{ gap: 16 }}>

        {/* Ranking — Mais solicitados */}
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.atendimentosPorProfissional}>Ranking — Mais solicitados</ComDica></span>
          </div>
          {topProfessionals.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem dados no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topProfessionals.map((p, i) => (
                <MiniBarRow key={i} rank={i + 1} name={p.name} label={`${p.count} atend.`} pct={p.pct} accent="var(--info)" />
              ))}
            </div>
          )}
        </div>

        {/* Ranking — Vendas (a receita de cada um; na vista pessoal, só a linha dela). Só com o dinheiro (D2). */}
        {veDinheiro && <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>Ranking — Profissionais por receita dos atendimentos<Dica rotulo={dicaDaReceitaDosAtendimentos(fidelidadeLigada).rotulo}>{dicaDaReceitaDosAtendimentos(fidelidadeLigada).texto}</Dica></span>
          </div>
          {topProfessionalsByRevenue.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem dados no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topProfessionalsByRevenue.map((p, i) => (
                <MiniBarRow
                  key={i} rank={i + 1} name={p.name}
                  label={p.revenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  pct={p.pct} accent="var(--info)"
                />
              ))}
            </div>
          )}
        </div>}

        {/* Ranking — Comissão: é do financeiro de todos, não da equipe. */}
        {verComissoesDaEquipe && <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.comissaoNoPeriodo}>Ranking — Comissão</ComDica></span>
          </div>
          {topProfessionalsByCommission.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem comissões no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topProfessionalsByCommission.map((p, i) => (
                <MiniBarRow
                  key={i} rank={i + 1} name={p.name}
                  label={p.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  pct={p.pct} accent="var(--info)"
                />
              ))}
            </div>
          )}
        </div>}

      </div>

      {/* Os dois de avaliação, lado a lado e fechando a linha. */}
      <div className="rg-2 cards-1-col" style={{ gap: 16, marginTop: 16 }}>

        {/* Melhor avaliados */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--success-bg)' }}>
            <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--success)' }}><ComDica dica={DEFINICOES.notaDoProfissional}>★ Melhor avaliados</ComDica></span>
          </div>
          {bestRatedPros.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '20px 18px' }}>Sem avaliações no período.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {bestRatedPros.map((p, i) => (
                  <tr key={i} style={{ borderBottom: i < bestRatedPros.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <td style={{ padding: '10px 14px', width: 28 }}><span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text-faint)' }}>{i + 1}</span></td>
                    <td style={{ padding: '10px 8px', fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)' }}>{p.name}</td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}><RatingBadge value={p.avgRating} /></td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{p.count} aval.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pior avaliados */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--danger-soft)' }}>
            <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--danger)' }}><ComDica dica={DEFINICOES.notaDoProfissional}>⚠ Pior avaliados</ComDica></span>
          </div>
          {worstRatedPros.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '20px 18px' }}>{bestRatedPros.length > 0 ? 'Ninguém mais foi avaliado no período.' : 'Sem avaliações no período.'}</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {worstRatedPros.map((p, i) => (
                  <tr key={i} style={{ borderBottom: i < worstRatedPros.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <td style={{ padding: '10px 14px', width: 28 }}><span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text-faint)' }}>{i + 1}</span></td>
                    <td style={{ padding: '10px 8px', fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)' }}>{p.name}</td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}><RatingBadge value={p.avgRating} /></td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{p.count} aval.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      </>)}

      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: CLIENTES
      ══════════════════════════════════════════════════════════════ */}
      {can('clients') && (<>
      <SectionHeader title="Clientes" />

      <div className="grid-stack-md" style={{ display: 'grid', gridTemplateColumns: veDinheiro ? '2fr 1fr 1fr 1fr' : '1fr 1fr 1fr', gap: 16 }}>

        {/* Ranking — Valor gasto (na vista pessoal, o que as clientes dela pagaram pelos atendimentos dela) */}
        {veDinheiro && <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
            {/* Recortado a uma unidade, o ranking é o que as clientes fizeram NELA
                (o pago e os atendimentos da unidade); na rede, o todo — e o título diz. */}
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.gastoPorCliente}>Ranking — Valor gasto{unidadeRecortada ? ' nesta unidade' : ''}</ComDica></span>
          </div>
          {topClients.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '24px 20px' }}>Sem dados de clientes no período.</p>
          ) : (
            <div className="table-wrap">
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {/* Valor gasto ÷ atendimentos: o PAGO pelos concluídos, não o ticket médio
                      (receita de serviço ÷ cobrados, que é o da ficha). Outra conta, outro nome (D11). */}
                  {['#', 'Cliente', 'Valor gasto', 'Atend.', 'Média por atend.'].map((h, i) => (
                    <th key={h} style={{
                      padding: i === 0 ? '9px 8px 9px 18px' : '9px 16px',
                      textAlign: i <= 1 ? 'left' : 'right',
                      fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)',
                      letterSpacing: '0.06em', textTransform: 'uppercase',
                      width: i === 0 ? 32 : undefined,
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {topClients.map((c, i) => {
                  // A conta mora em lib/metrics (§13.1); a tela só formata.
                  const ticketC = mediaPorAtendimento({ totalSpent: c.totalSpent, appointments: c.appointmentCount }) ?? 0
                  return (
                    <tr key={c.id}
                      style={{ borderBottom: i < topClients.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                      onMouseLeave={e => (e.currentTarget.style.background = '')}>
                      <td style={{ padding: '12px 8px 12px 18px', fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: 'var(--text-faint)', width: 32 }}>{i + 1}</td>
                      <td style={{ padding: '12px 16px', fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{c.name}</td>
                      <td style={{ padding: '12px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--success)', whiteSpace: 'nowrap' }}>
                        {c.totalSpent.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>{c.appointmentCount}</td>
                      <td style={{ padding: '12px 16px', textAlign: 'right', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {ticketC > 0 ? ticketC.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>}

        {/* Ranking — Recorrência */}
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.recorrenciaDaCliente}>Ranking — Recorrência{unidadeRecortada ? ' nesta unidade' : ''}</ComDica></span>
          </div>
          {topClientsByRecurrence.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Sem dados no período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topClientsByRecurrence.map((c, i) => (
                <MiniBarRow key={i} rank={i + 1} name={c.name}
                  label={`${c.count} atend.`} pct={c.pct} />
              ))}
            </div>
          )}
        </div>

        {/* Faixa etária — pizza */}
        <div className="card" style={{ padding: '18px 20px' }}>
          <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', display: 'block', marginBottom: 12 }}>
            <ComDica dica={DEFINICOES.faixaEtaria}>Faixa etária</ComDica>
          </span>
          {clientAgeGroups.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>
              Sem data de nascimento cadastrada.
            </p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie
                    data={clientAgeGroups}
                    cx="50%" cy="50%"
                    innerRadius={42} outerRadius={72}
                    paddingAngle={3}
                    dataKey="count"
                    nameKey="label"
                    animationBegin={0}
                    animationDuration={900}
                  >
                    {clientAgeGroups.map((_, i) => (
                      <Cell key={i} fill={AGE_PIE_COLORS[i % AGE_PIE_COLORS.length]} stroke="var(--surface)" strokeWidth={2} />
                    ))}
                  </Pie>
                  <RechartsTip
                    formatter={(value, name) =>
                      [`${value} cliente${Number(value) !== 1 ? 's' : ''}`, String(name)]
                    }
                    contentStyle={{
                      fontSize: 'var(--text-2xs)', borderRadius: 6,
                      border: '1px solid var(--border)',
                      boxShadow: 'none',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
                {clientAgeGroups.map((g, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <div style={{
                        width: 8, height: 8, borderRadius: 2, flexShrink: 0,
                        background: AGE_PIE_COLORS[i % AGE_PIE_COLORS.length],
                      }} />
                      <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text)' }}>{g.label}</span>
                    </div>
                    <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {g.count} · {g.pct.toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Ranking — Localização */}
        {/* Coluna em flex: com a fileira alinhada por altura, o "sem cidade
            cadastrada" ficava colado no título e o resto do card era branco.
            Em `margin: auto` a frase ocupa o meio do espaço que sobra, que é
            onde o olho procura um estado vazio. */}
        <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.cidadesDasClientes}>Ranking — Localização</ComDica></span>
          </div>
          {topClientsByLocation.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 'auto 0' }}>Sem cidade cadastrada.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {topClientsByLocation.map((l, i) => (
                <MiniBarRow key={i} rank={i + 1} name={l.city}
                  label={`${l.count} cliente${l.count !== 1 ? 's' : ''}`} pct={l.pct} />
              ))}
            </div>
          )}
        </div>

      </div>

      {quadrosDeClientes}
      </>)}

      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: HOTMAP
      ══════════════════════════════════════════════════════════════ */}
      {can('clients') && (<>
      <SectionHeader title="Hotmap" />

      <HotmapSection
        rawBranches={hotmapRawBranches}
        rawCepCounts={hotmapRawCepCounts}
        rawCepLtv={hotmapRawCepLtv}
      />
      </>)}

      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: COMERCIAL
      ══════════════════════════════════════════════════════════════ */}
      {can('crm') && (<>
      <SectionHeader title="Comercial" />
      <div className="grid-stack-md" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
        {/* Funil de leads por estágio */}
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{
            marginBottom: 16, display: 'flex', alignItems: 'center',
            justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
          }}>
            <div>
              <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}><ComDica dica={DEFINICOES.funilDeOportunidades}>Funil de oportunidades por etapa</ComDica></span>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginLeft: 10 }}>{monthLabel}</span>
            </div>
            {/* Um funil por vez: as etapas de funis diferentes não se sucedem. */}
            <FunnelSelect funnels={funnels} activeId={activeFunnelId} />
          </div>
          {leadFunnel.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', padding: '16px 0' }}>Nenhum estágio de CRM configurado.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {leadFunnel.map((f, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', minWidth: 120, flexShrink: 0 }}>{f.name}</span>
                  <div style={{ flex: 1, height: 22, borderRadius: 6, background: 'var(--bg-app)', overflow: 'hidden', position: 'relative' }}>
                    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.max((f.count / maxFunnel) * 100, f.count > 0 ? 12 : 0)}%`, background: 'var(--brand)', borderRadius: 6 }} />
                    {f.count > 0 && <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--on-brand)' }}>{f.count}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {/* Taxa de conversão */}
        <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span className="overline"><ComDica dica={DEFINICOES.conversaoDoFunil}>Taxa de conversão</ComDica></span>
          <p style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--brand)', marginTop: 8, lineHeight: 1 }}>
            {conversionRate === null ? '—' : `${conversionRate.toFixed(1).replace('.', ',')}%`}
          </p>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 8 }}>
            {/* A conversão é da OPORTUNIDADE: as que chegaram à etapa de ganho (2026-10-29). */}
            {funilTemGanho
              ? `${leadsGanhos} de ${leadsTotal} ${leadsTotal === 1 ? 'oportunidade ganha' : 'oportunidades ganhas'}`
              : 'Funil sem etapa de ganho'}
          </p>
        </div>
      </div>
      </>)}

      {/* ══════════════════════════════════════════════════════════════
          SEÇÃO: MARKETING
      ══════════════════════════════════════════════════════════════ */}
      {can('marketing') && marketing && (<>
      <SectionHeader title="Marketing" />
      {marketing.connected ? (
        <div className="kpi-grid-auto" style={{ gap: 16 }}>
          {/* O "como se lê" de cada cartão mora na dica (2026-11-16); o "N no total" é dado e fica. */}
          <KpiCard label="Investimento (Meta)" value={marketing.spend} format="brl" sobre="O investido no período." icon={<TrendingUp size={16} color="var(--brand)" />} />
          <KpiCard label="Alcance" value={marketing.reach} format="int" sobre="Pessoas alcançadas no período, cada uma uma vez." icon={<Users size={16} color="var(--brand)" />} />
          <KpiCard label="Campanhas ativas" value={marketing.activeCampaigns} format="int" sobre="As campanhas de anúncio no ar hoje." sub={`${marketing.totalCampaigns} no total`} icon={<Zap size={16} color="var(--brand)" />} />
          <KpiCard label="Notificações ativas" value={marketing.notifActive} format="int" sobre="As campanhas de notificação rodando." icon={<Calendar size={16} color="var(--brand)" />} />
        </div>
      ) : !marketing.comAnuncios ? (
        <div className="kpi-grid-auto" style={{ gap: 16 }}>
          <KpiCard label="Notificações ativas" value={marketing.notifActive} format="int" sobre="As campanhas de notificação rodando." icon={<Calendar size={16} color="var(--brand)" />} />
        </div>
      ) : (
        <div className="card" style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>Conecte o Meta Ads</p>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 4 }}>
              Integre sua conta de anúncios para ver alcance e gasto. {marketing.notifActive} campanha(s) de notificação ativa(s).
            </p>
          </div>
          {/* A1 da 77ª (CLAUDE.md §14: botão que a pessoa não pode usar, a tela esconde). */}
          {mudaAConfigDaRede && <Link href="/admin/settings?tab=integrations" style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none', whiteSpace: 'nowrap' }}>Configurar →</Link>}
        </div>
      )}
      </>)}

    </div>
  )
}

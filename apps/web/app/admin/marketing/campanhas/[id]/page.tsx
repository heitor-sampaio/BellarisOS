import Link from 'next/link'
import { idOu404 } from '@/lib/id-da-rota'
import { ArrowLeft } from 'lucide-react'
import { assertPermission, assertRecurso } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { getCampaignDetail } from '@/actions/meta-campaign'
import { CampaignDetailContent } from '@/components/admin/campaign-detail-content'
import type { DatePreset } from '@/lib/ads/types'
import { SegSelect } from '@/components/shared/seg-select'

export const dynamic = 'force-dynamic'

const PERIODS: { key: DatePreset; label: string }[] = [
  { key: 'today', label: 'Hoje'         },
  { key: '7d',    label: '7 dias'       },
  { key: '30d',   label: '30 dias'      },
  { key: '90d',   label: '90 dias'      },
  { key: 'all',   label: 'Todo período' },
]

const STATUS_COLOR: Record<string, string> = {
  ACTIVE:   'var(--success)',
  PAUSED:   'var(--warning, var(--warning))',
  ARCHIVED: 'var(--text-muted)',
}
const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Ativo', PAUSED: 'Pausado', ARCHIVED: 'Arquivado',
}

function fmtBRL(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }
function fmtPct(v: number) { return v.toFixed(2).replace('.', ',') + '%' }
function fmtNum(v: number) { return v.toLocaleString('pt-BR') }
function fmtRoi(v: number) { return (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + '%' }

function MetricCard({ m }: {
  m: { label: string; fmt: string | null; highlight?: boolean; alert?: string; delta?: number; deltaUnit?: '%' | ' p.p.'; deltaPositiveIsGood?: boolean }
}) {
  const showDelta = m.delta != null && isFinite(m.delta)
  const deltaGood = showDelta
    ? (m.deltaPositiveIsGood === false ? m.delta! < 0 : m.delta! > 0)
    : false
  const deltaNeutral = m.deltaPositiveIsGood == null
  const deltaColor = deltaNeutral ? 'var(--text-muted)' : deltaGood ? 'var(--success)' : 'var(--danger)'
  const deltaSign  = m.delta != null && m.delta > 0 ? '+' : ''

  return (
    <div className="card" style={{ padding: '14px 16px' }}>
      <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: 5 }}>
        {m.label}
      </span>
      {m.fmt != null ? (
        <>
          <span style={{
            fontSize: 20, fontWeight: 800, letterSpacing: 'var(--tracking-tight)',
            color: m.highlight === true ? 'var(--success)' : m.highlight === false ? 'var(--danger)' : 'var(--text)',
          }}>
            {m.fmt}
          </span>
          {showDelta && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 'var(--text-overline)', fontWeight: 700, color: deltaColor, marginTop: 3, marginLeft: 6 }}>
              {m.delta! > 0 ? '↑' : '↓'} {deltaSign}{m.delta!.toFixed(1).replace('.', ',')}{m.deltaUnit ?? '%'}
            </span>
          )}
          {m.alert && (
            <span style={{ display: 'block', fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--warning)', background: 'var(--warning-soft)', borderRadius: 4, padding: '2px 5px', marginTop: 5 }}>
              {m.alert}
            </span>
          )}
        </>
      ) : (
        <span style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)', fontStyle: 'italic', fontWeight: 500 }}>
          Indisponível
        </span>
      )}
    </div>
  )
}

export default async function CampaignDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ period?: string }>
}) {
  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const { period: rawPeriod } = await searchParams
  const period = (rawPeriod as DatePreset) ?? '30d'

  // A action também confere, mas a página monta título e navegação antes dela:
  // toda page.tsx responde pela própria permissão, e não pela do layout acima.
  const ctx = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'anuncios')
  assertPermission(ctx, 'marketing', 'VIEW')

  const result = await getCampaignDetail(id, period)

  if (!result.ok) {
    return (
      <div>
        <Link
          href={`/admin/marketing?view=meta&period=${period}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', textDecoration: 'none', marginBottom: 24 }}
        >
          <ArrowLeft size={14} /> Voltar para campanhas
        </Link>
        <div className="card" style={{ padding: '40px', textAlign: 'center', borderColor: 'var(--danger, var(--danger))' }}>
          <p style={{ color: 'var(--danger, var(--danger))', fontWeight: 700, marginBottom: 6 }}>Erro ao carregar campanha</p>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>{result.error}</p>
        </div>
      </div>
    )
  }

  const { campaign, previousPeriod } = result.data

  const roi = campaign.conversionValue != null && campaign.spend > 0
    ? ((campaign.conversionValue - campaign.spend) / campaign.spend) * 100
    : undefined

  const prevRoi = previousPeriod?.conversionValue != null && (previousPeriod.spend ?? 0) > 0
    ? ((previousPeriod.conversionValue - previousPeriod.spend) / previousPeriod.spend) * 100
    : undefined

  // Sem valor atual OU sem base anterior não há variação. Antes o ROI passava
  // `roi ?? 0` quando não havia dado de conversão, e o card exibia uma queda
  // inventada de 0% contra o ROI anterior.
  function pctDelta(curr: number | undefined, prev: number | undefined): number | undefined {
    if (curr == null || prev == null || prev === 0) return undefined
    return ((curr - prev) / Math.abs(prev)) * 100
  }

  /** Diferença em pontos percentuais, para métricas que já são percentuais. */
  function ppDelta(curr: number | undefined, prev: number | undefined): number | undefined {
    if (curr == null || prev == null) return undefined
    return curr - prev
  }

  type Metric = { label: string; fmt: string | null; highlight?: boolean; alert?: string; delta?: number; deltaUnit?: '%' | ' p.p.'; deltaPositiveIsGood?: boolean }

  const frequency = campaign.reach != null && campaign.reach > 0
    ? campaign.impressions / campaign.reach
    : null

  const deliveryMetrics: Metric[] = [
    { label: 'Gasto',           fmt: fmtBRL(campaign.spend),        delta: pctDelta(campaign.spend, previousPeriod?.spend) },
    { label: 'Impressões',      fmt: fmtNum(campaign.impressions),   delta: pctDelta(campaign.impressions, previousPeriod?.impressions),  deltaPositiveIsGood: true },
    { label: 'Alcance',         fmt: campaign.reach != null ? fmtNum(campaign.reach) : null, delta: pctDelta(campaign.reach ?? 0, previousPeriod?.reach), deltaPositiveIsGood: true },
    { label: 'Frequência',      fmt: frequency != null ? frequency.toFixed(2).replace('.', ',') : null, alert: frequency != null && frequency > 3 ? 'Audiência saturando' : undefined },
    { label: 'CPM',             fmt: fmtBRL(campaign.cpm),           delta: pctDelta(campaign.cpm, previousPeriod?.cpm),                 deltaPositiveIsGood: false },
    { label: 'Cliques no link', fmt: fmtNum(campaign.linkClicks),    delta: pctDelta(campaign.linkClicks, previousPeriod?.linkClicks),   deltaPositiveIsGood: true },
    { label: 'CTR (link)',      fmt: fmtPct(campaign.linkCtr),       delta: pctDelta(campaign.linkCtr, previousPeriod?.linkCtr),         deltaPositiveIsGood: true },
    { label: 'CPC (link)',      fmt: fmtBRL(campaign.linkCpc),       delta: pctDelta(campaign.linkCpc, previousPeriod?.linkCpc),         deltaPositiveIsGood: false },
  ]

  const conversionMetrics: Metric[] = [
    { label: 'Conversões',  fmt: campaign.conversions       != null ? fmtNum(campaign.conversions)       : null, delta: pctDelta(campaign.conversions, previousPeriod?.conversions),           deltaPositiveIsGood: true },
    { label: 'Valor conv.', fmt: campaign.conversionValue   != null ? fmtBRL(campaign.conversionValue)   : null, delta: pctDelta(campaign.conversionValue, previousPeriod?.conversionValue),     deltaPositiveIsGood: true },
    { label: 'Custo/conv.', fmt: campaign.costPerConversion != null ? fmtBRL(campaign.costPerConversion) : null, delta: pctDelta(campaign.costPerConversion, previousPeriod?.costPerConversion), deltaPositiveIsGood: false },
    // ROI já é percentual: a variação é em pontos percentuais.
    { label: 'ROI',         fmt: roi != null ? fmtRoi(roi) : null, highlight: roi != null ? roi >= 0 : undefined, delta: ppDelta(roi, prevRoi), deltaUnit: ' p.p.', deltaPositiveIsGood: true },
  ]

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          <Link
            href={`/admin/marketing?view=meta&period=${period}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', textDecoration: 'none' }}
          >
            <ArrowLeft size={14} /> Voltar para campanhas
          </Link>
          <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', margin: 0 }}>
            {campaign.name}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: STATUS_COLOR[campaign.status] ?? 'var(--text-muted)' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
              {STATUS_LABEL[campaign.status] ?? campaign.status}
            </span>
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>·</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>Meta Ads</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>·</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', fontFamily: 'monospace' }}>{id}</span>
          </div>
        </div>

        {/* Period selector */}
        <SegSelect
          options={PERIODS}
          value={period}
          basePath={`/admin/marketing/campanhas/${id}`}
          paramName="period"
          ariaLabel="Selecionar período"
        />
      </div>

      {/* Metric cards — linha 1: entrega */}
      <div className="kpi-grid-auto" style={{ gap: 10, marginBottom: 10 }}>
        {deliveryMetrics.map(m => <MetricCard key={m.label} m={m} />)}
      </div>

      {/* Metric cards — linha 2: conversões */}
      <div className="kpi-grid-auto" style={{ gap: 10, marginBottom: 24 }}>
        {conversionMetrics.map(m => <MetricCard key={m.label} m={m} />)}
      </div>

      {/* Ad sets, segmentation and ads */}
      <CampaignDetailContent data={result.data} />
    </div>
  )
}

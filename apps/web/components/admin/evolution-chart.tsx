'use client'

import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from 'recharts'
import { numericAxisWidth, rotuloDoEixo, CURVA_DA_EVOLUCAO } from '@/lib/chart-utils'
import { Dica } from '@/components/shared/dica'
import { DEFINICOES } from '@/lib/metrics/definicoes'
import { totaisDaEvolucao } from '@/lib/metrics/evolucao'

export interface ChartPoint {
  day:     number
  /** "03h" ou a data ("04/11") — o tooltip e o eixo (A44). */
  rotulo?: string
  revenue: number
  cost:    number
  profit:  number
}

interface Props {
  data:         ChartPoint[]
  monthLabel:   string
  granularity?: 'hour' | 'day'
  /** A vista pessoal: só a receita DELA — o custo e o lucro são da rede (D7). */
  soReceita?:   boolean
}

const COLORS = {
  revenue: 'var(--brand)',
  cost:    'var(--danger)',
  profit:  'var(--success)',
}

const LABELS: Record<string, string> = {
  revenue: 'Faturamento',
  // A54: o custo do LUCRO (a despesa sem a compra de estoque, mais os insumos
  // e os produtos vendidos) — não é o "Despesas pagas" do caixa.
  cost:    'Custo do lucro',
  profit:  'Lucro',
}

function fmtBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** O eixo em reais (A52 da 9ª: "1,5k", não "2k" ao lado do 2.000). */
const fmtAxis = (v: number) => rotuloDoEixo(v)

/** O que o Recharts entrega ao `content` do Tooltip — só o que é lido aqui. */
interface EntradaDoTooltip { dataKey?: string | number; color?: string; value?: unknown; payload?: { rotulo?: string } }

function CustomTooltip({ active, payload, label }: {
  active?: boolean; payload?: EntradaDoTooltip[]; label?: string | number
}) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-field-token)',
      padding: '12px 16px',
      boxShadow: 'var(--shadow-popover)',
      fontFamily: 'var(--font-sans-custom)',
      minWidth: 180,
    }}>
      <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', margin: '0 0 10px' }}>
        {/* O que o ponto é (A44): "03h" ou a data — era sempre "Dia {eixo}". */}
        {payload[0]?.payload?.rotulo ?? label}
      </p>
      {payload.map(entry => (
        <div key={String(entry.dataKey)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: entry.color, flexShrink: 0 }} />
            <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 600, color: '#666' }}>{LABELS[String(entry.dataKey)]}</span>
          </div>
          <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: entry.color }}>{fmtBRL(Number(entry.value))}</span>
        </div>
      ))}
    </div>
  )
}

export function EvolutionChart({ data, monthLabel, granularity = 'day', soReceita = false }: Props) {
  const series = soReceita ? (['revenue'] as const) : (['revenue', 'cost', 'profit'] as const)
  if (!data.length) {
    return (
      <div style={{ padding: '32px 20px', textAlign: 'center', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
        Sem movimentações no período.
      </div>
    )
  }

  // Os totais da legenda vêm de lib/metrics (§13.1, IND-05): a tela não soma.
  const totals = totaisDaEvolucao(data)
  const yAxisW = numericAxisWidth(data.flatMap(d => series.map(k => d[k])), fmtAxis)
  // A52 da 9ª: o ponto de cada dia (ou hora) à vista — a reta entre dois pontos
  // não parece mais um valor que não houve. Com muitos pontos, só a linha.
  const pontos = data.length <= 45

  return (
    <div style={{ padding: '18px 20px 8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
          Evolução — {monthLabel}
        </span>
        {/* A legenda tem três valores em reais: com `gap: 20` fixo e sem quebra
            ela estourava 11px da tela do celular. Quebra em duas linhas quando
            não cabe, e o vão encolhe antes disso. */}
        <div style={{ display: 'flex', gap: '10px 20px', flexWrap: 'wrap', minWidth: 0 }}>
          {series.map(k => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 20, height: 3, borderRadius: 2, background: COLORS[k] }} />
              <div>
                <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>
                  {LABELS[k]}
                </p>
                <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: COLORS[k], margin: 0, letterSpacing: '-0.01em' }}>
                  {fmtBRL(totals[k])}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* A39 da 11ª: o que o "Custo do lucro" soma, à vista — o nome sozinho não dizia. */}
      {!soReceita && (
        <p data-custo-do-lucro-soma
          style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', margin: '-8px 0 12px', lineHeight: 1.4 }}>
          {DEFINICOES.custoDoLucro.texto.split('. ')[0]}.{' '}
          {/* DI-04: o texto inteiro ficava no title, que o toque não mostra. */}
          <Dica rotulo={DEFINICOES.custoDoLucro.rotulo}>{DEFINICOES.custoDoLucro.texto}</Dica>
        </p>
      )}

      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="gradRevenue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"   stopColor={COLORS.revenue} stopOpacity={0.18} />
              <stop offset="95%"  stopColor={COLORS.revenue} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gradCost" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"   stopColor={COLORS.cost}    stopOpacity={0.12} />
              <stop offset="95%"  stopColor={COLORS.cost}    stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gradProfit" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"   stopColor={COLORS.profit}  stopOpacity={0.18} />
              <stop offset="95%"  stopColor={COLORS.profit}  stopOpacity={0} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="3 0"
            stroke="var(--hairline, var(--hairline))"
            vertical={false}
          />

          <XAxis
            dataKey="day"
            tick={{ fontSize: 'var(--text-overline)', fill: 'var(--text-faint, var(--text-faint))', fontFamily: 'var(--font-sans-custom)' }}
            tickLine={false}
            axisLine={{ stroke: 'var(--border, var(--border))' }}
            tickFormatter={v => granularity === 'hour' ? `${v}h` : (data.find(d => d.day === v)?.rotulo ?? String(v))}
            interval={data.length <= 10 ? 0 : Math.floor(data.length / 6)}
          />

          <YAxis
            tick={{ fontSize: 'var(--text-overline)', fill: 'var(--text-faint, var(--text-faint))', fontFamily: 'var(--font-sans-custom)' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={fmtAxis}
            width={yAxisW}
          />

          <Tooltip content={<CustomTooltip />} cursor={{ stroke: 'var(--border, var(--border))', strokeWidth: 1.5, strokeDasharray: '4 3' }} />

          <Area
            type={CURVA_DA_EVOLUCAO} dataKey="revenue"
            stroke={COLORS.revenue} strokeWidth={2.5}
            fill="url(#gradRevenue)"
            dot={pontos ? { r: 2.5, fill: COLORS.revenue, stroke: 'none' } : false} activeDot={{ r: 5, fill: COLORS.revenue, stroke: 'var(--surface)', strokeWidth: 2 }}
            animationDuration={1000} animationEasing="ease-out"
          />
          {!soReceita && <Area
            type={CURVA_DA_EVOLUCAO} dataKey="cost"
            stroke={COLORS.cost} strokeWidth={2}
            fill="url(#gradCost)"
            strokeDasharray="6 3"
            dot={false} activeDot={{ r: 4, fill: COLORS.cost, stroke: 'var(--surface)', strokeWidth: 2 }}
            animationDuration={1100} animationEasing="ease-out"
          />}
          {!soReceita && <Area
            type={CURVA_DA_EVOLUCAO} dataKey="profit"
            stroke={COLORS.profit} strokeWidth={2.5}
            fill="url(#gradProfit)"
            dot={false} activeDot={{ r: 5, fill: COLORS.profit, stroke: 'var(--surface)', strokeWidth: 2 }}
            animationDuration={1200} animationEasing="ease-out"
          />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

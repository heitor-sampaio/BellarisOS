'use client'

import { type ReactNode } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area,
} from 'recharts'
import { categoryAxisWidth, numericAxisWidth, rotuloDoEixo, rotuloQueCabe } from '@/lib/chart-utils'
import { formatPercent } from '@estetica-os/utils'
import { percent } from '@/lib/metrics/period'

// -- Palette -------------------------------------------------------------------
export const CHART_COLORS = ['var(--brand)', 'var(--cat-4)', 'var(--info)', 'var(--success)', 'var(--warning)', 'var(--text-muted)']

// -- Formatters ----------------------------------------------------------------
const _fmtBRL = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const fmtBRLShort = (v: number): string => {
  // A52 da 9ª: o rótulo curto guarda a casa decimal ("R$1,5k", não "R$2k").
  if (Math.abs(v) >= 1_000) return rotuloDoEixo(v, 'R$')
  return _fmtBRL(v)
}

export const fmtBRLFull = (v: number): string => _fmtBRL(v)

// -- Shared empty state --------------------------------------------------------
function EmptyChart({ msg = 'Sem dados no período.' }: { msg?: string }) {
  return (
    <div style={{
      padding: '28px 0', textAlign: 'center',
      fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)',
    }}>
      {msg}
    </div>
  )
}

// -- HBarChart -----------------------------------------------------------------
export function HBarChart({
  data,
  color = CHART_COLORS[0],
  formatValue = fmtBRLShort,
  emptyMsg,
}: {
  data: { name: string; value: number }[]
  color?: string
  formatValue?: (v: number) => string
  emptyMsg?: string
}) {
  // Zeros ficam no gráfico: uma unidade que faturou R$ 0 no período precisa
  // aparecer na comparação. Escondê-la fazia o ranking parecer completo quando
  // faltava justamente a linha que interessava. O negativo (o estorno de um
  // pagamento de outro período, na categoria e na forma dele — RE-06) não é
  // barra: fica numa linha embaixo, com o valor, para a soma do que a tela
  // mostra ser a receita (D3 da 48ª; princípio 3). Antes ele sumia.
  const rows = data.filter(d => d.value >= 0).sort((a, b) => b.value - a.value)
  const negativos = data.filter(d => d.value < 0).sort((a, b) => a.value - b.value)
  const temBarras = rows.some(d => d.value !== 0)
  if (!temBarras && !negativos.length) return <EmptyChart msg={emptyMsg} />

  const h = Math.max(100, Math.min(rows.length * 46, 400))
  const largura = categoryAxisWidth(rows.map(r => r.name), { fontPx: 11 })
  const linhasNegativas = negativos.length > 0 && (
    <div data-negativos-do-grafico style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 4px 4px', borderTop: temBarras ? '1px solid var(--hairline)' : undefined }}>
      {negativos.map(d => (
        <div key={d.name} data-negativo-do-grafico style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--text-2xs)' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{d.name}</span>
          <span style={{ color: 'var(--danger)', fontWeight: 700, whiteSpace: 'nowrap' }}>−{formatValue(Math.abs(d.value))}</span>
        </div>
      ))}
    </div>
  )
  if (!temBarras) return <>{linhasNegativas}</>
  return (
    <>
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 92, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 0" horizontal={false} stroke="var(--hairline,var(--hairline))" />
        <XAxis
          type="number"
          tick={{ fontSize: 'var(--text-overline)', fill: 'var(--text-faint)' }}
          tickLine={false} axisLine={false}
          tickFormatter={formatValue}
        />
        <YAxis
          type="category" dataKey="name"
          // A22 da 34ª: o nome numa linha só, cortado com reticências quando não cabe.
          tick={(t: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) => <RotuloDaCategoria x={t.x} y={t.y} nome={String(t.payload?.value ?? '')} largura={largura} />}
          tickLine={false} axisLine={false}
          width={largura}
        />
        <Tooltip
          formatter={(v) => [formatValue(Number(v ?? 0)), '']}
          contentStyle={{
            background: 'white', border: '1px solid var(--border,var(--border))',
            borderRadius: 10, fontSize: 'var(--text-sm-sz)',
          }}
          cursor={{ fill: 'var(--hairline,var(--hairline))' }}
        />
        <Bar
          dataKey="value" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22}
          label={{ position: 'right', fontSize: 'var(--text-overline)', fill: 'var(--text-muted)', formatter: (v: unknown) => formatValue(Number(v ?? 0)) }}
        />
      </BarChart>
    </ResponsiveContainer>
    {linhasNegativas}
    </>
  )
}

/** O rótulo do eixo de categorias (A22 da 34ª): uma linha, o nome inteiro no <title>. */
function RotuloDaCategoria({ x, y, nome, largura }: { x?: number | string; y?: number | string; nome: string; largura: number }) {
  return (
    <text x={x} y={y} dy="0.355em" textAnchor="end" style={{ fontSize: 'var(--text-2xs)', fill: 'var(--text-muted)' }}>
      <title>{nome}</title>
      {rotuloQueCabe(nome, largura)}
    </text>
  )
}

// -- WeekBarChart --------------------------------------------------------------
export function WeekBarChart({ data }: { data: { day: number; count: number }[] }) {
  const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
  const chartData = DAYS.map((name, i) => ({
    name,
    count: data.find(d => d.day === i)?.count ?? 0,
  }))
  const yAxisW = numericAxisWidth(chartData.map(d => d.count))
  return (
    <ResponsiveContainer width="100%" height={176}>
      <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 0" stroke="var(--hairline)" vertical={false} />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 'var(--text-2xs)', fill: 'var(--text-muted)' }}
          tickLine={false} axisLine={{ stroke: 'var(--border)' }}
        />
        <YAxis
          tick={{ fontSize: 'var(--text-overline)', fill: 'var(--text-faint)' }}
          tickLine={false} axisLine={false} allowDecimals={false}
          width={yAxisW}
        />
        <Tooltip
          contentStyle={{
            background: 'white', border: '1px solid var(--border)',
            borderRadius: 10, fontSize: 'var(--text-sm-sz)',
          }}
        />
        <Bar dataKey="count" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  )
}

// -- DonutChart ----------------------------------------------------------------
export function DonutChart({
  data,
  colors = CHART_COLORS,
  formatLabel,
}: {
  data: { name: string; value: number }[]
  colors?: string[]
  formatLabel?: (v: number, total: number) => string
}) {
  const rows = data.filter(d => d.value > 0)
  const total = rows.reduce((s, d) => s + d.value, 0)
  if (!total) return <EmptyChart />

  // D10 da 44ª: com vírgula (design.md, "percentuais com vírgula"), e o percentual de lib/metrics.
  const fmt = formatLabel ?? ((v: number, tot: number) => formatPercent(percent(v, tot) ?? 0))

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div style={{ width: 152, height: 152, flexShrink: 0 }}>
        <PieChart width={152} height={152}>
          <Pie
            data={rows} cx={76} cy={76}
            innerRadius={44} outerRadius={68}
            dataKey="value" stroke="none"
            startAngle={90} endAngle={-270}
          >
            {rows.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
          </Pie>
          <Tooltip
            formatter={(v, name) => [fmt(Number(v ?? 0), total), String(name ?? '')]}
            contentStyle={{
              background: 'white', border: '1px solid var(--border)',
              borderRadius: 10, fontSize: 'var(--text-sm-sz)',
            }}
          />
        </PieChart>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((d, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{
              width: 10, height: 10, borderRadius: 3,
              background: colors[i % colors.length], flexShrink: 0,
            }} />
            <span style={{
              fontSize: 'var(--text-2xs)', color: 'var(--text-muted)',
              flex: 1, minWidth: 0, overflow: 'hidden',
              textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {d.name}
            </span>
            <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text)', flexShrink: 0 }}>
              {fmt(d.value, total)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

// -- MiniAreaChart -------------------------------------------------------------
export function MiniAreaChart({
  data,
  color = CHART_COLORS[0]!,
  height = 144,
}: {
  data: { label: string; value: number }[]
  color?: string
  height?: number
}) {
  if (!data.length || data.every(d => d.value === 0)) return <EmptyChart />
  const id = `mcg${color.replace(/[^a-z0-9]/gi, '')}`
  const yAxisW = numericAxisWidth(data.map(d => d.value))
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%"  stopColor={color} stopOpacity={0.2} />
            <stop offset="95%" stopColor={color} stopOpacity={0}   />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 0" stroke="var(--hairline)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 'var(--text-overline)', fill: 'var(--text-faint)' }}
          tickLine={false} axisLine={{ stroke: 'var(--border)' }}
          interval="preserveStartEnd"
        />
        <YAxis
          tick={{ fontSize: 'var(--text-overline)', fill: 'var(--text-faint)' }}
          tickLine={false} axisLine={false} allowDecimals={false}
          width={yAxisW}
        />
        <Tooltip
          contentStyle={{
            background: 'white', border: '1px solid var(--border)',
            borderRadius: 10, fontSize: 'var(--text-sm-sz)',
          }}
        />
        <Area
          type="monotone" dataKey="value"
          stroke={color} strokeWidth={2}
          fill={`url(#${id})`} dot={false}
          activeDot={{ r: 4, fill: color, stroke: 'white', strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

// -- DreWaterfall --------------------------------------------------------------
// Sem linha de custo de insumos: o consumo é informativo e não entra no
// resultado (movimentação de estoque nunca gera despesa — D13 revisto,
// 2026-10-28). A linha ficava fixa em R$ 0,00 ao lado do KPI de consumo.
export function DreWaterfall({
  receita, despesas, insumos, taxas = 0, comissoes = 0, lucro,
}: {
  receita: number
  /** A despesa paga SEM a compra de estoque (que fica no caixa). */
  despesas: number
  /** O insumo consumido nos atendimentos e o custo do produto vendido (D4, 2026-10-30) — o estoque que saiu para gerar a receita. */
  insumos: number
  /** As taxas da maquininha dos recebimentos do período (o Heitor, 2026-11-04: "pode descontar as duas"). */
  taxas?: number
  /** As comissões lançadas no período (o pagamento delas fica só no caixa). */
  comissoes?: number
  lucro: number
}) {
  // Os números vêm prontos de lib/metrics (resultadoDoPeriodo); aqui só a
  // largura de cada barra.
  const rows = [
    { label: 'Receita Bruta',          v: receita,       color: 'var(--brand)', pct: 100 },
    { label: '− Despesas Operacionais', v: despesas,      color: 'var(--warning)', pct: receita > 0 ? (despesas / receita) * 100 : 0 },
    { label: '− Insumos e produtos vendidos', v: insumos,       color: 'var(--danger)',  pct: receita > 0 ? (insumos / receita) * 100 : 0 },
    { label: '− Taxas da maquininha',   v: taxas,         color: 'var(--danger)',  pct: receita > 0 ? (taxas / receita) * 100 : 0 },
    { label: '− Comissões',             v: comissoes,     color: 'var(--danger)',  pct: receita > 0 ? (comissoes / receita) * 100 : 0 },
    {
      label: '= Lucro',
      v: lucro,
      color: lucro >= 0 ? 'var(--success)' : 'var(--danger)',
      pct: receita > 0 ? Math.min(Math.abs(lucro / receita) * 100, 100) : 0,
    },
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {rows.map((r, i) => (
        <div key={i}>
          <div style={{
            display: 'flex', justifyContent: 'space-between',
            alignItems: 'baseline', marginBottom: 6,
          }}>
            <span style={{
              fontSize: 'var(--text-sm-sz)',
              color: 'var(--text-muted)',
              fontWeight: i === rows.length - 1 ? 700 : 500,
            }}>
              {r.label}
            </span>
            {/* A25 da 10ª: o valor numa linha só (o "-" do negativo ficava sozinho em cima). */}
            <span data-valor-do-dre style={{
              fontSize: 'var(--text-base-sz)', fontWeight: 800,
              color: r.color, letterSpacing: '-0.01em', whiteSpace: 'nowrap',
            }}>
              {_fmtBRL(r.v)}
            </span>
          </div>
          <div style={{
            height: i === rows.length - 1 ? 8 : 5,
            background: 'var(--hairline)', borderRadius: 4, overflow: 'hidden',
          }}>
            <div style={{
              width: `${Math.min(r.pct, 100)}%`, height: '100%',
              background: r.color, borderRadius: 4,
              transition: 'width 0.85s cubic-bezier(0.16,1,0.3,1)',
            }} />
          </div>
          {i < rows.length - 1 && <div style={{ height: 1, background: 'var(--hairline)', marginTop: 14 }} />}
        </div>
      ))}
    </div>
  )
}

// -- SimpleTable ---------------------------------------------------------------
/** Valor de uma célula: as linhas das tabelas só carregam texto e número. */
export type ValorDeCelula = string | number

export interface TableColumn {
  key: string
  label: string
  align?: 'left' | 'right' | 'center'
  width?: number | string
  render?: (value: ValorDeCelula | undefined, row: Record<string, ValorDeCelula>) => ReactNode
}

export function SimpleTable({
  columns,
  rows,
  emptyMsg = 'Nenhum registro no período.',
}: {
  columns: TableColumn[]
  rows: Record<string, ValorDeCelula>[]
  emptyMsg?: string
}) {
  if (!rows.length) return <EmptyChart msg={emptyMsg} />
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-sm-sz)' }}>
        <thead>
          <tr>
            {columns.map(col => (
              <th key={col.key} style={{
                padding: '8px 12px',
                textAlign: col.align ?? 'left',
                fontSize: 'var(--text-overline)', fontWeight: 700,
                color: 'var(--text-muted)',
                textTransform: 'uppercase', letterSpacing: '0.06em',
                borderBottom: '1px solid var(--border)',
                whiteSpace: 'nowrap',
                width: col.width,
              }}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{
              borderBottom: i < rows.length - 1 ? '1px solid var(--hairline)' : 'none',
            }}>
              {columns.map(col => (
                <td key={col.key} style={{
                  padding: '10px 12px',
                  textAlign: col.align ?? 'left',
                  color: 'var(--text)', maxWidth: 220,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {col.render ? col.render(row[col.key], row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// -- Badge helper --------------------------------------------------------------
export function Badge({
  label, color = 'gray',
}: {
  label: string
  color?: 'green' | 'amber' | 'red' | 'blue' | 'gray'
}) {
  const map = {
    green: { bg: 'var(--success-soft)', text: 'var(--success)' },
    amber: { bg: 'var(--warning-soft)', text: 'var(--warning)' },
    red:   { bg: 'var(--danger-soft)', text: 'var(--danger)' },
    blue:  { bg: 'var(--info-soft)', text: 'var(--info)' },
    gray:  { bg: 'var(--hairline)', text: 'var(--text-muted)' },
  }
  const { bg, text } = map[color]
  return (
    <span style={{
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 6,
      fontSize: 'var(--text-overline)',
      fontWeight: 700,
      background: bg,
      color: text,
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}

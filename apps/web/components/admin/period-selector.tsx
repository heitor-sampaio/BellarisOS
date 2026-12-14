'use client'

import { useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { SegSelect } from '@/components/shared/seg-select'
import { mesclarParams } from '@/lib/query-params'

export type Period = 'today' | '7d' | '15d' | 'month' | 'all' | 'custom'

const PERIODS: { key: Period; label: string }[] = [
  { key: 'today',  label: 'Hoje'          },
  { key: '7d',     label: '7 dias'        },
  { key: '15d',    label: '15 dias'       },
  { key: 'month',  label: 'Mês'           },
  { key: 'all',    label: 'Todo período'  },
  { key: 'custom', label: 'Personalizado' },
]

interface Props {
  current:   Period
  fromDate?: string
  toDate?:   string
  /**
   * Quem navega, quando a tela tem outros seletores na mesma URL (o recorte
   * dos Relatórios): eles dividem a transição e esperam juntos (A9 da 54ª).
   */
  navegar?:  (url: string) => void
  /**
   * O id do formulário de filtros da tela (atrito da 82ª, a Auditoria; AD-02, princípio 7): o "Filtrar" dele
   * leva o período e as datas escritas no Personalizado. Sem isto, o Filtrar mandava o período da URL e as
   * datas escritas e não aplicadas se perdiam.
   */
  formulario?: string
  /** A marca do tour do sistema (lib/tour/paradas.ts), quando a tela o destaca. */
  'data-tour'?: string
}

export function PeriodSelector({ current, fromDate, toDate, navegar, formulario, 'data-tour': marcaDoTour }: Props) {
  const router = useRouter()
  // A9 da 54ª: até a troca chegar, o `useSearchParams` ainda é o de antes, e o
  // clique seguinte montaria a URL sem ela. O seletor trava enquanto ela corre.
  const [pendente, iniciar] = useTransition()
  const ir = (url: string) => navegar ? navegar(url) : iniciar(() => router.push(url))
  // Preserva o resto da query: montar a URL do zero apagava a aba aberta e,
  // agora, também o filtro de unidade.
  const searchParams = useSearchParams()
  const [showCustom, setShowCustom] = useState(current === 'custom')
  const [from, setFrom] = useState(fromDate ?? '')
  const [to,   setTo  ] = useState(toDate   ?? '')

  const select = (p: Period) => {
    if (p === 'custom') { setShowCustom(true); return }
    setShowCustom(false)
    ir(mesclarParams(searchParams, { period: p, from: null, to: null }))
  }

  const canApply = !!from && !!to && from <= to
  const applyCustom = () => {
    if (!canApply) return
    ir(mesclarParams(searchParams, { period: 'custom', from, to }))
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', ...(pendente && { pointerEvents: 'none', opacity: 0.6 }) }}
      aria-busy={pendente || undefined} data-tour={marcaDoTour}>
      <SegSelect
        options={PERIODS}
        value={current}
        onSelect={(k) => select(k as Period)}
        ariaLabel="Selecionar período"
      />
      {formulario && <input type="hidden" name="period" form={formulario} value={showCustom && canApply ? 'custom' : current === 'custom' ? 'month' : current} />}
      {showCustom && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <input
            type="date"
            value={from}
            name={formulario ? 'from' : undefined}
            form={formulario}
            max={to || undefined}
            onChange={e => setFrom(e.target.value)}
            className="field"
            style={{ width: 140, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }}
          />
          <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>até</span>
          <input
            type="date"
            value={to}
            name={formulario ? 'to' : undefined}
            form={formulario}
            min={from || undefined}
            onChange={e => setTo(e.target.value)}
            className="field"
            style={{ width: 140, fontSize: 'var(--text-sm-sz)', padding: '5px 10px' }}
          />
          <button
            type="button"
            onClick={applyCustom}
            disabled={!canApply}
            className="btn-primary"
            style={{ fontSize: 'var(--text-sm-sz)', padding: '5px 12px', opacity: canApply ? 1 : 0.4, cursor: canApply ? 'pointer' : 'not-allowed' }}
          >
            Aplicar
          </button>
        </div>
      )}
    </div>
  )
}

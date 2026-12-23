'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { SegSelect } from '@/components/shared/seg-select'
import { AvisoDaConfigDaRede } from '@/components/shared/aviso-da-config-da-rede'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'

export interface PublicoNaLista {
  id: string; nome: string; arquivado: boolean
  /** As regras por extenso, já com o E ou o OU. */
  regras: string
  /** Quantas clientes hoje; nulo quando a conta falhou. */
  clientes: number | null
  /** Dessas, quantas têm o aviso no celular ligado (a régua do disparo). */
  recebem: number
  campanhas: number
}

export function ListaDePublicos({ publicos, quemMuda }: {
  publicos: PublicoNaLista[]
  /** Nulo para quem cria e edita; senão, as Admins ativas da rede. */
  quemMuda: readonly string[] | null
}) {
  const [quais, setQuais] = useState<'ativos' | 'arquivados'>('ativos')
  const arquivados = publicos.filter(p => p.arquivado)
  const mostra = quais === 'arquivados' && arquivados.length ? arquivados : publicos.filter(p => !p.arquivado)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <RealtimeRefresher topicos={['campanhas']} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        {arquivados.length > 0
          ? <SegSelect ariaLabel="Quais públicos" value={quais} onSelect={k => setQuais(k as typeof quais)}
              options={[{ key: 'ativos', label: `Ativos (${publicos.length - arquivados.length})` }, { key: 'arquivados', label: `Arquivados (${arquivados.length})` }]} />
          : <span />}
        {quemMuda
          ? <div data-tour="publicos-novo"><AvisoDaConfigDaRede quemMuda={quemMuda} /></div>
          : <Link href="/admin/notificacoes/publicos/novo" className="btn-primary" data-tour="publicos-novo"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
              <Plus size={15} /> Novo público
            </Link>}
      </div>

      {mostra.length === 0 ? (
        <div className="card" style={{ padding: '48px 32px', textAlign: 'center' }}>
          <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>Nenhum público ainda</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {mostra.map((p, i) => (
            <div key={p.id} data-publico style={{
              display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start', padding: '14px 18px',
              borderTop: i ? '1px solid var(--hairline)' : undefined,
            }}>
              <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                <Link href={`/admin/notificacoes/publicos/${p.id}`} style={{ fontSize: 'var(--text-base-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)', textDecoration: 'none' }}>
                  {p.nome}
                </Link>
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 1.5, marginTop: 2, overflowWrap: 'anywhere' }}>{p.regras}</p>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--brand)' }}>
                  {p.clientes === null ? '—' : `${p.clientes.toLocaleString('pt-BR')} ${p.clientes === 1 ? 'cliente' : 'clientes'}`}
                </p>
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  {[
                    p.clientes !== null && `${p.recebem.toLocaleString('pt-BR')} ${p.recebem === 1 ? 'recebe' : 'recebem'} no celular`,
                    p.campanhas > 0 && `${p.campanhas} ${p.campanhas === 1 ? 'campanha' : 'campanhas'}`,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

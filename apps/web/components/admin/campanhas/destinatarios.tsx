'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { verDestinatarios } from '@/actions/campanha-whatsapp'
import type { DestinatarioNaTela, FiltroDosDestinatarios, PaginaDeDestinatarios } from '@/lib/campanhas/destinatarios'
import { rotaInbox } from '@/lib/rotas'

const OPCOES: { valor: FiltroDosDestinatarios; nome: string }[] = [
  { valor: 'todas', nome: 'Todas' }, { valor: 'enviadas', nome: 'Enviadas' }, { valor: 'falharam', nome: 'Falharam' },
  { valor: 'puladas', nome: 'Não recebem' }, { valor: 'faltam', nome: 'Faltam' }, { valor: 'incertas', nome: 'Sem confirmação' },
]
const COR: Record<DestinatarioNaTela['tom'], string> = { bom: 'var(--success)', ruim: 'var(--danger)', neutro: 'var(--text-muted)' }

/** Quem está no envio. A primeira parte vem do servidor; o filtro e o resto, sob pedido. */
export function DestinatariosDoEnvio({ rodadaId, primeira }: { rodadaId: string; primeira: PaginaDeDestinatarios }) {
  const id = useId()
  const pathname = usePathname()
  const [filtro, setFiltro] = useState<FiltroDosDestinatarios>('todas')
  /** Nulo = só a primeira parte, a do servidor. */
  const [buscada, setBuscada] = useState<(PaginaDeDestinatarios & { partes: number }) | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [indo, startTransition] = useTransition()
  const vez = useRef(0)

  async function buscar(qual: FiltroDosDestinatarios, partes: number) {
    const minha = ++vez.current
    const linhas: DestinatarioNaTela[] = []
    let proximo: number | null = 0
    for (let i = 0; i < partes && proximo !== null; i++) {
      const p: PaginaDeDestinatarios | { error: string } = await verDestinatarios(rodadaId, qual, proximo).catch(() => ({ error: 'Não consegui listar agora. Tente de novo.' }))
      // Um pedido mais novo vale por este.
      if (minha !== vez.current) return
      if ('error' in p) { setErro(p.error); return }
      linhas.push(...p.linhas)
      proximo = p.proximo
    }
    setErro(null)
    setBuscada({ linhas, proximo, partes })
  }

  // O envio andou: refaz o que já estava aberto, sem perder o filtro nem as partes.
  const aberto = useRef({ filtro, partes: 0 })
  useEffect(() => { aberto.current = { filtro, partes: buscada?.partes ?? 0 } }, [filtro, buscada])
  useEffect(() => {
    if (aberto.current.partes) void buscar(aberto.current.filtro, aberto.current.partes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primeira])

  const { linhas, proximo } = buscada ?? primeira
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div>
        <label className="field-label" htmlFor={`${id}-mostrar`}>Mostrar</label>
        <select id={`${id}-mostrar`} className="filtro-select" value={filtro} onChange={e => {
          const novo = e.target.value as FiltroDosDestinatarios
          setFiltro(novo)
          startTransition(() => buscar(novo, 1))
        }}>
          {OPCOES.map(o => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
        </select>
      </div>
      {erro && <p role="alert" style={{ color: 'var(--danger)', fontWeight: 700 }}>{erro}</p>}
      {linhas.length === 0
        ? <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>Ninguém aqui.</p>
        : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {linhas.map(l => (
              <li key={l.id} data-destinatario style={{ display: 'flex', alignItems: 'center', gap: '4px 12px', flexWrap: 'wrap', padding: '9px 0', borderTop: '1px solid var(--hairline)', fontSize: 'var(--text-base-sz)' }}>
                <span style={{ flex: '1 1 160px', minWidth: 0, fontWeight: 'var(--weight-bold)', color: 'var(--text)', overflowWrap: 'anywhere' }}>{l.nome}</span>
                <span style={{ flex: '2 1 140px', minWidth: 0, color: 'var(--text-muted)' }}>
                  <span style={{ color: COR[l.tom], fontWeight: 'var(--weight-bold)' }}>{l.rotulo}</span>
                  {l.motivo && `: ${l.motivo}`}
                </span>
                {/* O lugar do link fica também sem ele: a situação alinha em todas as linhas. */}
                <span style={{ flex: '0 0 108px', textAlign: 'right' }}>
                  {l.conversaId && <Link href={rotaInbox(pathname, null, l.conversaId)} style={{ color: 'var(--brand)', fontWeight: 'var(--weight-bold)', textDecoration: 'none' }}>Abrir conversa</Link>}
                </span>
              </li>
            ))}
          </ul>
        )}
      {proximo !== null && (
        <button type="button" className="btn-secondary" style={{ alignSelf: 'flex-start' }} disabled={indo}
          onClick={() => startTransition(() => buscar(filtro, (buscada?.partes ?? 1) + 1))}>Ver mais</button>
      )}
    </div>
  )
}

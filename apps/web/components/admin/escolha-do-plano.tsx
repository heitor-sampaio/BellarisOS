'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { EscolhaDoPlano, ExcedenteDoPlano, RepasseDoMembro } from '@estetica-os/types'
import { escolherOQueFicaNoPlano } from '@/actions/escolha-do-plano'
import { DesativarMembro } from '@/components/admin/desativar-membro'
import { nomeDoTipo, recusaDaEscolha, TIPOS_DO_EXCEDENTE, type Ativos, type TipoDoExcedente } from '@/lib/planos/escolha-do-plano'

/**
 * A escolha do que fica no plano com menos unidades, membros ou números do
 * que a rede usa (R111-7, R120 e R122, o Heitor, 17/12). Cada tipo que passa
 * do plano vem com o que está ativo; o que a Admin da rede desmarca é
 * desativado (nada se apaga). De cada membro que sai, a janela do Desativar
 * guarda o repasse (R122-3). Ela mesma fica marcada, sem desmarcar.
 *
 * - `agora`: a tela do portão; o "Confirmar" desativa já, e a equipe volta.
 * - `aoMudar`: dentro do "Mudar plano"; a escolha vai junto do pedido (a
 *   descida a guarda até valer, R122-2).
 */
const TITULO: Record<TipoDoExcedente, string> = { unidades: 'Unidades', membros: 'Equipe', whatsapp: 'Números de WhatsApp' }

export function EscolhaDoPlano({ excede, ativos, eu, aoMudar }: {
  excede: ExcedenteDoPlano
  ativos: Ativos
  /** Quem escolhe (users.id): fica, e não se desmarca. */
  eu: string | null
  /** Sem ele, a tela do portão (confirma e desativa já). */
  aoMudar?: (escolha: EscolhaDoPlano | null) => void
}) {
  const [saem, setSaem] = useState<Record<TipoDoExcedente, string[]>>({ unidades: [], membros: [], whatsapp: [] })
  const [repasses, setRepasses] = useState<Record<string, RepasseDoMembro>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [fazendo, iniciar] = useTransition()
  const router = useRouter()

  const escolha: EscolhaDoPlano = useMemo(() => ({
    saem: {
      unidades: saem.unidades,
      membros: saem.membros.map(id => ({ id, ...(repasses[id] ? { repasse: repasses[id] } : {}) })),
      whatsapp: saem.whatsapp,
    },
  }), [saem, repasses])
  const recusa = recusaDaEscolha({
    excede, escolha, eu,
    ativos: { unidades: ativos.unidades.map(a => a.id), membros: ativos.membros.map(a => a.id), whatsapp: ativos.whatsapp.map(a => a.id) },
  })

  useEffect(() => { aoMudar?.(recusa ? null : escolha) }, [aoMudar, escolha, recusa])

  function alternar(t: TipoDoExcedente, id: string, fica: boolean) {
    setSaem(x => ({ ...x, [t]: fica ? x[t].filter(i => i !== id) : [...x[t], id] }))
  }

  function confirmar() {
    setErro(null)
    iniciar(async () => {
      const r = await escolherOQueFicaNoPlano(escolha)
      if (r.error) { setErro(r.error); return }
      // O portão já libera: o destino de sempre.
      router.replace('/auth/redirect')
    })
  }

  const texto = { fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 1.5 } as const

  return (
    <div data-escolha-do-plano style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {TIPOS_DO_EXCEDENTE.filter(t => excede[t]).map(t => {
        const e = excede[t]!
        return (
          <section key={t} data-escolha-tipo={t} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h3 style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>
              {TITULO[t]}: fica até {e.limite} {nomeDoTipo(t, e.limite)}
            </h3>
            {ativos[t].map(a => {
              const fica = !saem[t].includes(a.id)
              const souEu = t === 'membros' && a.id === eu
              return (
                <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, ...texto, color: 'var(--text)' }}>
                    <input type="checkbox" checked={fica} disabled={souEu || fazendo} data-fica={a.id}
                      onChange={ev => alternar(t, a.id, ev.target.checked)}
                      style={{ accentColor: 'var(--brand)', width: 15, height: 15 }} />
                    {a.nome}
                  </label>
                  {t === 'membros' && !fica && (
                    <DesativarMembro membroId={a.id} nome={a.nome} redirectPath="/escolha-do-plano"
                      aoEscolher={r => setRepasses(x => ({ ...x, [a.id]: r }))} />
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
      {recusa && <p role="status" style={texto}>{recusa}</p>}
      {erro && <p role="alert" style={{ ...texto, color: 'var(--danger)' }}>{erro}</p>}
      {!aoMudar && (
        <button type="button" className="btn-primary" disabled={!!recusa || fazendo} onClick={confirmar} style={{ justifyContent: 'center' }}>
          {fazendo ? 'Um momento…' : 'Confirmar'}
        </button>
      )}
    </div>
  )
}

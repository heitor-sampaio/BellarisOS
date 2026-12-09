'use client'

import { Fragment, useState } from 'react'
import { Check, Minus } from 'lucide-react'
import { ConfirmarPedido, type PedidoNaJanela } from '@/components/admin/confirmar-pedido'
import { useNoApp } from '@/lib/app-nativo/no-app'
import type { CelulaDoComparativo, Comparativo } from '@estetica-os/nucleo/lib/planos/comparativo'

/**
 * Os planos lado a lado, para a rede escolher (desenho de 2026-12-09): o
 * comparativo do núcleo (o mesmo do sistema e do site) com um botão por
 * coluna. Sem plano, "Assinar" em cada um; com plano, a tabela abre pelo
 * "Trocar de plano", com "Mudar para este" e o "Seu plano" desligado. A
 * confirmação mostra a simulação antes. Pelo app, nada disto (o Heitor,
 * 2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar plano").
 *
 * No celular a matriz não rola de lado: é uma `cards-mobile`, e cada valor
 * leva o nome do plano no `data-label`.
 */
function Celula({ c }: { c: CelulaDoComparativo }) {
  if (c.tipo === 'texto') return <>{c.texto}</>
  const dentro = c.tipo === 'sim'
  return (
    <span className="comparativo-marca" data-dentro={dentro}>
      {dentro ? <Check size={16} aria-hidden /> : <Minus size={16} aria-hidden />}
      <span className="comparativo-oculto">{dentro ? 'Incluído' : 'Não incluído'}</span>
    </span>
  )
}

export function EscolherPlano({ comparativo, planoAtual, pedirDocumento, naContaSuspensa = false, noApp: doServidor = false }: {
  comparativo: Comparativo
  /** O plano da rede (null = ainda sem plano: "Assinar"). */
  planoAtual: string | null
  /** A rede ainda não tem CPF/CNPJ: assinar pede o documento. */
  pedirDocumento: boolean
  naContaSuspensa?: boolean
  noApp?: boolean
}) {
  const noApp = useNoApp(doServidor)
  const [aberta, setAberta] = useState(planoAtual === null)
  const [pedido, setPedido] = useState<(PedidoNaJanela & { acao: 'plano' }) | null>(null)
  const { planos, secoes } = comparativo
  if (noApp || !planos.length) return null

  const nomeAtual = planos.find(p => p.id === planoAtual)?.nome ?? null
  const assinar = planoAtual === null
  const nomeDe = (id: string) => planos.find(p => p.id === id)?.nome ?? ''

  return (
    <section className="card comparativo-planos-card escolher-plano" aria-label="Planos">
      <div className="escolher-plano-topo">
        <h2 className="overline">Planos</h2>
        {!assinar && (
          <button type="button" className="btn-secondary" aria-expanded={aberta} onClick={() => setAberta(a => !a)}>
            Trocar de plano
          </button>
        )}
      </div>
      {aberta && (
        <div className="comparativo-planos-rolagem">
          <table className="cards-mobile suporte-tabela comparativo-planos" aria-label="Planos">
            <thead>
              <tr>
                <th scope="col" aria-label="Item" />
                {planos.map(p => <th key={p.id} scope="col" data-ativo={p.ativo}>{p.nome}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr className="escolher-plano-botoes">
                <th scope="row" aria-label="Escolher" />
                {planos.map(p => (
                  <td key={p.id} data-label={p.nome}>
                    {p.id === planoAtual ? (
                      <button type="button" className="btn-secondary" disabled>Seu plano</button>
                    ) : p.ativo && (
                      <button type="button" className={assinar ? 'btn-primary' : 'btn-secondary'}
                        aria-label={`${assinar ? 'Assinar' : 'Mudar para este'}: ${p.nome}`}
                        onClick={() => setPedido({ acao: 'plano', planoId: p.id, assinar })}>
                        {assinar ? 'Assinar' : 'Mudar para este'}
                      </button>
                    )}
                  </td>
                ))}
              </tr>
              {secoes.map(s => (
                <Fragment key={s.titulo}>
                  <tr className="comparativo-grupo">
                    <th scope="colgroup" colSpan={planos.length + 1}>{s.titulo}</th>
                  </tr>
                  {s.linhas.map(l => (
                    <tr key={`${s.titulo}-${l.rotulo}`}>
                      <th scope="row">
                        {l.rotulo}{l.emBreve && <span className="chip-em-breve">em breve</span>}
                      </th>
                      {l.celulas.map((c, i) => (
                        <td key={planos[i]!.id} data-label={planos[i]!.nome} data-par>
                          <Celula c={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pedido && (
        <ConfirmarPedido
          titulo={`${pedido.assinar ? 'Assinar o plano' : 'Mudar para o plano'} ${nomeDe(pedido.planoId)}`}
          pedido={pedido} nomes={{ atual: nomeAtual, novo: nomeDe(pedido.planoId) }}
          pedirDocumento={pedirDocumento} naContaSuspensa={naContaSuspensa}
          onFechar={() => setPedido(null)} />
      )}
    </section>
  )
}

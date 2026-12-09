'use client'

import { Fragment, useState } from 'react'
import { Check, ChevronDown, Minus } from 'lucide-react'
import { ConfirmarPedido, type PedidoNaJanela } from '@/components/admin/confirmar-pedido'
import { useNoApp } from '@/lib/app-nativo/no-app'
import { reaisDe } from '@/lib/redes/valor'
import type { PlanosParaEscolher } from '@/lib/assinatura/planos-para-escolher'
import type { CelulaDoComparativo } from '@estetica-os/nucleo/lib/planos/comparativo'

/**
 * Os planos lado a lado, para a rede escolher (desenho de 2026-12-09): o
 * comparativo do núcleo (o mesmo do sistema e do site) com um botão por
 * coluna. Sem plano, "Assinar" em cada um; com plano, a tabela abre pelo
 * "Trocar de plano", com "Mudar para este" e o "Seu plano" desligado. A
 * confirmação mostra a simulação antes. Pelo app, nada disto (o Heitor,
 * 2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar plano").
 *
 * No celular, a matriz (uma linha por recurso, cada uma repetindo os planos)
 * passava de 7 mil px: ali ficam à vista só os cartões dos planos (nome, preço,
 * botão), e a matriz vai para o "Comparar os planos", recolhido, como no site.
 * No computador o "Comparar" não existe e a tabela fica inteira.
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

export function EscolherPlano({ planos: { comparativo, precos }, planoAtual, pedirDocumento, naContaSuspensa = false, noApp: doServidor = false }: {
  planos: PlanosParaEscolher
  /** O plano da rede (null = ainda sem plano: "Assinar"). */
  planoAtual: string | null
  /** A rede ainda não tem CPF/CNPJ: assinar pede o documento. */
  pedirDocumento: boolean
  naContaSuspensa?: boolean
  noApp?: boolean
}) {
  const noApp = useNoApp(doServidor)
  const [aberta, setAberta] = useState(planoAtual === null)
  const [comparar, setComparar] = useState(false)
  const [pedido, setPedido] = useState<(PedidoNaJanela & { acao: 'plano' }) | null>(null)
  // A rede acabou de assinar (o refresh trouxe o plano): a tabela recolhe, e
  // volta pelo "Trocar de plano". O estado se ajusta no render, sem efeito.
  const [planoVisto, setPlanoVisto] = useState(planoAtual)
  if (planoVisto !== planoAtual) {
    setPlanoVisto(planoAtual)
    if (planoVisto === null && planoAtual !== null) setAberta(false)
  }
  const { planos, secoes } = comparativo
  if (noApp || !planos.length) return null

  const nomeAtual = planos.find(p => p.id === planoAtual)?.nome ?? null
  const assinar = planoAtual === null
  const nomeDe = (id: string) => planos.find(p => p.id === id)?.nome ?? ''

  const botao = (p: (typeof planos)[number]) => p.id === planoAtual
    ? <button type="button" className="btn-secondary" disabled>Seu plano</button>
    : p.ativo && (
      <button type="button" className={assinar ? 'btn-primary' : 'btn-secondary'}
        aria-label={`${assinar ? 'Assinar' : 'Mudar para este'}: ${p.nome}`}
        onClick={() => setPedido({ acao: 'plano', planoId: p.id, assinar })}>
        {assinar ? 'Assinar' : 'Mudar para este'}
      </button>
    )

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
        <>
          {/* Só no celular: os planos em cartões. */}
          <div className="escolher-plano-cartoes">
            {planos.map(p => (
              <article key={p.id} className="escolher-plano-cartao" aria-label={p.nome} data-seu={p.id === planoAtual}>
                <p className="escolher-plano-nome">{p.nome}</p>
                <p className="escolher-plano-preco">{reaisDe(precos[p.id] ?? null)}<small> por mês</small></p>
                {botao(p)}
              </article>
            ))}
            <button type="button" className="btn-ghost escolher-plano-comparar" aria-expanded={comparar}
              onClick={() => setComparar(c => !c)}>
              Comparar os planos <ChevronDown size={16} aria-hidden data-aberto={comparar} />
            </button>
          </div>
          <div className="comparativo-planos-rolagem escolher-plano-matriz" data-aberta={comparar}>
            <table className="cards-mobile suporte-tabela comparativo-planos" aria-label="Planos">
              <thead>
                <tr>
                  <th scope="col" aria-label="Item" />
                  {planos.map(p => <th key={p.id} scope="col" data-ativo={p.ativo}>{p.nome}</th>)}
                </tr>
              </thead>
              <tbody>
                {/* No computador, o botão de cada plano fica no alto da coluna. */}
                <tr className="escolher-plano-botoes">
                  <th scope="row" aria-label="Escolher" />
                  {planos.map(p => <td key={p.id} data-label={p.nome}>{botao(p)}</td>)}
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
        </>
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

'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { X } from 'lucide-react'
import { JanelaModal } from '@/components/shared/janela-modal'
import { aplicacoesDoLote, lotesEsgotados, type LoteEsgotado } from '@/actions/stock'
import type { AplicacaoDoLote } from '@/lib/estoque/aplicacoes-do-lote'
import { rotuloDaDevolucao } from '@/lib/estoque/devolucao-no-lote'
import { validadeNaTela } from '@/lib/estoque/validade'
import { quantidadeComMedida } from '@/lib/estoque/medidas'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'

/**
 * "Lotes esgotados" (D15 da 9ª simulação, 2026-11-07): a linha aberta do
 * Estoque lista os lotes com saldo, e o que acabou sumia com o "Aplicado em" —
 * o recall é justamente do lote que já foi usado. Abre a lista dos esgotados do
 * produto naquela unidade, cada um com o "Aplicado em" (para quem tem as
 * Clientes).
 */
export function LotesEsgotados({ produtoId, unidadeId, produto, podeVerAplicacoes }: {
  produtoId: string; unidadeId: string; produto: string; podeVerAplicacoes: boolean
}) {
  const [lista, setLista] = useState<LoteEsgotado[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, iniciar] = useTransition()

  function abrir(e: React.MouseEvent) {
    e.stopPropagation()
    if (lista) { setLista(null); return }
    setErro(null)
    iniciar(async () => {
      const r = await lotesEsgotados(produtoId, unidadeId)
      if (r.error) { setErro(r.error); return }
      setLista(r.lotes ?? [])
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }} onClick={e => e.stopPropagation()}>
      <button type="button" onClick={abrir} className="btn-ghost" aria-expanded={!!lista}
        style={{ alignSelf: 'flex-start', fontSize: 'var(--text-2xs)', padding: '0 6px', color: 'var(--text-muted)', fontWeight: 700 }}>
        {carregando ? 'Carregando…' : lista ? 'Esconder lotes esgotados' : 'Ver lotes esgotados'}
      </button>
      {erro && <p role="alert" style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
      {lista && lista.length === 0 && (
        <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>Nenhum lote esgotado nesta unidade.</p>
      )}
      {lista?.map(l => (
        <p key={l.id} data-lote-esgotado style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong style={{ color: 'var(--text)' }}>{l.numero ? `Lote ${l.numero}` : 'Lote sem número'}</strong>
          <span>{l.validade ? `validade ${validadeNaTela(l.validade)}` : 'sem validade'}</span>
          <span>esgotado</span>
          {podeVerAplicacoes && <BotaoAplicadoEm loteId={l.id} rotulo={`${produto} · ${l.numero ? `lote ${l.numero}` : 'lote sem número'} (esgotado)`} />}
        </p>
      ))}
    </div>
  )
}

/**
 * "Aplicado em" (A40 da 7ª simulação, 2026-11-05 — o recall): em quem o lote
 * foi aplicado ou para quem foi vendido, com o dia, quem atendeu (ou vendeu) e
 * a quantidade. A lista é do servidor (`aplicacoesDoLote`).
 */
export function BotaoAplicadoEm({ loteId, rotulo, abrirAoMontar = false, semBotao = false }: {
  loteId: string; rotulo: string
  /**
   * A33 da 11ª: o lote da ficha da paciente leva ao "Aplicado em" dele
   * (`/estoque?lote=<id>`) — a janela abre sozinha, uma vez.
   */
  abrirAoMontar?: boolean
  /** Só a janela, sem o botão (a que abre pela URL). */
  semBotao?: boolean
}) {
  const fuso = useFuso()
  const [aberto, setAberto] = useState(abrirAoMontar)
  const [lista, setLista] = useState<AplicacaoDoLote[] | null>(null)
  // Decisão A3 da 54ª (FU-02): a unidade do lote e o relógio dela — o dia da aplicação é o de lá.
  const [unidadeDoLote, setUnidadeDoLote] = useState<{ nome: string; fuso: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, iniciar] = useTransition()

  function buscar() {
    iniciar(async () => {
      const r = await aplicacoesDoLote(loteId)
      if (r.error) { setErro(r.error); return }
      setLista(r.aplicacoes ?? [])
      setUnidadeDoLote(r.unidade ?? null)
    })
  }
  function abrir(e: React.MouseEvent) {
    e.stopPropagation()
    setAberto(true); setErro(null); setLista(null)
    buscar()
  }
  // Pela URL: a janela já nasce aberta, e a lista se pede uma vez.
  const buscou = useRef(false)
  useEffect(() => {
    if (!abrirAoMontar || buscou.current) return
    buscou.current = true
    buscar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirAoMontar])

  const dia = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: unidadeDoLote?.fuso ?? fuso, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return (
    <>
      {!semBotao && (
        <button type="button" onClick={abrir} className="btn-ghost" style={{ fontSize: 'var(--text-2xs)', padding: '0 6px', color: 'var(--brand)', fontWeight: 700 }}>
          {/* A53 da 11ª: "Aplicado em" sozinho parecia um rótulo vazio no lote ainda sem uso. */}
          Aplicado em: ver clientes
        </button>
      )}
      {aberto && (
        <span style={{ display: 'contents' }} onClick={e => e.stopPropagation()}>
          <JanelaModal onFechar={() => setAberto(false)} rotulo={`Aplicado em · ${rotulo}`} largura={560}>
            <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  {/* Como se lê a lista mora na dica do título (2026-11-16). */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)' }}>
                    <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>Aplicado em</h2>
                    <Dica rotulo="Como se lê esta lista">
                      A quantidade é a que saiu deste lote, e “Quando” é a hora da aplicação (a conclusão do atendimento), não a marcada.
                      A baixa segue o lote que vence primeiro (FEFO): é por ela que cada aplicação fica ligada ao lote.
                    </Dica>
                  </div>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                    {rotulo}
                    {unidadeDoLote?.nome && <span data-unidade-do-lote> · {unidadeDoLote.nome}</span>}
                  </p>
                </div>
                <button type="button" className="btn-ghost" onClick={() => setAberto(false)} aria-label="Fechar" style={{ padding: '4px 6px' }}><X size={16} /></button>
              </div>
              {carregando && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Carregando…</p>}
              {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
              {lista && lista.length === 0 && (
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Nenhuma saída deste lote para uma cliente ainda.</p>
              )}
              {lista && lista.length > 0 && (
                <div className="table-wrap">
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-sm-sz)' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: 'var(--text-2xs)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        <th style={{ padding: '6px 8px' }}>Cliente</th>
                        <th style={{ padding: '6px 8px' }}>Quando <NotaDoFuso fuso={unidadeDoLote?.fuso ?? fuso} prefixo="· " /></th>
                        <th style={{ padding: '6px 8px' }}>Quem</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Quantidade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lista.map(a => (
                        <tr key={a.movimentoId} data-aplicacao-do-lote style={{ borderTop: '1px solid var(--hairline)' }}>
                          <td style={{ padding: '8px', fontWeight: 700, color: 'var(--text)' }}>{a.cliente}</td>
                          <td style={{ padding: '8px', color: 'var(--text-soft)' }}>
                            {dia(a.quando)}{a.tipo === 'VENDA' ? ' · venda' : ''}
                            {/* A5 da 38ª (ES-25): o que voltou ao estoque se diz — o lote não entregou. */}
                            {a.devolucao && (
                              <span data-venda-devolvida style={{ display: 'block', fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                                {rotuloDaDevolucao(a.devolucao, a.unidade, dia)}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '8px', color: 'var(--text-soft)' }}>{a.quem ?? '—'}</td>
                          <td style={{ padding: '8px', textAlign: 'right', color: a.devolucao?.toda ? 'var(--text-muted)' : 'var(--text)', textDecoration: a.devolucao?.toda ? 'line-through' : undefined }}>{quantidadeComMedida(a.quantidade, a.unidade)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </JanelaModal>
        </span>
      )}
    </>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { Download, FileDown, RefreshCw, X } from 'lucide-react'
import { JanelaModal } from '@/components/shared/janela-modal'
import { Dica } from '@/components/shared/dica'
import { exportacaoDaFicha, exportarDadosPelaEquipe, baixarExportacaoPelaEquipe } from '@/actions/lgpd'
import { lerAJanelaDaExportacao, quandoDoPacoteDaFicha, tituloDoPacote, type EstadoDaJanelaDaExportacao } from '@/lib/lgpd/janela-da-exportacao'
import { useFuso } from '@/components/shared/fuso'

/** De quanto em quanto a janela relê o pacote em preparo. */
export const INTERVALO_DO_PREPARO_MS = 4000

/**
 * "Exportar dados (LGPD)" na ficha (A21 da 6ª simulação): a equipe gera o
 * pacote da cliente que pede no balcão ou não tem o app — o mesmo do portal
 * (PDF legível + JSON), em segundo plano. Com o Prontuário em Gerenciar, pode
 * incluir a parte clínica (já liberada, e o acesso fica registrado).
 */
export function ExportarLgpdDaFicha({ clientId, podeIncluirProntuario, onFechar }: {
  clientId: string
  podeIncluirProntuario: boolean
  onFechar: () => void
}) {
  const fuso = useFuso()
  // D13 da 48ª: o pacote, os links e a recusa chegam juntos (`lerAJanelaDaExportacao`) —
  // "Pronto" não aparece antes do "Baixar".
  const [estado, setEstado]   = useState<EstadoDaJanelaDaExportacao | null>(null)
  const [carregou, setCarregou] = useState(false)
  const [incluir, setIncluir] = useState(false)
  const [erro, setErro]       = useState<string | null>(null)
  const [gravando, iniciar]   = useTransition()
  // A resposta de uma leitura anterior (ao abrir, e o "Atualizar" logo depois) não vence a mais nova.
  const leitura = useRef(0)
  const pacote = estado?.pacote ?? null
  const links = estado?.links ?? null

  const ler = useCallback(async () => {
    const esta = ++leitura.current
    const e = await lerAJanelaDaExportacao(() => exportacaoDaFicha(clientId), baixarExportacaoPelaEquipe)
    if (esta !== leitura.current) return
    setEstado(e)
    setErro(e.erro)
    setCarregou(true)
  }, [clientId])

  useEffect(() => {
    let vivo = true
    // A leitura é assíncrona: o estado só muda quando a resposta chega.
    ler().catch(() => { if (vivo) { setCarregou(true); setErro('Não foi possível carregar o pacote.') } })
    return () => { vivo = false }
  }, [ler])

  function gerar() {
    setErro(null)
    iniciar(async () => {
      const r = await exportarDadosPelaEquipe(clientId, { incluirProntuario: incluir })
      if ('error' in r) { setErro(r.error); return }
      await ler()
    })
  }

  const emPreparo = pacote && (pacote.status === 'pending' || pacote.status === 'processing')

  // A da 74ª (LG-10, princípio 7): em preparo, a janela se atualiza sozinha até o "Pronto" com o "Baixar" —
  // ficava em "Em preparo" até o clique em Atualizar.
  useEffect(() => {
    if (!emPreparo) return
    const t = setInterval(() => { void ler().catch(() => {}) }, INTERVALO_DO_PREPARO_MS)
    return () => clearInterval(t)
  }, [emPreparo, ler])

  return (
    <JanelaModal onFechar={onFechar} rotulo="Exportar dados (LGPD)" largura={480} travado={gravando}>
      <div data-exportar-lgpd>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <FileDown size={16} style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', flex: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Exportar dados (LGPD)</span>
            {/* O que o pacote leva mora na dica (2026-11-16 — era o parágrafo de abertura). */}
            <Dica rotulo="Sobre o pacote da LGPD">
              O pacote com os dados pessoais da cliente — cadastro, agenda, financeiro, planos, fidelidade, termos e
              comunicações —, em PDF e JSON. Fica disponível por 30 dias, e o pedido fica registrado em seu nome.
            </Dica>
          </h2>
          <button type="button" onClick={onFechar} className="btn-ghost" style={{ padding: '4px 6px' }} aria-label="Fechar"><X size={15} /></button>
        </div>
        <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!carregou && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Carregando…</p>}

          {estado && pacote && (
            <div className="card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>
                {tituloDoPacote(estado)}
              </p>
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                Pedido em {quandoDoPacoteDaFicha(pacote.requestedAt, pacote.fuso, fuso)}{pacote.pedidoPor ? ` por ${pacote.pedidoPor}` : ''}
                {pacote.incluiProntuario ? ' · com o prontuário' : ' · sem o prontuário'}
                {pacote.expiresAt ? ` · disponível até ${quandoDoPacoteDaFicha(pacote.expiresAt, pacote.fuso, fuso)}` : ''}
              </p>
              {pacote.erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600 }}>{pacote.erro}</p>}
              {links && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  {/* A11 da 67ª (o Heitor, 03/12, à R89): o endereço é do sistema e gera o link assinado no
                      clique; o arquivo baixa (Content-Disposition), e navegar não sai da tela. */}
                  {links.pdf && <a className="btn-primary" href={links.pdf}><Download size={13} aria-hidden="true" /> Baixar PDF</a>}
                  {links.json && <a className="btn-secondary" href={links.json}><Download size={13} aria-hidden="true" /> Baixar JSON</a>}
                </div>
              )}
              {pacote && (
                <button type="button" className="btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => { void ler() }}>
                  <RefreshCw size={13} aria-hidden="true" /> Atualizar
                </button>
              )}
            </div>
          )}

          {podeIncluirProntuario && !emPreparo && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
              <input type="checkbox" checked={incluir} onChange={e => setIncluir(e.target.checked)} />
              Incluir o prontuário
            </label>
          )}

          {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600 }}>{erro}</p>}

          {!emPreparo && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-primary" disabled={gravando || !carregou} onClick={gerar}>
                {gravando ? 'Gerando…' : pacote ? 'Gerar de novo' : 'Gerar o pacote'}
              </button>
            </div>
          )}
        </div>
      </div>
    </JanelaModal>
  )
}

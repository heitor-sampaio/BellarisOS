'use client'

import { useEffect, useState, useTransition } from 'react'
import { QrCode } from 'lucide-react'
import { RealtimeRefresher } from '@estetica-os/nucleo/components/shared/realtime-refresher'
import { JanelaModal } from '@estetica-os/nucleo/components/shared/janela-modal'
import { criarConexao, desconectarNumero, removerNumero, trazerConversasAntigas, verConexao } from '@/actions/conversas-numero'

export interface NumeroNaTela {
  conectado: boolean; telefone: string | null; nome: string | null
  historico: { situacao: 'trazendo' | 'concluido' | 'falhou'; conversas: number } | null
}

/** Três minutos de QR à vista; depois, a pessoa pede outro. */
const VEZES = 60

function Pareamento({ aoParar }: { aoParar: (erro?: string) => void }) {
  const [qr, setQr] = useState<string | null>(null)
  const [vez, setVez] = useState(0)
  useEffect(() => {
    if (vez >= VEZES) return
    let vivo = true
    const t = setTimeout(async () => {
      const r = await verConexao().catch(() => ({ ok: false as const, error: 'Não consegui falar com o WhatsApp.' }))
      if (!vivo) return
      if (!r.ok) return aoParar(r.error)
      if (r.conectado) return aoParar()
      setQr(r.qr)
      setVez(v => v + 1)
    }, vez ? 3_000 : 0)
    return () => { vivo = false; clearTimeout(t) }
  }, [vez, aoParar])

  if (vez >= VEZES) {
    return <div><button type="button" className="btn-primary" onClick={() => { setQr(null); setVez(0) }}>Gerar outro código</button></div>
  }
  return (
    <div className="conversas-qr">
      {/* eslint-disable-next-line @next/next/no-img-element -- o QR vem pronto, em base64 */}
      {qr ? <img src={qr} alt="QR code para conectar o WhatsApp" className="suporte-qr" /> : <div className="suporte-qr" role="status" aria-label="Preparando o código" />}
      <p className="suporte-texto">No celular: WhatsApp, Aparelhos conectados, Conectar aparelho.</p>
    </div>
  )
}

/** O número das Conversas em Configurações: conectar por QR code, trazer o histórico, desconectar e remover. */
export function NumeroDasConversas({ numero, podeEditar }: { numero: NumeroNaTela | null; podeEditar: boolean }) {
  const [pareando, setPareando] = useState(false)
  const [removendo, setRemovendo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const [aoParar] = useState(() => (e?: string) => { setPareando(false); setErro(e ?? null) })

  function fazer(acao: () => Promise<{ ok: true } | { ok: false; error: string }>, depois?: () => void) {
    setErro(null)
    iniciar(async () => {
      const r = await acao()
      if (r.ok) depois?.()
      else setErro(r.error)
    })
  }
  const h = numero?.historico
  const conectado = !!numero?.conectado

  return (
    <div className="suporte-pilha" data-numero-das-conversas>
      <RealtimeRefresher tables={['platform_chat_sinais']} />
      <p className="suporte-texto">
        {!numero ? 'Nenhum número conectado.' : conectado
          ? <><span className="suporte-ok">Conectado</span>{numero.telefone && <> · <strong>{numero.telefone}</strong></>}{numero.nome && ` (${numero.nome})`}</>
          : <><span className="suporte-alerta">Desconectado</span>{numero.telefone && ` · ${numero.telefone}`}</>}
      </p>
      {h && <p className="suporte-texto-fraco" role="status">
        {h.situacao === 'trazendo' ? `Trazendo o histórico: ${h.conversas} ${h.conversas === 1 ? 'conversa' : 'conversas'} até agora.`
          : h.situacao === 'concluido' ? `Histórico: ${h.conversas} ${h.conversas === 1 ? 'conversa' : 'conversas'}.` : 'O histórico parou no meio.'}
      </p>}
      {podeEditar && pareando && !conectado && <Pareamento aoParar={aoParar} />}
      {erro && <p className="suporte-erro" role="alert">{erro}</p>}
      {podeEditar && (
        <div className="suporte-filtros">
          {!numero && <button type="button" className="btn-primary" disabled={pendente} onClick={() => fazer(criarConexao, () => setPareando(true))}>
            <QrCode size={15} /> {pendente ? 'Criando…' : 'Conectar WhatsApp'}</button>}
          {numero && !conectado && !pareando && <button type="button" className="btn-primary" onClick={() => { setErro(null); setPareando(true) }}>
            <QrCode size={15} /> Conectar de novo</button>}
          {conectado && <>
            <button type="button" className="btn-secondary" disabled={pendente || h?.situacao === 'trazendo'} onClick={() => fazer(trazerConversasAntigas)}>Trazer histórico</button>
            <button type="button" className="btn-ghost" disabled={pendente} onClick={() => fazer(desconectarNumero)}>Desconectar</button>
          </>}
          {numero && <button type="button" className="btn-ghost" disabled={pendente} onClick={() => setRemovendo(true)}>Remover</button>}
        </div>
      )}
      {removendo && (
        <JanelaModal onFechar={() => setRemovendo(false)} rotulo="Remover o WhatsApp" largura={420} travado={pendente} papel="alertdialog">
          <div className="sistema-janela">
            <h2 className="suporte-subtitulo">Remover o WhatsApp?</h2>
            <p className="suporte-texto">As conversas continuam aqui. Para voltar a usar, é preciso conectar outra vez.</p>
            <div className="sistema-janela-acoes">
              <button type="button" className="btn-ghost" disabled={pendente} onClick={() => setRemovendo(false)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={pendente}
                onClick={() => fazer(removerNumero, () => { setRemovendo(false); setPareando(false) })}>{pendente ? 'Removendo…' : 'Remover'}</button>
            </div>
          </div>
        </JanelaModal>
      )}
    </div>
  )
}

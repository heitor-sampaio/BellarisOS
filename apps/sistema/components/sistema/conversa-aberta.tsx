'use client'

import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowLeft, Check, CheckCheck, Clock, FileText, Send, Store, X } from 'lucide-react'
import { BotoesDeAnexo, PainelDeAnexo, useAnexos } from '@estetica-os/nucleo/components/shared/anexos'
import { JanelaModal } from '@estetica-os/nucleo/components/shared/janela-modal'
import { enviarMensagem, marcarLida, tentarDeNovo } from '@/actions/conversas'
import { NOME_DO_TIPO } from '@/lib/conversas/texto'
import type { ConversaAberta, MensagemDaTela } from '@/lib/conversas/ler'
import { RedeDaConversaNaTela } from './rede-da-conversa'

const SITUACAO = {
  enviando: { rotulo: 'Enviando', Icone: Clock }, enviada: { rotulo: 'Enviada', Icone: Check },
  entregue: { rotulo: 'Entregue', Icone: CheckCheck }, lida: { rotulo: 'Lida', Icone: CheckCheck },
  falhou: { rotulo: 'Não enviada', Icone: AlertCircle },
} as const

function Arquivo({ m }: { m: MensagemDaTela }) {
  const src = `/api/conversas/midia/${m.id}`
  // O histórico vem sem o arquivo: fica o tipo.
  if (!m.temArquivo) return <span className="conversas-sem-arquivo">{m.arquivo ?? NOME_DO_TIPO[m.tipo]}</span>
  // eslint-disable-next-line @next/next/no-img-element -- o endereço leva a um link assinado de outro host
  if (m.tipo === 'image' || m.tipo === 'figurinha') return <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={NOME_DO_TIPO[m.tipo]!} className="conversas-foto" data-figurinha={m.tipo === 'figurinha' || undefined} /></a>
  if (m.tipo === 'audio') return <audio controls preload="metadata" src={src} className="conversas-audio" />
  if (m.tipo === 'video') return <video controls preload="metadata" src={src} className="conversas-foto" />
  return <a href={src} className="conversas-documento"><FileText size={16} /> {m.arquivo ?? 'Documento'}</a>
}

function Bolha({ m, podeEditar }: { m: MensagemDaTela; podeEditar: boolean }) {
  const [pendente, iniciar] = useTransition()
  const s = m.situacao === 'recebida' ? null : SITUACAO[pendente ? 'enviando' : m.situacao]
  return (
    <li className="conversas-bolha" data-saiu={m.saiu || undefined} data-situacao={m.situacao}>
      {m.citada && <span className="conversas-citada">{m.citada}</span>}
      {m.tipo !== 'texto' && <Arquivo m={m} />}
      {m.texto && <p>{m.texto}</p>}
      <span className="conversas-pe">
        {m.autor && <>{m.autor} · </>}{m.hora}
        {s && <s.Icone size={14} role="img" aria-label={s.rotulo} data-lida={m.situacao === 'lida' || undefined} />}
      </span>
      {m.erro && !pendente && (
        <span className="conversas-falha">{m.erro}
          {podeEditar && <button type="button" onClick={() => iniciar(async () => { await tentarDeNovo(m.id) })}>Tentar de novo</button>}
        </span>
      )}
    </li>
  )
}

const MAX_ARQUIVO = 20 * 1024 * 1024

/** A conversa no meio e a rede dela à direita. */
export function ConversaAbertaNaTela({ conversa: c, podeEditar, conectado, voltar, anteriores }: {
  conversa: ConversaAberta; podeEditar: boolean; conectado: boolean; voltar: string; anteriores: string
}) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [verRede, setVerRede] = useState(false)
  const [pendente, iniciar] = useTransition()
  const [saindo, porSaindo] = useOptimistic<string[], string>([], (l, t) => [...l, t])
  const rolagem = useRef<HTMLDivElement>(null)

  // Aberta por quem pode responder, e com a tela à vista: sai das não lidas.
  useEffect(() => {
    if (!podeEditar || !c.naoLidas) return
    const ler = () => { if (document.visibilityState === 'visible') void marcarLida(c.id) }
    ler()
    document.addEventListener('visibilitychange', ler)
    return () => document.removeEventListener('visibilitychange', ler)
  }, [podeEditar, c.id, c.naoLidas])

  function enviar(oTexto: string, arquivo?: File): Promise<boolean> {
    setErro(null)
    if (arquivo && arquivo.size > MAX_ARQUIVO) { setErro('O arquivo pode ter até 20 MB.'); return Promise.resolve(false) }
    const form = new FormData()
    form.set('conversa', c.id)
    form.set('texto', oTexto)
    if (arquivo) form.set('arquivo', arquivo)
    return new Promise(pronto => iniciar(async () => {
      porSaindo(oTexto || arquivo?.name || '')
      rolagem.current?.scrollTo({ top: 0 })
      const r = await enviarMensagem(form).catch(() => ({ ok: false as const, error: 'Não consegui enviar. Tente de novo.' }))
      pronto(r.ok)
      if (r.ok) return
      setErro(r.error)
      if (!arquivo) setTexto(t => t || oTexto)
    }))
  }
  const anexos = useAnexos((arquivo, legenda) => enviar(legenda, arquivo))
  function enviarTexto() {
    const t = texto.trim()
    if (!t) return
    setTexto('')
    void enviar(t)
  }

  return (
    <>
      <section className="conversas-meio" aria-label={`Conversa com ${c.titulo}`}>
        <header className="conversas-topo">
          <Link href={voltar} className="btn-ghost conversas-voltar" aria-label="Voltar às conversas"><ArrowLeft size={18} /></Link>
          <div>
            <h2>{c.titulo}</h2>
            {c.telefone && c.telefone !== c.titulo && <span className="suporte-texto-fraco">{c.telefone}</span>}
          </div>
          <button type="button" className="btn-ghost conversas-ver-rede" onClick={() => setVerRede(true)}>
            <Store size={15} /> <span>{c.rede?.nome ?? 'Sem rede'}</span>
          </button>
        </header>
        {/* A lista nasce no fim e fica presa nele: coluna invertida, sem conta de rolagem. */}
        <div className="conversas-rolagem" ref={rolagem} tabIndex={0} aria-label="Mensagens">
          <div>
            {c.temAnteriores && <Link href={anteriores} scroll={false} className="btn-ghost conversas-mais">Ver anteriores</Link>}
            {c.dias.map(d => (
              <section key={d.titulo} aria-label={d.titulo}>
                <h3 className="conversas-dia">{d.titulo}</h3>
                <ol>{d.mensagens.map(m => <Bolha key={m.id} m={m} podeEditar={podeEditar && conectado} />)}</ol>
              </section>
            ))}
            {saindo.length > 0 && (
              <ol>{saindo.map((t, i) => (
                <li key={i} className="conversas-bolha" data-saiu data-situacao="enviando">
                  <p>{t}</p><span className="conversas-pe"><Clock size={14} role="img" aria-label="Enviando" /></span>
                </li>
              ))}</ol>
            )}
          </div>
        </div>
        {podeEditar && conectado && (
          <footer className="conversas-escrever">
            {erro && <p className="suporte-erro" role="alert">{erro}</p>}
            <PainelDeAnexo a={anexos} enviando={pendente} />
            <div className="conversas-linha">
              <BotoesDeAnexo a={anexos} disabled={false} />
              <textarea className="field" aria-label="Mensagem" placeholder="Mensagem" rows={1} maxLength={4096} value={texto}
                onChange={e => setTexto(e.target.value)}
                onKeyDown={e => {
                  // O Enter que fecha um acento ou uma sugestão do teclado não envia.
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviarTexto() }
                }} />
              <button type="button" className="btn-primary" onClick={enviarTexto} disabled={!texto.trim()} aria-label="Enviar"><Send size={16} /></button>
            </div>
          </footer>
        )}
      </section>
      <aside className="conversas-rede" aria-label="A rede da conversa">
        <RedeDaConversaNaTela conversa={c.id} rede={c.rede} podeEditar={podeEditar} />
      </aside>
      {verRede && (
        <JanelaModal onFechar={() => setVerRede(false)} rotulo="A rede da conversa" largura={420}>
          <div className="sistema-janela">
            <div className="sistema-janela-topo">
              <h2>Rede</h2>
              <button type="button" className="btn-ghost" onClick={() => setVerRede(false)} aria-label="Fechar"><X size={15} /></button>
            </div>
            <RedeDaConversaNaTela conversa={c.id} rede={c.rede} podeEditar={podeEditar} />
          </div>
        </JanelaModal>
      )}
    </>
  )
}

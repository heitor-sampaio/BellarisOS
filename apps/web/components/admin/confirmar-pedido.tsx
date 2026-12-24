'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { MailCheck, X } from 'lucide-react'
import {
  assinarNaContaSuspensa, assinarPlano, cancelarAssinaturaPelaRede, desfazerAgendado,
  simularNaContaSuspensa, simularPedido, trocarPlano,
} from '@/actions/assinatura'
import { mandarLinkDoEmail } from '@/actions/confirmar-email'
import { JanelaModal } from '@/components/shared/janela-modal'
import { SegSelect } from '@/components/shared/seg-select'
import { useNoApp } from '@/lib/app-nativo/no-app'
import { linhaDaSimulacao } from '@/lib/assinatura/texto-da-simulacao'
import type { EscolhaDoPlano as Escolha, SimulacaoDoPedido } from '@estetica-os/types'
import { oQueEstaAtivoNaRede } from '@/actions/escolha-do-plano'
import { EscolhaDoPlano } from '@/components/admin/escolha-do-plano'
import { temExcedente, type Ativos } from '@/lib/planos/escolha-do-plano'

/**
 * A confirmação de um pedido da rede sobre a própria assinatura (desenho de
 * 2026-12-09): assinar, mudar de plano ou cancelar. Antes de confirmar, a
 * janela mostra o que muda e quanto, pela simulação do banco (princípio 3), o
 * que a rede perde e, se o banco recusa, o motivo, com o "Confirmar" desligado.
 * Assinar sem o CPF/CNPJ da rede pede o documento; cancelar pede o motivo.
 * Quem ainda não confirmou o e-mail confirma aqui, no meio do assinar (o
 * Heitor, 2026-12-23): o que já foi preenchido fica.
 * Depois, com uma fatura para pagar agora, a janela fica aberta com o "Pagar".
 */

export type PedidoNaJanela =
  | { acao: 'plano'; planoId: string; assinar: boolean }
  | { acao: 'cancelar' }

const MOTIVOS = ['O preço', 'Falta um recurso', 'Vou parar de usar', 'Outro'].map(m => ({ key: m, label: m }))

export function ConfirmarPedido({ titulo, pedido, nomes, pedirDocumento, naContaSuspensa = false, onFechar }: {
  titulo: string
  pedido: PedidoNaJanela
  /** O plano de agora e o pedido (null quando é cancelar). */
  nomes: { atual: string | null; novo: string | null }
  /** A rede ainda não tem CPF/CNPJ: assinar pede o documento. */
  pedirDocumento: boolean
  /** Na `/conta-suspensa`, as actions que não passam pelo portão. */
  naContaSuspensa?: boolean
  onFechar: () => void
}) {
  const router = useRouter()
  const [simulacao, setSimulacao] = useState<SimulacaoDoPedido | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [documento, setDocumento] = useState('')
  const [motivo, setMotivo] = useState('')
  const [conteMais, setConteMais] = useState('')
  const [fatura, setFatura] = useState<string | null>(null)
  // O e-mail que falta confirmar, e para onde o link foi.
  const [email, setEmail] = useState<string | null>(null)
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  // O plano novo tem menos do que a rede usa (R120 e R122, o Heitor, 17/12): a Admin escolhe o que fica.
  const [ativos, setAtivos] = useState<{ ativos: Ativos; eu: string | null } | null>(null)
  const [escolha, setEscolha] = useState<Escolha | null>(null)
  const pedeEscolha = pedido.acao === 'plano' && !naContaSuspensa && temExcedente(simulacao?.excede)

  useEffect(() => {
    if (!pedeEscolha) return
    let vale = true
    oQueEstaAtivoNaRede().then(r => {
      if (!vale) return
      if ('error' in r) setErro(r.error)
      else setAtivos(r)
    }, () => { if (vale) setErro('Não deu para carregar a rede agora. Tente de novo em instantes.') })
    return () => { vale = false }
  }, [pedeEscolha])

  useEffect(() => {
    let vale = true
    const simular = pedido.acao === 'cancelar'
      ? simularPedido({ acao: 'cancelar', motivo: '' })
      : naContaSuspensa ? simularNaContaSuspensa(pedido.planoId) : simularPedido({ acao: 'plano', planoId: pedido.planoId })
    simular.then(r => {
      if (!vale) return
      if ('error' in r) setErro(r.error)
      else setSimulacao(r)
    }, () => { if (vale) setErro('Não deu para calcular agora. Tente de novo em instantes.') })
    return () => { vale = false }
  }, [pedido, naContaSuspensa])

  const linha = simulacao ? linhaDaSimulacao(simulacao, nomes) : null
  const assinando = pedido.acao === 'plano' && pedido.assinar
  const precisaDocumento = assinando && pedirDocumento
  // "Motivo: o que a pessoa contou"; com "Outro", contar é obrigatório.
  const motivoCompleto = [motivo, conteMais.trim()].filter(Boolean).join(': ')
  const falta = !simulacao || (pedeEscolha ? !escolha : !!simulacao.recusa)
    || (precisaDocumento && documento.replace(/\D/g, '').length < 11)
    || (pedido.acao === 'cancelar' && (!motivo || (motivo === 'Outro' && !conteMais.trim())))

  function fechar() {
    if (fatura) router.refresh()
    onFechar()
  }

  function confirmar() {
    setErro(null)
    iniciar(async () => {
      const doc = precisaDocumento ? documento.replace(/\D/g, '') : undefined
      const r = pedido.acao === 'cancelar'
        ? await cancelarAssinaturaPelaRede(motivoCompleto)
        : naContaSuspensa
          ? await assinarNaContaSuspensa(pedido.planoId, doc)
          : pedido.assinar ? await assinarPlano(pedido.planoId, doc) : await trocarPlano(pedido.planoId, escolha ?? undefined)
      if ('error' in r) {
        if (r.confirmarEmail === undefined) { setErro(r.error); return }
        // Voltou a pedir depois do link: ele ainda não foi aberto.
        if (enviadoPara) setErro('O link ainda não foi aberto.')
        else setEmail(r.confirmarEmail)
        return
      }
      setEmail(null)
      if (r.faturaUrl) {
        setFatura(r.faturaUrl)
        if (r.aviso) toast.message(r.aviso)
        return
      }
      toast.success(linha ?? 'Feito.', r.aviso ? { description: r.aviso } : undefined)
      onFechar()
      router.refresh()
    })
  }

  function mandarLink() {
    setErro(null)
    iniciar(async () => {
      const para = (email ?? '').trim()
      const r = await mandarLinkDoEmail(para)
      if ('error' in r) { setErro(r.error); return }
      setEnviadoPara(para)
    })
  }

  if (email !== null) {
    return (
      <JanelaModal onFechar={fechar} rotulo="Confirme seu e-mail" largura={480} travado={pendente} papel="alertdialog">
        <form className="adicionais-da-rede-janela" onSubmit={e => { e.preventDefault(); if (enviadoPara) confirmar(); else mandarLink() }}>
          <div className="adicionais-da-rede-janela-topo">
            <h2>Confirme seu e-mail</h2>
            <button type="button" onClick={fechar} className="btn-ghost" aria-label="Fechar" disabled={pendente}><X size={15} /></button>
          </div>
          {enviadoPara ? (
            <p className="confirmar-pedido-email" role="status">
              <MailCheck size={18} aria-hidden />
              <span>Link enviado para <strong>{enviadoPara}</strong></span>
            </p>
          ) : (
            <label className="confirmar-pedido-campo">
              <span className="field-label">E-mail de acesso</span>
              <input className="field" type="email" required maxLength={200} autoComplete="email"
                value={email} onChange={e => setEmail(e.target.value)} disabled={pendente} />
            </label>
          )}
          {erro && <p className="adicionais-da-rede-erro" role="alert">{erro}</p>}
          <div className="adicionais-da-rede-janela-acoes">
            {enviadoPara ? (
              <>
                <button type="button" className="btn-ghost" disabled={pendente}
                  onClick={() => { setErro(null); setEnviadoPara(null) }}>Mandar de novo</button>
                <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? 'Conferindo…' : 'Já confirmei'}</button>
              </>
            ) : (
              <>
                <button type="button" className="btn-ghost" onClick={() => { setErro(null); setEmail(null) }} disabled={pendente}>Voltar</button>
                <button type="submit" className="btn-primary" disabled={pendente || !email.trim()}>{pendente ? 'Enviando…' : 'Enviar link'}</button>
              </>
            )}
          </div>
        </form>
      </JanelaModal>
    )
  }

  return (
    <JanelaModal onFechar={fechar} rotulo={titulo} largura={480} travado={pendente} papel="alertdialog">
      <div className="adicionais-da-rede-janela">
        <div className="adicionais-da-rede-janela-topo">
          <h2>{titulo}</h2>
          {!fatura && (
            <button type="button" onClick={fechar} className="btn-ghost" aria-label="Fechar" disabled={pendente}><X size={15} /></button>
          )}
        </div>

        {!simulacao && !erro && <p className="confirmar-pedido-calculando">Calculando…</p>}
        {linha && <p data-simulacao>{linha}</p>}
        {simulacao && simulacao.perde.length > 0 && (
          <ul className="confirmar-pedido-perde">
            {simulacao.perde.map(p => <li key={p}>{p}</li>)}
          </ul>
        )}

        {!fatura && precisaDocumento && simulacao && !simulacao.recusa && (
          <label className="confirmar-pedido-campo">
            <span className="field-label">CPF ou CNPJ da rede</span>
            <input className="field" inputMode="numeric" autoComplete="off" maxLength={18}
              value={documento} onChange={e => setDocumento(e.target.value)} disabled={pendente} />
          </label>
        )}

        {!fatura && pedido.acao === 'cancelar' && simulacao && !simulacao.recusa && (
          <>
            {/* Quatro motivos fixos: o segmentado (docs/regras/design.md), que vira lista no celular. */}
            <div className="confirmar-pedido-campo" role="group" aria-labelledby="confirmar-pedido-motivo">
              <span className="field-label" id="confirmar-pedido-motivo">Motivo</span>
              <SegSelect options={MOTIVOS} value={motivo} onSelect={setMotivo} ariaLabel="Motivo" placeholder="Selecione…" />
            </div>
            <label className="confirmar-pedido-campo">
              <span className="field-label">Conte mais</span>
              <input className="field" maxLength={300} value={conteMais} onChange={e => setConteMais(e.target.value)} disabled={pendente} />
            </label>
          </>
        )}

        {pedeEscolha && simulacao?.excede && ativos && !fatura && (
          <EscolhaDoPlano excede={simulacao.excede} ativos={ativos.ativos} eu={ativos.eu} aoMudar={setEscolha} />
        )}
        {simulacao?.recusa && !pedeEscolha && <p className="adicionais-da-rede-erro" role="alert">{simulacao.recusa}</p>}
        {erro && <p className="adicionais-da-rede-erro" role="alert">{erro}</p>}

        <div className="adicionais-da-rede-janela-acoes">
          {fatura ? (
            <>
              <button type="button" className="btn-ghost" onClick={fechar}>Fechar</button>
              <a href={fatura} target="_blank" rel="noreferrer" className="btn-primary">Pagar</a>
            </>
          ) : (
            <>
              <button type="button" className="btn-ghost" onClick={fechar} disabled={pendente}>Voltar</button>
              <button type="button" className="btn-primary" onClick={confirmar} disabled={pendente || falta}>
                {pendente ? 'Salvando…' : 'Confirmar'}
              </button>
            </>
          )}
        </div>
      </div>
    </JanelaModal>
  )
}

/** "Desfazer" o que a rede agendou (a descida, os adicionais a menos, o cancelamento). Fora do app. */
export function BotaoDesfazer({ noApp: doServidor }: { noApp: boolean }) {
  const router = useRouter()
  const noApp = useNoApp(doServidor)
  const [pendente, iniciar] = useTransition()
  if (noApp) return null
  return (
    <button type="button" className="btn-secondary" disabled={pendente} onClick={() => iniciar(async () => {
      const r = await desfazerAgendado()
      if ('error' in r) { toast.error(r.error); return }
      router.refresh()
    })}>
      {pendente ? 'Desfazendo…' : 'Desfazer'}
    </button>
  )
}

/** "Cancelar assinatura", no fim da aba. Fora do app. */
export function BotaoCancelarAssinatura({ planoAtual, noApp: doServidor }: { planoAtual: string | null; noApp: boolean }) {
  const noApp = useNoApp(doServidor)
  const [aberta, setAberta] = useState(false)
  if (noApp) return null
  return (
    <>
      <div className="confirmar-pedido-cancelar">
        <button type="button" className="btn-ghost" onClick={() => setAberta(true)}>Cancelar assinatura</button>
      </div>
      {aberta && (
        <ConfirmarPedido titulo="Cancelar assinatura" pedido={CANCELAR} nomes={{ atual: planoAtual, novo: null }}
          pedirDocumento={false} onFechar={() => setAberta(false)} />
      )}
    </>
  )
}
const CANCELAR: PedidoNaJanela = { acao: 'cancelar' }

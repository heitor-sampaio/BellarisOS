'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, X } from 'lucide-react'
import { JanelaModal } from '@estetica-os/nucleo/components/shared/janela-modal'
import { apagarWebhook, enviarTesteDoWebhook, reenviarEnvio, salvarWebhook } from '@/actions/webhooks'
import { enviarSemLimpar } from '@estetica-os/nucleo/lib/enviar-sem-limpar'

export interface WebhookDaTela {
  id: string; nome: string; url: string; ativo: boolean
  /** O envio mais recente deste webhook (quando e a situação), ou null. */
  ultimo: { quando: string; situacao: string } | null
}

export interface EnvioDaTela {
  id: string; rede: string; tenantId: string; webhookNome: string; webhookApagado: boolean; webhookDesligado: boolean
  quando: string; situacao: 'pendente' | 'enviado' | 'falhou'; tentativas: number
  ultimoStatus: number | null; ultimoErro: string | null
}

/** dd/mm/aaaa hh:mm em Brasília. */
const quando = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

/**
 * A situação do envio na tela. O de webhook apagado que não saiu não tem quem
 * o mande: "Webhook apagado", sem "Reenviar". O que está na fila de um webhook
 * desligado não sai enquanto ele estiver assim: "Webhook desligado".
 */
function situacaoDoEnvio(e: Pick<EnvioDaTela, 'situacao' | 'webhookApagado' | 'webhookDesligado'>): { rotulo: string; cor: string } {
  if (e.situacao === 'enviado') return { rotulo: 'Enviado', cor: 'active' }
  if (e.webhookApagado) return { rotulo: 'Webhook apagado', cor: 'canceled' }
  if (e.situacao === 'falhou') return { rotulo: 'Falhou', cor: 'suspended' }
  if (e.webhookDesligado) return { rotulo: 'Webhook desligado', cor: 'canceled' }
  return { rotulo: 'Na fila', cor: 'trial' }
}

const ROTULO_DA_SITUACAO: Record<string, string> = { enviado: 'Enviado', pendente: 'Na fila', falhou: 'Falhou' }

/** O cadastro e a edição, no modal: nome, endereço e ligado. O erro fica no modal. */
function JanelaDoWebhook({ webhook, onFechar }: { webhook: WebhookDaTela | null; onFechar: () => void }) {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const titulo = webhook ? `Editar ${webhook.nome}` : 'Novo webhook'

  function salvar(form: FormData) {
    setErro(null)
    iniciar(async () => {
      const r = await salvarWebhook({
        id: webhook?.id ?? null, nome: String(form.get('nome') ?? ''), url: String(form.get('url') ?? ''), ativo: form.get('ativo') === 'on',
      })
      if (!r.ok) { setErro(r.error); return }
      toast.success(webhook ? 'Webhook salvo.' : 'Webhook criado.')
      onFechar()
      router.refresh()
    })
  }

  return (
    <JanelaModal onFechar={onFechar} rotulo={titulo} largura={560} travado={pendente} fechaNoFundo={false}>
      <form action={salvar} onSubmit={enviarSemLimpar(salvar)} className="sistema-janela">
        <div className="sistema-janela-topo">
          <h2>{titulo}</h2>
          <button type="button" className="btn-ghost" onClick={onFechar} disabled={pendente} aria-label="Fechar"><X size={15} /></button>
        </div>
        <label className="suporte-campo"><span className="field-label">Nome</span>
          <input className="field" name="nome" required minLength={2} maxLength={60} defaultValue={webhook?.nome ?? ''} placeholder="Ex.: Escala SaaS" />
        </label>
        <label className="suporte-campo"><span className="field-label">Endereço</span>
          <input className="field" name="url" required inputMode="url" autoComplete="off" spellCheck={false}
            defaultValue={webhook?.url ?? ''} placeholder="https://" />
        </label>
        <label className="ajuda-check"><input type="checkbox" name="ativo" defaultChecked={webhook ? webhook.ativo : true} /> <span>Ligado</span></label>
        {erro && <p className="suporte-erro" role="alert">{erro}</p>}
        <div className="sistema-janela-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar} disabled={pendente}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={pendente}>
            {pendente ? 'Salvando…' : webhook ? 'Salvar webhook' : 'Criar webhook'}
          </button>
        </div>
      </form>
    </JanelaModal>
  )
}

/** O "Novo webhook" do cabeçalho, na linha do título. */
export function NovoWebhook() {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setAberto(true)}>
        <Plus size={15} aria-hidden /> Novo webhook
      </button>
      {aberto && <JanelaDoWebhook webhook={null} onFechar={() => setAberto(false)} />}
    </>
  )
}

/** Uma linha da lista: os dados, "Enviar teste" (o resultado fica na linha), editar e apagar (com a pergunta na linha). */
function LinhaDoWebhook({ webhook: w, editar }: { webhook: WebhookDaTela; editar: () => void }) {
  const router = useRouter()
  const [apagando, setApagando] = useState(false)
  const [teste, setTeste] = useState<{ ok: true; texto: string } | { ok: false; texto: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function testar() {
    setTeste(null); setErro(null)
    iniciar(async () => {
      const r = await enviarTesteDoWebhook(w.id)
      setTeste(r.ok ? { ok: true, texto: `Respondeu ${r.status}.` } : { ok: false, texto: r.error })
    })
  }

  function apagar() {
    setErro(null)
    iniciar(async () => {
      const r = await apagarWebhook(w.id)
      if (!r.ok) { setErro(r.error); return }
      toast.success('Webhook apagado.')
      router.refresh()
    })
  }

  return (
    <tr>
      <td data-label="">
        <span className="suporte-link-forte">{w.nome}</span>
        <div className="suporte-texto-fraco">Quando uma rede assina</div>
      </td>
      <td data-label="Endereço"><span style={{ overflowWrap: 'anywhere' }}>{w.url}</span></td>
      <td data-label="Situação" data-par>
        <span className="sistema-situacao" data-situacao={w.ativo ? 'active' : 'canceled'}>{w.ativo ? 'Ligado' : 'Desligado'}</span>
      </td>
      <td data-label="Último envio" data-par>
        {w.ultimo ? <>{quando(w.ultimo.quando)}<div className="suporte-texto-fraco">{ROTULO_DA_SITUACAO[w.ultimo.situacao] ?? w.ultimo.situacao}</div></> : '—'}
      </td>
      <td data-label="">
        {apagando ? (
          <div className="em-teste-anotacao-acoes">
            <span className="suporte-texto-fraco">Apagar este webhook?</span>
            <button type="button" className="btn-ghost" onClick={() => setApagando(false)} disabled={pendente}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={apagar} disabled={pendente}>{pendente ? 'Apagando…' : 'Apagar webhook'}</button>
          </div>
        ) : (
          <div className="em-teste-anotacao-acoes">
            <button type="button" className="btn-ghost" onClick={testar} disabled={pendente}>{pendente ? 'Enviando…' : 'Enviar teste'}</button>
            <button type="button" className="btn-ghost" onClick={editar} disabled={pendente}>Editar</button>
            <button type="button" className="btn-ghost" onClick={() => { setTeste(null); setApagando(true) }} disabled={pendente}>Apagar</button>
          </div>
        )}
        {teste && (teste.ok
          ? <p className="suporte-texto-fraco" role="status">{teste.texto}</p>
          : <p className="suporte-erro" role="alert">{teste.texto}</p>)}
        {erro && <p className="suporte-erro" role="alert">{erro}</p>}
      </td>
    </tr>
  )
}

/** Uma linha dos envios recentes, com "Reenviar" no que falhou de um webhook ligado. */
function LinhaDoEnvio({ envio: e }: { envio: EnvioDaTela }) {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const s = situacaoDoEnvio(e)

  function reenviar() {
    setErro(null)
    iniciar(async () => {
      const r = await reenviarEnvio(e.id)
      if (!r.ok) { setErro(r.error); return }
      toast.success('Envio de volta à fila.')
      router.refresh()
    })
  }

  return (
    <tr>
      <td data-label=""><Link className="suporte-link-forte" href={`/redes/${e.tenantId}`}>{e.rede}</Link></td>
      <td data-label="Webhook">{e.webhookNome}</td>
      <td data-label="Quando" data-par>{quando(e.quando)}</td>
      <td data-label="Situação" data-par><span className="sistema-situacao" data-situacao={s.cor}>{s.rotulo}</span></td>
      <td data-label="Tentativas" data-par>{e.tentativas}</td>
      <td data-label="Último código ou erro">
        <span style={{ overflowWrap: 'anywhere' }}>{e.ultimoStatus != null ? e.ultimoStatus : (e.ultimoErro ?? '—')}</span>
      </td>
      <td data-label="">
        {e.situacao === 'falhou' && !e.webhookApagado && !e.webhookDesligado && (
          <button type="button" className="btn-ghost" onClick={reenviar} disabled={pendente}>{pendente ? 'Reenviando…' : 'Reenviar'}</button>
        )}
        {erro && <p className="suporte-erro" role="alert">{erro}</p>}
      </td>
    </tr>
  )
}

/** A lista dos webhooks e os envios recentes. */
export function WebhooksDoSistema({ webhooks, envios }: { webhooks: WebhookDaTela[]; envios: EnvioDaTela[] }) {
  const [editando, setEditando] = useState<WebhookDaTela | null>(null)
  return (
    <div className="suporte-pilha-larga">
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {webhooks.length === 0 ? <p className="suporte-vazio">Nenhum webhook ainda.</p> : (
          <table className="cards-mobile suporte-tabela" aria-label="Webhooks">
            <thead><tr><th>Webhook</th><th>Endereço</th><th>Situação</th><th>Último envio</th><th></th></tr></thead>
            <tbody>
              {webhooks.map(w => <LinhaDoWebhook key={w.id} webhook={w} editar={() => setEditando(w)} />)}
            </tbody>
          </table>
        )}
      </div>
      {editando && <JanelaDoWebhook key={editando.id} webhook={editando} onFechar={() => setEditando(null)} />}

      <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <h2 className="overline suporte-secao-titulo">Envios recentes</h2>
        {envios.length === 0 ? <p className="suporte-vazio">Nenhum envio ainda.</p> : (
          <table className="cards-mobile suporte-tabela" aria-label="Envios recentes">
            <thead><tr><th>Rede</th><th>Webhook</th><th>Quando</th><th>Situação</th><th>Tentativas</th><th>Último código ou erro</th><th></th></tr></thead>
            <tbody>
              {envios.map(e => <LinhaDoEnvio key={e.id} envio={e} />)}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

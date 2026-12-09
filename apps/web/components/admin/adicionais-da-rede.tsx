'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { MessageCircle, Sparkles, X } from 'lucide-react'
import { contratarAdicional, simularPedido } from '@/actions/assinatura'
import { JanelaModal } from '@/components/shared/janela-modal'
import { Dica } from '@/components/shared/dica'
import { reaisDe } from '@/lib/redes/valor'
import { useNoApp } from '@/lib/app-nativo/no-app'
import { adicionaisNaTela } from '@/lib/assinatura/adicionais-na-tela'
import { linhaDaSimulacao, quando } from '@/lib/assinatura/texto-da-simulacao'
import type { SimulacaoDoPedido } from '@estetica-os/types'
import type { ChaveDeAdicional } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * Os ADICIONAIS do plano, do lado da rede (Configurações → Assinatura,
 * 2026-10-07): a conexão de WhatsApp além do limite e o Copilot avulso, com o
 * preço do plano. Contratar e cancelar pedem confirmação, com a simulação do
 * banco (desenho de 2026-12-09): a mensalidade de antes e a de depois, o
 * proporcional de hoje quando sobe no mês pago, a data quando a saída fica
 * para o próximo ciclo, e a recusa. Quem não pode contratar (unidade fixa,
 * sem configurações, suporte) vê o que existe, sem os botões. No app, só o
 * que a rede tem, para ler (o Heitor, 2026-12-03).
 */
export interface AdicionalNaTela {
  chave: ChaveDeAdicional
  rotulo: string
  /** null = sem teto (o WhatsApp extra, desde 2026-10-19). */
  maximo: number | null
  emBreve: boolean
  /** O preço da PRÓXIMA unidade: o contratado (retrato) ou o que o plano oferece. */
  precoCentavos: number | null
  quantidade: number
  /** Condição especial combinada com o BellarisOS (preço, cortesia, desconto): a clínica cancela, mas não aumenta. */
  especial: boolean
  /** A mensalidade com uma unidade a mais / a menos — já com as condições (o servidor calcula). */
  totalSeMais: number | null
  totalSeMenos: number | null
}

type Pedido = { chave: ChaveDeAdicional; quantidade: number; contratar: boolean }

const TITULO: Record<ChaveDeAdicional, [string, string]> = {
  whatsapp: ['Contratar conexão de WhatsApp', 'Cancelar conexão de WhatsApp'],
  copilot:  ['Contratar o Copilot', 'Cancelar o Copilot'],
}
const FEITO: Record<ChaveDeAdicional, [string, string]> = {
  whatsapp: ['Conexão de WhatsApp contratada.', 'Conexão de WhatsApp cancelada.'],
  copilot:  ['Copilot contratado.', 'Copilot cancelado.'],
}

export function AdicionaisDaRede({ adicionais, cobranca, semContratar, noApp: doServidor = false }: {
  adicionais: AdicionalNaTela[]
  totalCentavos: number
  /** O estado da cobrança: ligada (há fatura a mudar), pausada pela cortesia (volta ao haver valor), ou nenhuma. */
  cobranca: 'sem_cobranca' | 'ativa' | 'cancelada' | 'cortesia'
  /** Por que esta pessoa não contrata (null = contrata): o recado certo para cada caso. */
  semContratar: string | null
  /** O servidor viu a marca do app no pedido (`pedidoVemDoApp`). */
  noApp?: boolean
}) {
  // Pelo app, só se lê o que a rede tem (o Heitor, 2026-12-03: "pelo app, não dá pra
  // contrar adicional e nem mudar plano, apenas pela versão desktop").
  const noApp = useNoApp(doServidor)
  const podeContratar = semContratar === null && !noApp
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const visiveis = adicionaisNaTela(adicionais, noApp)
  if (!visiveis.length) return null

  return (
    <section className="card adicionais-da-rede" aria-label="Adicionais">
      {/* O "como funciona" mora na dica do título (2026-11-16 — era uma linha fixa). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <p className="overline">Adicionais</p>
        {!noApp && <Dica rotulo="Sobre os adicionais">Contrate além do plano. O valor entra na mensalidade.</Dica>}
      </div>
      <ul className="adicionais-da-rede-lista">
        {visiveis.map(a => (
          <li key={a.chave}>
            <span className="adicionais-da-rede-icone" aria-hidden>
              {a.chave === 'whatsapp' ? <MessageCircle size={16} /> : <Sparkles size={16} />}
            </span>
            <div className="adicionais-da-rede-texto">
              <p className="adicionais-da-rede-nome">
                {a.chave === 'whatsapp' ? 'Conexões de WhatsApp adicionais' : a.rotulo}
                {a.emBreve && <span className="chip-em-breve">em breve</span>}
              </p>
              {a.precoCentavos != null && (
                <p className="adicionais-da-rede-preco">
                  {reaisDe(a.precoCentavos)} {a.chave === 'whatsapp' ? 'por conexão, por mês' : 'por mês'}
                </p>
              )}
              <p className="adicionais-da-rede-estado">
                {a.chave === 'whatsapp'
                  ? (a.quantidade === 0 ? 'Nenhuma contratada.' : a.quantidade === 1 ? '1 contratada.' : `${a.quantidade} contratadas.`)
                  : (a.quantidade > 0 ? (a.emBreve ? 'Contratado · em breve' : 'Contratado') : 'Não contratado.')}
                {a.especial && (noApp ? ' Condição especial.' : ' Condição especial: para aumentar, fale com o BellarisOS.')}
              </p>
            </div>
            {podeContratar && (
              <div className="adicionais-da-rede-acoes">
                {a.quantidade > 0 && (
                  <button type="button" className="btn-ghost"
                    onClick={() => setPedido({ chave: a.chave, quantidade: a.quantidade - 1, contratar: false })}>
                    {a.chave === 'whatsapp' ? 'Cancelar uma conexão' : 'Cancelar o Copilot'}
                  </button>
                )}
                {(a.maximo === null || a.quantidade < a.maximo) && a.precoCentavos != null && !a.especial && (
                  <button type="button" className="btn-secondary"
                    onClick={() => setPedido({ chave: a.chave, quantidade: a.quantidade + 1, contratar: true })}>
                    {a.chave === 'whatsapp' ? 'Contratar mais uma conexão' : 'Contratar o Copilot'}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {semContratar && !noApp && <p className="adicionais-da-rede-ajuda">{semContratar}</p>}
      {pedido && (
        <Confirmacao pedido={pedido} adicional={adicionais.find(a => a.chave === pedido.chave)!}
          cobranca={cobranca} onFechar={() => setPedido(null)} />
      )}
    </section>
  )
}

function Confirmacao({ pedido, adicional, cobranca, onFechar }: {
  pedido: Pedido; adicional: AdicionalNaTela; cobranca: 'sem_cobranca' | 'ativa' | 'cancelada' | 'cortesia'; onFechar: () => void
}) {
  const router = useRouter()
  const [simulacao, setSimulacao] = useState<SimulacaoDoPedido | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [fatura, setFatura] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const titulo = TITULO[pedido.chave][pedido.contratar ? 0 : 1]

  useEffect(() => {
    let vale = true
    simularPedido({ acao: 'adicional', chave: pedido.chave, quantidade: pedido.quantidade }).then(r => {
      if (!vale) return
      if ('error' in r) setErro(r.error)
      else setSimulacao(r)
    }, () => { if (vale) setErro('Não deu para calcular agora. Tente de novo em instantes.') })
    return () => { vale = false }
  }, [pedido])

  function fechar() {
    if (fatura) router.refresh()
    onFechar()
  }

  function confirmar() {
    setErro(null)
    iniciar(async () => {
      const r = await contratarAdicional(pedido.chave, pedido.quantidade)
      if ('error' in r) { setErro(r.error); return }
      if (r.faturaUrl) {
        setFatura(r.faturaUrl)
        if (r.aviso) toast.message(r.aviso)
        return
      }
      // A saída no mês pago fica para o próximo ciclo: o toast diz quando.
      const feito = simulacao?.tipo === 'desce'
        ? linhaDaSimulacao(simulacao, { atual: null, novo: null })!
        : FEITO[pedido.chave][pedido.contratar ? 0 : 1]
      toast.success(feito, r.aviso ? { description: r.aviso } : undefined)
      onFechar()
      router.refresh()
    })
  }

  return (
    <JanelaModal onFechar={fechar} rotulo={titulo} largura={460} travado={pendente} papel="alertdialog">
      <div className="adicionais-da-rede-janela">
        <div className="adicionais-da-rede-janela-topo">
          <h2>{titulo}</h2>
          {!fatura && <button type="button" onClick={fechar} className="btn-ghost" aria-label="Fechar" disabled={pendente}><X size={15} /></button>}
        </div>
        {!simulacao && !erro && <p className="confirmar-pedido-calculando">Calculando…</p>}
        {simulacao && !simulacao.recusa && (
          <p>
            A mensalidade passa de <strong>{reaisDe(simulacao.totalAtual)}</strong> para <strong>{reaisDe(simulacao.totalNovo)}</strong>.{' '}
            {simulacao.tipo === 'sobe'
              ? linhaDaSimulacao(simulacao, { atual: null, novo: null })
              : simulacao.tipo === 'desce'
                ? `Vale a partir de ${quando(simulacao.valeEm)}.`
                : cobranca === 'ativa'
                  ? 'O valor novo vale para a fatura em aberto e as próximas.'
                  : cobranca === 'cortesia' && simulacao.totalNovo > 0
                    ? 'Hoje a assinatura é cortesia do BellarisOS: com isto, a cobrança volta, com a primeira fatura em 3 dias.'
                    : 'O valor entra na mensalidade quando a cobrança começar.'}
          </p>
        )}
        {simulacao && simulacao.perde.length > 0 && (
          <ul className="confirmar-pedido-perde">{simulacao.perde.map(p => <li key={p}>{p}</li>)}</ul>
        )}
        {pedido.contratar && pedido.chave === 'copilot' && adicional.emBreve && !fatura && (
          <p className="adicionais-da-rede-ajuda">
            O Copilot ainda está em desenvolvimento, e a cobrança começa já, antes de ele entrar no ar.
          </p>
        )}
        {simulacao?.recusa && <p className="adicionais-da-rede-erro" role="alert">{simulacao.recusa}</p>}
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
              <button type="button" className="btn-primary" onClick={confirmar} disabled={pendente || !simulacao || !!simulacao.recusa}>
                {pendente ? 'Salvando…' : pedido.contratar ? 'Confirmar contratação' : 'Confirmar cancelamento'}
              </button>
            </>
          )}
        </div>
      </div>
    </JanelaModal>
  )
}

'use client'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { hojeNoFuso, instanteDoAgendarPeloCard } from '@/lib/crm/agendar-pelo-card'

import { PerguntaDaPerda } from '@/components/branch/pergunta-da-perda'
import { useEffect, useEffectEvent, useState, useTransition, useRef, useCallback } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { rotaCliente, rotaOportunidades, rotaNoPortal } from '@/lib/rotas'
import {
  UserCheck, ExternalLink, CalendarPlus, X, Check, Compass, Plus, ChevronDown, Package, ShoppingBag,
  ArrowRight, AlertTriangle,
} from 'lucide-react'
import Link from 'next/link'
import { avisoDoPlanoAoAgendar } from '@/actions/appointments'
import { PerguntaJaExiste } from '@/components/shared/pergunta-ja-existe'
import type { FichaQueJaExiste } from '@/lib/clients/ja-existe-texto'
import {
  LEAD_SOURCES, sourceStyle,
  secondsSince, formatDurationShort, formatDurationLong,
} from '@estetica-os/utils'
import { TagBadge } from '@/components/shared/tag-badge'
import { TagPicker } from '@/components/shared/tag-picker'
import { PickerCompacto } from '@/components/shared/picker-compacto'
import { useOrigensDaRede } from '@/components/shared/use-origens-da-rede'
import { StageOptions } from '@/components/branch/stage-options'
import { LeadTimeline } from '@/components/branch/lead-timeline'
import { useSinalDaConversa } from '@/components/shared/realtime-refresher'
import {
  getConversationCard, criarOportunidade, atualizarContato, definirSituacaoOportunidade, automacoesAoDefinirSituacao,
  type Conversation,
  type ConversationCard,
  type Oportunidade,
  type InboxStage,
  type ThreadDoContato,
} from '@/actions/inbox'
import { updateLead, updateLeadStage, automacoesAoMoverOCard } from '@/actions/leads'
import { usePerguntaDasAutomacoes } from '@/components/branch/pergunta-das-automacoes'
import { ClientForm } from '@/components/branch/client-form'
import {
  getCrmSchedulingData,
  salasParaAgendarNoCrm,
  getCrmSlots,
  createCrmAppointment,
  type CrmSchedulingData,
} from '@/actions/crm-scheduling'
import type { SalaParaAgendar } from '@/lib/appointments/salas'
import { SegSelect } from '@/components/shared/seg-select'
import { creditosParaAgendar } from '@/actions/creditos'
import type { CreditoParaAgendar } from '@/lib/creditos/credito'
import { formatBRL, maskPhone } from '@estetica-os/utils'
import { JanelaModal } from '@/components/shared/janela-modal'
import { unidadeInicial } from '@/lib/unidades/unidade-inicial'
import { sugestaoDoAgendar, TEXTO_DA_SUGESTAO, type SugestaoDoAgendar } from '@/lib/crm/sugestao-do-agendar'
import { rotuloDaOportunidade } from '@/lib/crm'
import { soOQueEstaLivre, rotuloDaEscolhida } from '@/lib/agenda/so-o-que-esta-livre'

export interface PanelBranch { id: string; name: string; slug: string }

const labelStyle: React.CSSProperties = {
  fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)',
  letterSpacing: '0.05em', textTransform: 'uppercase',
}

/** Moeda no formato do resto do sistema (CLAUDE.md §13). */
function fmtBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/**
 * As outras conversas desta mesma pessoa.
 *
 * A conversa é a THREAD, não a pessoa (§9.2.1). O mesmo telefone falando com
 * duas caixas são duas threads, porque no celular do cliente também são — e o
 * handoff (lead entra pelo número de marketing, a unidade assume por outro) é
 * exatamente o que produz isso.
 *
 * Sem este bloco, quem assume o atendimento abre a conversa nova e não vê nada
 * do que foi apurado antes. É o momento em que ler o histórico é o que mais
 * importa, e era justamente ali que ele ficava partido.
 *
 * Não aparece quando a pessoa tem uma thread só, que é a maioria.
 */
function OutrasConversas({ threads, onAbrir }: {
  threads: ThreadDoContato[]
  onAbrir?: (id: string) => void
}) {
  const fuso = useFuso()
  if (threads.length === 0) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 2 }}>
      <span style={labelStyle}>
        Também falou {threads.length > 1 ? `em ${threads.length} lugares` : 'aqui'}
      </span>

      {threads.map(t => {
        // O rótulo da caixa quando há um; senão o canal. Para quem atende, "veio
        // pelo Marketing" e "veio pelo Instagram" respondem a mesma pergunta.
        const onde = t.numero_label ?? CANAL[t.channel] ?? t.channel
        const quando = t.last_message_at
          ? new Date(t.last_message_at).toLocaleDateString('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit' })
          : null

        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onAbrir?.(t.id)}
            disabled={!onAbrir}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, width: '100%',
              padding: '6px 8px', borderRadius: 'var(--radius-row)',
              border: '1px solid var(--border)', background: 'var(--bg-app)',
              cursor: onAbrir ? 'pointer' : 'default', textAlign: 'left',
            }}
          >
            <span style={{
              flex: 1, minWidth: 0, fontSize: 'var(--text-sm-sz)', fontWeight: 600,
              color: 'var(--text)', overflow: 'hidden',
              textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {onde}
            </span>

            {t.status === 'closed' && (
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
                encerrada
              </span>
            )}
            {quando && (
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
                {quando}
              </span>
            )}
            {t.unread_count > 0 && (
              <span style={{
                minWidth: 16, padding: '0 4px', borderRadius: 'var(--radius-full)',
                background: 'var(--brand)', color: '#fff',
                fontSize: 'var(--text-2xs)', fontWeight: 700, textAlign: 'center',
              }}>
                {t.unread_count}
              </span>
            )}
            <ArrowRight size={12} color="var(--text-faint)" style={{ flexShrink: 0 }} />
          </button>
        )
      })}
    </div>
  )
}

/** Nome do canal para quem atende. O rótulo da caixa, quando existe, vem antes. */
const CANAL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger',
  email: 'E-mail', manual: 'Nota interna',
}

/** O que se edita do contato no painel (salvo sozinho, meio segundo depois). */
type DadosDoContato = { nome: string; telefone: string; tags: string[]; email: string; social: string }

/**
 * Painel lateral do inbox: contato, oportunidades e cliente.
 *
 * Antes era um bloco só, "Card do lead", porque `leads` era a pessoa, o negócio
 * e o vínculo com o cliente ao mesmo tempo. Agora são coisas distintas na tela
 * porque são distintas no modelo: a pessoa é o CONTATO (`contacts`, §9.2.1) — a
 * conversa é só uma das threads dela —, o negócio é a oportunidade (podem ser
 * várias, uma por funil) e a ficha de cliente é um estado da pessoa, não um
 * estágio do negócio.
 */
export function InboxLeadPanel({
  conversation,
  canEdit,
  branches,
  unidadesDeAgendar,
  slug,
  onLeadChanged,
  onAbrirConversa,
}: {
  conversation:   Conversation
  canEdit:        boolean
  branches:       PanelBranch[]
  /** As unidades em que a pessoa agenda (as dela — OP-35; D2 da 41ª). Sem a lista, `branches`. */
  unidadesDeAgendar?: PanelBranch[]
  /**
   * Unidade em que o painel está — vazio no portal da rede.
   *
   * É a UNIDADE, não o portal: serve ao `revalidatePath` das actions e ao padrão
   * da unidade de cadastro. Para onde navegar, quem decide é `lib/rotas`, pelo
   * caminho atual.
   */
  slug:           string
  onLeadChanged?: () => void
  /** Abre outra thread da MESMA pessoa — o cruzamento do handoff. */
  onAbrirConversa?: (conversationId: string) => void
}) {
  const pathname = usePathname()
  const router = useRouter()
  /** A venda no PDV do portal em que a pessoa está, com a cliente escolhida (PDV7). */
  const rotaDaVenda = (clienteId: string) => `${rotaNoPortal(pathname, slug, '/pdv')}?nova=1&cliente=${encodeURIComponent(clienteId)}`
  const [card,    setCard]    = useState<ConversationCard | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving,  startSave]  = useTransition()
  const [scheduling,  setScheduling]  = useState<string | null>(null)   // leadId ou '' para contato
  const [convertOpen, setConvertOpen] = useState(false)
  // "Vender" para quem ainda não é cliente: primeiro o cadastro, e a
  // venda abre no PDV quando ele termina (pedido do Heitor).
  const [venderAposCadastro, setVenderAposCadastro] = useState(false)
  const [historicoKey, setHistoricoKey] = useState(0)
  const [expandida, setExpandida] = useState<string | null>(null)
  const [mostrarConcluidas, setMostrarConcluidas] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  // "Por que perdeu?": marcar perdida (ou levar a uma etapa perdida) pergunta o
  // motivo antes (2026-10-21, decisão do Heitor).
  const [perguntaPerda, setPerguntaPerda] = useState<{ leadId: string; etapa?: string; disparar: boolean } | null>(null)
  // A35 da 22ª (o Heitor, 2026-11-18): mudar a etapa ou a situação com
  // automação ligada que casa com a mudança pergunta "Disparar?" antes.
  const { perguntar, janela: perguntaDasAutomacoes } = usePerguntaDasAutomacoes()
  /** Ganhou, Perdeu ou Reabrir: a pergunta das automações, depois o movimento (a perda pede o motivo). */
  async function definirSituacao(leadId: string, d: 'OPEN' | 'WON' | 'LOST') {
    const disparar = await perguntar(() => automacoesAoDefinirSituacao(leadId, d))
    if (disparar === null) return
    if (d === 'LOST') { setErroDaPerda(null); setPerguntaPerda({ leadId, disparar }); return }
    await comAcao(() => definirSituacaoOportunidade(leadId, d, null, disparar))
  }
  const [perdendo, setPerdendo] = useState(false)
  const [erroDaPerda, setErroDaPerda] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ funnelId: string; leadId: string } | null>(null)

  // Contato (editável, com salvamento automático)
  const [nome,     setNome]     = useState('')
  const [telefone, setTelefone] = useState('')
  // O telefone aparece FORMATADO (A16 da 5ª simulação: "51994000050" cru) e,
  // ao editar, como está gravado: formatar o valor faria o salvamento
  // automático regravar o número da pessoa (é o destino da conversa).
  const [editandoFone, setEditandoFone] = useState(false)
  const [tags,     setTags]     = useState<string[]>([])
  const [email,    setEmail]    = useState('')
  const [social,   setSocial]   = useState('')

  const salvoRef    = useRef('')
  const pendenteRef = useRef<DadosDoContato | null>(null)
  const [salvando,   setSalvando]   = useState(false)
  const [salvoEm,    setSalvoEm]    = useState<number | null>(null)

  // Relógio dos tempos de atendimento. Começa nulo e só vira número depois de
  // montar: "há 4min" no servidor e "há 5min" no cliente derruba a hidratação.
  const [agora, setAgora] = useState<number | null>(null)
  useEffect(() => {
    const primeiro = setTimeout(() => setAgora(Date.now()), 0)
    const id = setInterval(() => setAgora(Date.now()), 60_000)
    return () => { clearTimeout(primeiro); clearInterval(id) }
  }, [])

  const aplicarCard = useCallback((res: ConversationCard | null) => {
    setCard(res)
    if (res) {
      setNome(res.contato.nome ?? '')
      setTelefone(res.contato.telefone ?? '')
      setTags(res.contato.tags)
      setEmail(res.contato.email ?? '')
      setSocial(res.contato.social ?? '')
      salvoRef.current = JSON.stringify({
        nome: res.contato.nome ?? '', telefone: res.contato.telefone ?? '', tags: res.contato.tags,
        email: res.contato.email ?? '', social: res.contato.social ?? '',
      })
    }
  }, [])

  const recarregar = useCallback(async () => {
    const res = await getConversationCard(conversation.id)
    aplicarCard(res)
    return res
  }, [conversation.id, aplicarCard])

  // Trocou de conversa: volta a carregar e esquece o aviso da anterior — no
  // render, com a conversa anterior guardada, e não em setState no efeito.
  const [conversaDoCard, setConversaDoCard] = useState(conversation.id)
  if (conversaDoCard !== conversation.id) {
    setConversaDoCard(conversation.id)
    setLoading(true)
    setErro(null)
    setAviso(null)
    setVenderAposCadastro(false)
  }

  useEffect(() => {
    let vivo = true
    // A resposta de uma conversa que já foi trocada não entra na tela.
    getConversationCard(conversation.id).then(res => {
      if (!vivo) return
      aplicarCard(res)
      setLoading(false)
    })
    return () => { vivo = false }
  }, [conversation.id, aplicarCard])

  // -- Salvamento automático do contato --------------------------------------
  const estadoAtual = JSON.stringify({ nome, telefone, tags, email, social })

  // O salvamento em si é um evento: lê a conversa e o aviso ao pai de agora,
  // sem que mudar qualquer um deles reagende o salvamento.
  const salvarContato = useEffectEvent(async (
    dados: DadosDoContato, estado: string,
  ) => {
    setSalvando(true)
    const res = await atualizarContato(conversation.id, dados)
    pendenteRef.current = null
    setSalvando(false)
    if (!res.ok) { setErro(res.error ?? 'Não foi possível salvar o contato.'); return }
    salvoRef.current = estado
    setSalvoEm(Date.now())
    setHistoricoKey(k => k + 1)
    onLeadChanged?.()
  })

  useEffect(() => {
    if (loading || !card || !canEdit) return
    if (estadoAtual === salvoRef.current) return

    // Os dados saem de `estadoAtual` — é ele que decide quando salvar.
    const dados = JSON.parse(estadoAtual) as DadosDoContato
    setSalvoEm(null)
    pendenteRef.current = dados

    const t = setTimeout(() => { salvarContato(dados, estadoAtual) }, 500)
    return () => clearTimeout(t)
  }, [estadoAtual, loading, card, canEdit])

  // A4 da 32ª (AG-18): o agendamento feito em outra tela (a agenda, a ficha, o Copilot) entra na
  // linha do tempo da oportunidade e marca o sinal desta conversa (migration 20261210100002). A
  // sessão só lê sinais: ao sinal, o painel recarrega pelo servidor a linha do tempo e o card — o
  // card só sem edição do contato por salvar (relê-lo apagaria o que se está digitando).
  const estadoRef = useRef(estadoAtual)
  useEffect(() => { estadoRef.current = estadoAtual }, [estadoAtual])
  const aoSinalDoPainel = useCallback(() => {
    setHistoricoKey(k => k + 1)
    if (pendenteRef.current || estadoRef.current !== salvoRef.current) return
    void recarregar()
  }, [recarregar])
  useSinalDaConversa(conversation.id, aoSinalDoPainel, 1000)

  // Trocar de conversa no meio do intervalo não pode engolir a alteração.
  useEffect(() => {
    const id = conversation.id
    return () => {
      const p = pendenteRef.current
      if (!p) return
      pendenteRef.current = null
      void atualizarContato(id, p)
    }
  }, [conversation.id])

  async function comAcao(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setErro(null)
    const res = await fn()
    if (!res.ok) { setErro(res.error ?? 'Não foi possível concluir.'); return false }
    await recarregar()
    setHistoricoKey(k => k + 1)
    onLeadChanged?.()
    return true
  }

  function novaOportunidade(funnelId: string, confirmar = false) {
    setAviso(null)
    startSave(async () => {
      const res = await criarOportunidade(conversation.id, funnelId, confirmar)
      if (res.jaExisteAberta) { setAviso({ funnelId, leadId: res.jaExisteAberta }); return }
      if (!res.ok) { setErro(res.error ?? 'Não foi possível criar a oportunidade.'); return }
      await recarregar()
      setExpandida(res.leadId ?? null)
      // O histórico é do contato e não recarrega sozinho: sem isto a
      // oportunidade recém-criada só apareceria nele ao trocar de conversa.
      setHistoricoKey(k => k + 1)
      onLeadChanged?.()
    })
  }

  function handleConverted() {
    setConvertOpen(false)
    const vender = venderAposCadastro
    setVenderAposCadastro(false)
    recarregar().then(novo => {
      setHistoricoKey(k => k + 1)
      onLeadChanged?.()
      if (!vender) return
      // Cadastrada, a venda abre no PDV com ela escolhida.
      if (novo?.cliente) router.push(rotaDaVenda(novo.cliente.id))
    })
  }

  function fecharCadastro() {
    setConvertOpen(false)
    setVenderAposCadastro(false)
  }

  if (loading) {
    return <div style={{ padding: 20, fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Carregando…</div>
  }
  if (!card) {
    return <div style={{ padding: 20, fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Contato não encontrado.</div>
  }

  const disabled = !canEdit
  const cliente  = card.cliente

  return (
    <div style={{ padding: '18px 18px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ---------------- Contato ----------------
          Compacto de propósito: é o cabeçalho da pessoa, não o assunto do
          painel. O que se olha aqui é quem é e como falar com ela — o trabalho
          em si acontece nas oportunidades, logo abaixo. */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={labelStyle}>Contato</span>
          {/* Estado do salvamento vive aqui, na mesma linha do rótulo: ocupava
              uma linha inteira para dizer, quase sempre, que está tudo salvo. */}
          {!disabled && (
            salvando ? (
              <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>salvando…</span>
            ) : salvoEm ? (
              <span style={{ fontSize: 'var(--text-overline)', color: 'var(--success)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Check size={11} /> salvo
              </span>
            ) : null
          )}
        </div>

        <input className="field" value={nome} disabled={disabled} placeholder="Nome"
          onChange={e => setNome(e.target.value)}
          style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, padding: '7px 10px' }} />
        <input className="field" value={editandoFone ? telefone : maskPhone(telefone)} disabled={disabled} placeholder="Telefone"
          onFocus={() => setEditandoFone(true)} onBlur={() => setEditandoFone(false)}
          onChange={e => setTelefone(e.target.value)}
          style={{ fontSize: 'var(--text-sm-sz)', padding: '6px 10px' }} />
        {/* Da pessoa, como o nome (2026-10-13): o importador os traz, e a
            oportunidade tem a cópia dela. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6 }}>
          <input className="field" type="email" value={email} disabled={disabled} placeholder="E-mail"
            aria-label="E-mail do contato" onChange={e => setEmail(e.target.value)}
            style={{ fontSize: 'var(--text-sm-sz)', padding: '6px 10px' }} />
          <input className="field" value={social} disabled={disabled} placeholder="@ ou link"
            aria-label="Rede social do contato" onChange={e => setSocial(e.target.value)}
            style={{ fontSize: 'var(--text-sm-sz)', padding: '6px 10px' }} />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          {tags.map(t => (
            <TagBadge key={t} label={t} size="xs"
              onRemove={disabled ? undefined : () => setTags(prev => prev.filter(x => x !== t))} />
          ))}
          <TagPicker
            selecionadas={tags}
            disponiveis={card.tagsDaRede}
            disabled={disabled}
            onChange={setTags}
          />
        </div>

        {/* Fica na seção do CONTATO, e não na das oportunidades, porque é sobre
            a pessoa: são as outras threads dela. */}
        <OutrasConversas threads={card.outrasThreads} onAbrir={onAbrirConversa} />

        {/* Tempos do atendimento. Só no celular: no desktop eles estão no
            cabeçalho da conversa, a dois centímetros daqui, e repetir seria
            ocupar espaço para dizer a mesma coisa duas vezes. No celular o
            cabeçalho foi condensado (2026-09-24) e este é o lugar deles. */}
        <div className="show-mobile" style={{ flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
            {agora != null && <>Última interação há {formatDurationShort(secondsSince(conversation.last_message_at, agora))}</>}
            {conversation.first_response_seconds != null && (
              <>{agora != null && ' · '}1ª resposta em {formatDurationLong(conversation.first_response_seconds)}</>
            )}
          </span>
        </div>

        {/* Ações da PESSOA, discretas e lado a lado. Ficha de cliente é
            independente de ganhar negócio: fechar venda de quem não quer dar CPF
            é rotina, e a ficha exige CPF e e-mail (cria login). */}
        {!disabled && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
            {cliente ? (
              // Direto na ficha, não na lista: quem clica aqui quer ESTE
              // cliente, e cair na lista obriga a procurá-lo de novo.
              <a
                href={rotaCliente(pathname, slug, cliente.id)}
                className="btn-ghost"
                style={{ fontSize: 'var(--text-2xs)', padding: '4px 7px', textDecoration: 'none' }}
                title={`Abrir a ficha de ${cliente.name}`}
              >
                <UserCheck size={12} color="var(--success)" /> Ver cliente
              </a>
            ) : card.podeCadastrarCliente ? (
              // Cadastrar pede Clientes em Gerenciar (D4, 2026-11-01): com Ver, o
              // botão aparecia e o envio derrubava a tela.
              <button type="button" className="btn-ghost"
                style={{ fontSize: 'var(--text-2xs)', padding: '4px 7px' }}
                onClick={() => setConvertOpen(true)}>
                <UserCheck size={12} /> Cadastrar como cliente
              </button>
            ) : null}
            {/* Só se vende pelo PDV (PDV7, a revisão do Heitor de 2026-11-13: "o do
                inbox… pode levar pro PDV"): o Vender abre a venda lá, com a cliente. */}
            {card.venda && (cliente ? (
              <a href={rotaDaVenda(cliente.id)} className="btn-ghost"
                style={{ fontSize: 'var(--text-2xs)', padding: '4px 7px', textDecoration: 'none' }}>
                <ShoppingBag size={12} aria-hidden /> Vender
              </a>
            ) : card.podeCadastrarCliente && (
              // Sem ficha, a venda passa pelo cadastro: o mesmo Clientes em Gerenciar.
              <button type="button" className="btn-ghost"
                style={{ fontSize: 'var(--text-2xs)', padding: '4px 7px' }}
                onClick={() => { setVenderAposCadastro(true); setConvertOpen(true) }}>
                <ShoppingBag size={12} aria-hidden /> Vender
              </button>
            ))}
            {/* Agendar não passa mais pelo cadastro. Exigir CPF e e-mail antes
                de marcar um horário parava o agendamento justo na etapa em que
                a pessoa ainda está decidindo — nome e telefone bastam, e são o
                que a conversa já tem. */}
            {card.comAgenda && (
              <button type="button" className="btn-ghost"
                style={{ fontSize: 'var(--text-2xs)', padding: '4px 7px' }}
                onClick={() => setScheduling('')}>
                <CalendarPlus size={12} /> Agendar
              </button>
            )}
          </div>
        )}
      </section>

      {erro && (
        <p style={{
          fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--danger)', lineHeight: 1.45,
          background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)', borderRadius: 8, padding: '7px 10px',
        }}>
          {erro}
        </p>
      )}

      {/* ---------------- Oportunidades ----------------
          Só com elas no plano da rede (o inbox é outra funcionalidade). */}
      {card.comOportunidades && <section style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--hairline)', paddingTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ ...labelStyle, fontSize: 'var(--text-xs-sz)', color: 'var(--text)' }}>
            Oportunidades{card.abertas.length > 0 ? ` (${card.abertas.length})` : ''}
          </span>
          <a
            href={rotaOportunidades(pathname, slug)}
            title="Ver no quadro"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--brand)' }}
          >
            Quadro <ExternalLink size={12} />
          </a>
        </div>

        {card.abertas.length === 0 && (
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', lineHeight: 1.5, margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Nenhuma oportunidade aberta.</span>
            <Dica rotulo="Quando criar uma oportunidade">
              Nem toda conversa é um negócio — crie uma quando houver interesse de verdade.
            </Dica>
          </p>
        )}

        {card.abertas.map(o => (
          <OportunidadeItem
            key={o.id}
            oportunidade={o}
            stages={card.stages}
            funnels={card.funnels}
            corDaEtapa={card.stages.find(s => s.id === o.crm_stage_id)?.color ?? null}
            procedimentos={card.procedimentos}
            slug={slug}
            disabled={disabled}
            aberta={expandida === o.id}
            onToggle={() => setExpandida(e => (e === o.id ? null : o.id))}
            onConcluir={d => void definirSituacao(o.id, d)}
            onPerder={(etapa, disparar) => { setErroDaPerda(null); setPerguntaPerda({ leadId: o.id, etapa, disparar }) }}
            perguntar={perguntar}
            onMudou={() => { void recarregar(); setHistoricoKey(k => k + 1); onLeadChanged?.() }}
            onAgendar={card.comAgenda ? () => setScheduling(o.id) : undefined}
          />
        ))}

        {perguntaDasAutomacoes}
        {perguntaPerda && (
          <PerguntaDaPerda enviando={perdendo} erro={erroDaPerda} onVoltar={() => setPerguntaPerda(null)}
            oportunidade={(() => {
              // A34 da 22ª: de qual oportunidade (a pessoa pode ter mais de uma aberta).
              const o = card.abertas.find(x => x.id === perguntaPerda.leadId)
              return o ? rotuloDaOportunidade({
                nome: o.name,
                procedimentos: o.procedure_ids.map(id => card.procedimentos.find(p => p.id === id)?.name ?? '').filter(Boolean),
                funil: card.funnels.length > 1 ? o.funnel_name : null,
              }) : null
            })()}
            onConfirmar={async perda => {
              setPerdendo(true); setErroDaPerda(null)
              const { leadId, etapa, disparar } = perguntaPerda
              const r = etapa
                ? await updateLeadStage(leadId, etapa, slug, perda, disparar).then(x => ({ ok: !x?.error, error: x?.error }))
                : await definirSituacaoOportunidade(leadId, 'LOST', perda, disparar)
              setPerdendo(false)
              if (!r.ok) { setErroDaPerda(r.error ?? 'Não foi possível marcar como perdida.'); return }
              setPerguntaPerda(null)
              await recarregar(); setHistoricoKey(k => k + 1); onLeadChanged?.()
            }} />
        )}

        {!disabled && (
          <NovaOportunidade
            funnels={card.funnels}
            pendente={saving}
            /* Sem nenhuma aberta, criar é a ação principal do painel e ganha
               preenchimento; com negócio em andamento, o destaque é dele. */
            destaque={card.abertas.length === 0}
            onCriar={novaOportunidade}
          />
        )}

        {aviso && (
          <div style={{
            fontSize: 'var(--text-xs-sz)', lineHeight: 1.5, color: 'var(--warning)',
            background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', borderRadius: 8, padding: '8px 10px',
          }}>
            Já existe uma oportunidade aberta neste funil.{' '}
            <button type="button" onClick={() => { setExpandida(aviso.leadId); setAviso(null) }}
              style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 800, color: 'var(--warning)', textDecoration: 'underline' }}>
              Ver a que existe
            </button>
            {' · '}
            <button type="button" onClick={() => novaOportunidade(aviso.funnelId, true)}
              style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 800, color: 'var(--warning)', textDecoration: 'underline' }}>
              Criar mesmo assim
            </button>
          </div>
        )}

        {card.concluidas.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              onClick={() => setMostrarConcluidas(v => !v)}
              style={{
                border: 'none', background: 'none', padding: 0, cursor: 'pointer',
                display: 'inline-flex', alignItems: 'center', gap: 4,
                fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)',
              }}
            >
              <ChevronDown
                size={12}
                style={{ transform: mostrarConcluidas ? 'rotate(180deg)' : 'none', transition: 'transform 120ms' }}
              />
              Concluídas ({card.concluidas.length})
            </button>

            {mostrarConcluidas && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 6 }}>
                {card.concluidas.map(o => (
                  <div key={o.id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                    fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)',
                    padding: '6px 8px', borderRadius: 8, background: 'var(--bg-app)',
                  }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {o.funnel_name ?? 'Sem funil'} · {o.stage_name ?? '—'}
                    </span>
                    <span style={{
                      flexShrink: 0, fontWeight: 800,
                      color: o.outcome === 'WON' ? 'var(--success)' : 'var(--text-faint)',
                    }}>
                      {o.outcome === 'WON' ? 'Ganha' : 'Perdida'}
                    </span>
                    {/* Desfazer sem sair do inbox: fechar por engano é comum, e
                        a alternativa seria abrir o quadro e arrastar o card. */}
                    {!disabled && (
                      <button
                        type="button"
                        title="Voltar para em aberto"
                        onClick={() => void definirSituacao(o.id, 'OPEN')}
                        style={{
                          flexShrink: 0, border: 'none', background: 'none', padding: 0,
                          cursor: 'pointer', fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--brand)',
                        }}
                      >
                        Reabrir
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>}

      {/* ---------------- Histórico ----------------
          Do CONTATO, não de uma oportunidade: a pessoa pode ter dois negócios, e
          o que aconteceu em qualquer um deles faz parte da mesma história de
          atendimento. Enquanto era por oportunidade, criar a segunda parecia não
          ter acontecido — o evento existia, na linha do tempo que não estava à
          vista. */}
      <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 14 }}>
        <LeadTimeline conversationId={conversation.id} refreshKey={historicoKey} />
      </div>

      {scheduling !== null && (
        <ScheduleModal
          leadId={scheduling || (card.abertas[0]?.id ?? '')}
          conversationId={conversation.id}
          /* Já é cliente: o nome é só informativo. Ainda não é: os campos vêm
             preenchidos com o contato e são editáveis — o WhatsApp costuma
             trazer um apelido no lugar do nome. */
          clienteLigado={cliente ? cliente.name : null}
          clienteId={cliente?.id ?? null}
          contatoInicial={{ nome, telefone }}
          procedimentosDeInteresse={(card.abertas.find(o => o.id === (scheduling || card.abertas[0]?.id))?.procedure_ids) ?? []}
          branches={unidadesDeAgendar ?? branches}
          onClose={() => setScheduling(null)}
          onScheduled={() => { setScheduling(null); void recarregar(); setHistoricoKey(k => k + 1); onLeadChanged?.() }}
        />
      )}

      {convertOpen && (
        <JanelaDeCadastro onFechar={fecharCadastro}>
          {venderAposCadastro && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginBottom: 14 }}>
              Para vender, primeiro o cadastro. Ao salvar, a venda abre no PDV.
            </p>
          )}
          <ClientForm
            /* A ficha é da REDE (H16): nasce na unidade do endereço — no
               portal da rede, sem unidade —, sem pergunta (auditoria das
               regras, 18/11). */
            branchId={branches.find(b => b.slug === slug)?.id ?? ''}
            slug={slug}
            branches={branches}
            conversationId={conversation.id}
            leadId={card.abertas[0]?.id}
            // O e-mail é o da pessoa; sem ele, o da oportunidade (A16: a cópia do
            // card tinha o e-mail, e o cadastro vinha sem).
            // TG-10 (princípio 3): as tags do contato chegam à ficha ao ligar a conversa — abrem marcadas e fixas.
            prefill={{ name: nome, phone: telefone || undefined, email: email || [...card.abertas, ...card.concluidas].find(o => o.email)?.email || undefined, tags, tagsDe: 'contato' }}
            onSuccess={handleConverted}
            showCancelButton
            onCancel={fecharCadastro}
          />
        </JanelaDeCadastro>
      )}
    </div>
  )
}

/**
 * O cadastro do cliente pelo painel, no `<dialog>` nativo dos modais do
 * sistema. Era um `div` fixo com `z-index`, e a topbar desenhava por cima do
 * cabeçalho dele (e o formulário longo saía da tela). O `<dialog>` aberto por
 * `showModal()` vai para a camada de cima do navegador, acima de qualquer
 * `z-index`; o `.modal-container` limita a altura à tela e o corpo rola. No
 * celular vira a folha de baixo, como os outros.
 */
function JanelaDeCadastro({ onFechar, children }: { onFechar: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="modal modal-flex" style={{ maxWidth: 520, textAlign: 'left' }}
      aria-label="Cadastrar como cliente"
      // Esc fecha o <dialog> sozinho: o estado do painel acompanha.
      onClose={onFechar}
      onClick={e => { if (e.target === ref.current) onFechar() }}>
      <div className="modal-container">
        <div style={{ flexShrink: 0, borderBottom: '1px solid var(--hairline)', padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>Cadastrar como cliente</h2>
          <button type="button" className="btn-ghost" onClick={onFechar} style={{ padding: 6 }} aria-label="Fechar"><X size={16} /></button>
        </div>
        <div className="modal-body" style={{ padding: '20px 24px 24px' }}>
          {children}
        </div>
      </div>
    </dialog>
  )
}

/** Uma oportunidade aberta: resumo sempre visível, detalhes ao expandir. */
function OportunidadeItem({
  oportunidade: o, stages, funnels, corDaEtapa, procedimentos, slug, disabled, aberta,
  onToggle, onConcluir, onMudou, onAgendar, onPerder, perguntar,
}: {
  oportunidade: Oportunidade
  stages:   InboxStage[]
  funnels:  { id: string; name: string }[]
  /** Cor da etapa, que o quadro já usa e aqui era desperdiçada. */
  procedimentos: { id: string; name: string; price: number }[]
  corDaEtapa: string | null
  slug:     string
  disabled: boolean
  aberta:   boolean
  onToggle:   () => void
  onConcluir: (situacao: 'OPEN' | 'WON' | 'LOST') => void
  /** Escolheu uma etapa de desfecho perdido: quem chama pergunta o motivo. */
  onPerder:   (etapa: string, disparar: boolean) => void
  /** A35 da 22ª: a pergunta das automações do painel. */
  perguntar:  ReturnType<typeof usePerguntaDasAutomacoes>['perguntar']
  onMudou:    () => void
  /** Ausente: a agenda está fora do plano da rede. */
  onAgendar?: () => void
}) {
  const [stageId, setStageId] = useState(o.crm_stage_id ?? '')
  const [notes,   setNotes]   = useState(o.notes ?? '')
  const [source,  setSource]  = useState(o.source ?? '')
  // A14 da 7ª simulação: as origens são da clínica (Configurar funis).
  const origensDaRede = useOrigensDaRede(aberta)
  const origens = origensDaRede?.length ? origensDaRede : LEAD_SOURCES.map(x => x.key)
  const [valor,   setValor]   = useState(o.value === null ? '' : String(o.value).replace('.', ','))
  const [procs,   setProcs]   = useState<string[]>(o.procedure_ids)
  const [salvando, startSave] = useTransition()

  const somaDosProcedimentos = procs.reduce(
    (t, id) => t + (procedimentos.find(p => p.id === id)?.price ?? 0), 0,
  )

  async function mudarEtapa(next: string) {
    if (!next || next === stageId) return
    // A35 da 22ª: automação ligada que casa com a mudança → "Disparar?" antes.
    const disparar = await perguntar(() => automacoesAoMoverOCard(o.id, next))
    if (disparar === null) return
    if (stages.find(s => s.id === next)?.outcome === 'LOST') { onPerder(next, disparar); return }
    setStageId(next)
    startSave(async () => {
      await updateLeadStage(o.id, next, slug, null, disparar)
      onMudou()
    })
  }

  function salvarDetalhes() {
    const fd = new FormData()
    fd.set('_leadId', o.id)
    fd.set('_slug', slug)
    fd.set('name', o.name)
    fd.set('phone', o.phone ?? '')
    fd.set('email', o.email ?? '')
    fd.set('social_media', o.social_media ?? '')
    fd.set('source', source)
    fd.set('notes', notes)
    fd.set('crm_stage_id', stageId)
    fd.set('procedure_ids', JSON.stringify(procs))
    fd.set('value', valor)
    startSave(async () => {
      await updateLead(undefined, fd)
      onMudou()
    })
  }

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={onToggle}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 9,
          padding: '10px 11px', border: 'none', background: 'var(--surface)',
          cursor: 'pointer', textAlign: 'left',
        }}
      >
        {/* Faixa na cor da etapa: é como o quadro identifica em que ponto o
            negócio está, e repetir o código de cor aqui poupa a leitura. */}
        <span style={{
          width: 3, alignSelf: 'stretch', borderRadius: 99, flexShrink: 0,
          background: corDaEtapa ?? 'var(--border)',
        }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {o.funnel_name ?? 'Sem funil'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3, flexWrap: 'wrap' }}>
            <span style={{
              fontSize: 'var(--text-overline)', fontWeight: 700, padding: '1px 7px', borderRadius: 99,
              color: corDaEtapa ?? 'var(--text-muted)',
              background: corDaEtapa ? `${corDaEtapa}1a` : 'var(--bg-app)',
            }}>
              {o.stage_name ?? 'Sem etapa'}
            </span>
            {o.value !== null && (
              <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 800, color: 'var(--text)' }}>
                {fmtBRL(o.value)}
              </span>
            )}
            {o.owner_name && (
              <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>{o.owner_name}</span>
            )}
          </div>
        </div>
        <ChevronDown
          size={13}
          style={{ flexShrink: 0, color: 'var(--text-faint)', transform: aberta ? 'rotate(180deg)' : 'none', transition: 'transform 120ms' }}
        />
      </button>

      {aberta && (
        <div style={{ padding: '10px', borderTop: '1px solid var(--hairline)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <select className="field" value={stageId} disabled={disabled}
            onChange={e => void mudarEtapa(e.target.value)} style={{ fontSize: 'var(--text-sm-sz)' }}>
            <option value="">—</option>
            <StageOptions funnels={funnels} stages={stages} />
          </select>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            {source
              ? <TagBadge
                  label={LEAD_SOURCES.find(s => s.key === source)?.label ?? source}
                  style={sourceStyle(source)} size="xs"
                  onRemove={disabled ? undefined : () => { setSource(''); }}
                />
              : <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>Origem não informada</span>}
          </div>
          <PickerCompacto
            icone={<Compass size={12} />}
            rotuloBotao={source ? 'Alterar origem' : 'Definir origem'}
            opcoes={[...new Set([...origens, ...(source ? [source] : [])])].map(x => ({ valor: x, rotulo: x }))}
            selecionadas={source ? [source] : []}
            disabled={disabled}
            textoListaVazia="Nenhuma origem cadastrada."
            onEscolher={setSource}
          />

          {/* Produto e valor: o que está sendo negociado, e por quanto. */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
            {procs.map(id => {
              const p = procedimentos.find(x => x.id === id)
              return (
                <TagBadge
                  key={id}
                  label={p?.name ?? 'Procedimento'}
                  size="xs"
                  onRemove={disabled ? undefined : () => setProcs(prev => prev.filter(x => x !== id))}
                />
              )
            })}
            <PickerCompacto
              icone={<Package size={12} />}
              rotuloBotao={procs.length > 0 ? 'Editar produtos' : 'Adicionar produto'}
              opcoes={procedimentos.map(p => ({
                valor: p.id,
                rotulo: p.price > 0 ? `${p.name} · ${fmtBRL(p.price)}` : p.name,
              }))}
              selecionadas={procs}
              multiplo
              disabled={disabled}
              larguraPainel={252}
              textoListaVazia="Nenhum procedimento ativo na rede."
              onEscolher={id => setProcs(prev =>
                prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', flexShrink: 0 }}>R$</span>
            <input
              className="field"
              value={valor}
              disabled={disabled}
              inputMode="decimal"
              placeholder="Valor estimado"
              onChange={e => setValor(e.target.value)}
              style={{ fontSize: 'var(--text-sm-sz)', padding: '6px 9px' }}
            />
            {/* Sugestão, não preenchimento automático: o preço de tabela é
                ponto de partida, e desconto é a regra, não a exceção. */}
            {somaDosProcedimentos > 0 && !valor && !disabled && (
              <button type="button" className="btn-ghost"
                onClick={() => setValor(String(somaDosProcedimentos).replace('.', ','))}
                style={{ fontSize: 'var(--text-overline)', padding: '4px 6px', flexShrink: 0 }}
                title="Usar a soma dos procedimentos">
                {fmtBRL(somaDosProcedimentos)}
              </button>
            )}
          </div>

          <textarea className="field" value={notes} disabled={disabled} rows={2}
            placeholder="Anotações sobre esta oportunidade…"
            onChange={e => setNotes(e.target.value)}
            style={{ fontSize: 'var(--text-sm-sz)', resize: 'vertical' }} />

          {!disabled && (
            <>
              <button type="button" className="btn-ghost" onClick={salvarDetalhes}
                disabled={salvando} style={{ alignSelf: 'flex-start', fontSize: 'var(--text-xs-sz)' }}>
                {salvando ? 'Salvando…' : 'Salvar detalhes'}
              </button>

              {/* Situação: três estados, não dois botões de saída.
                  Ganhar é a conclusão do NEGÓCIO e não cria cliente — são gestos
                  separados, e amarrá-los faria o funil mentir sobre vendas de
                  quem não quis deixar CPF. Reabrir existe porque marcar errado
                  acontece, e sem ele a única saída seria arrastar o card no
                  quadro. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Situação
                </span>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  <SegSelect
                    options={[
                      { key: 'OPEN', label: 'Em aberto' },
                      { key: 'WON',  label: 'Ganha' },
                      { key: 'LOST', label: 'Perdida' },
                    ]}
                    value={o.outcome}
                    onSelect={k => { if (k !== o.outcome) onConcluir(k as 'OPEN' | 'WON' | 'LOST') }}
                    ariaLabel="Desfecho da oportunidade"
                  />
                </div>
              </div>

              {/* Agenda, não desfecho: marca um atendimento e o registra na
                  linha do tempo desta oportunidade. */}
              {onAgendar && (
                <button type="button" className="btn-ghost" onClick={onAgendar}
                  style={{ alignSelf: 'flex-start', fontSize: 'var(--text-xs-sz)' }}>
                  <CalendarPlus size={12} /> Agendar atendimento
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Botão que vira seletor de funil. Fechado por padrão, como o resto do painel. */
function NovaOportunidade({
  funnels, pendente, destaque, onCriar,
}: {
  funnels:  { id: string; name: string }[]
  pendente: boolean
  destaque: boolean
  onCriar:  (funnelId: string) => void
}) {
  const [aberto, setAberto] = useState(false)
  const classe = destaque ? 'btn-secondary' : 'btn-ghost'

  if (funnels.length === 0) {
    return (
      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', margin: 0 }}>
        Crie um funil em Oportunidades para poder abrir negócios.
      </p>
    )
  }

  // Um funil só não é escolha: cria direto.
  if (funnels.length === 1) {
    return (
      <button type="button" className={classe} disabled={pendente}
        onClick={() => onCriar(funnels[0]!.id)}
        style={{ alignSelf: 'flex-start', fontSize: 'var(--text-xs-sz)' }}>
        <Plus size={12} /> {pendente ? 'Criando…' : 'Nova oportunidade'}
      </button>
    )
  }

  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className={classe} disabled={pendente}
        onClick={() => setAberto(a => !a)}
        style={{ fontSize: 'var(--text-xs-sz)' }}>
        <Plus size={12} /> {pendente ? 'Criando…' : 'Nova oportunidade'}
      </button>

      {aberto && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 30 }} onClick={() => setAberto(false)} />
          <div style={{
            position: 'absolute', top: 30, left: 0, zIndex: 31, width: 200,
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 10, padding: 6,
          }}>
            <div style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', padding: '2px 6px 4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Em qual funil?
            </div>
            {funnels.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => { setAberto(false); onCriar(f.id) }}
                style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  padding: '6px', borderRadius: 6, border: 'none', background: 'transparent',
                  cursor: 'pointer', fontSize: 'var(--text-sm-sz)', color: 'var(--text)',
                }}
              >
                {f.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// --- Modal de agendamento ----------------------------------------------------

/**
 * O agendar da OPORTUNIDADE: o do painel do inbox e o do card do quadro (A16
 * da 6ª simulação: o card não tinha "Agendar"). Sem conversa, vale a de origem
 * do lead (ou nenhuma) — quem decide é `createCrmAppointment`.
 */
export function ScheduleModal({
  leadId, conversationId, clienteLigado, clienteId, contatoInicial, branches, onClose, onScheduled,
  procedimentosDeInteresse,
}: {
  leadId:         string
  conversationId: string | null
  /** Nome do cliente já ligado à conversa, ou `null` quando ainda não há ficha. */
  clienteLigado:  string | null
  /** O cliente já ligado: é dele que vêm os créditos (o que já pagou). */
  clienteId:      string | null
  contatoInicial: { nome: string; telefone: string }
  branches:       PanelBranch[]
  onClose:        () => void
  onScheduled:    () => void
  /** Os procedimentos de interesse do card: o primeiro que a unidade oferece vem escolhido (A1 da 11ª). */
  procedimentosDeInteresse?: string[]
}) {
  // A hora escolhida é a do relógio da unidade (F62).
  const fuso = useFuso()
  const [nome,     setNome]     = useState(contatoInicial.nome)
  const [telefone, setTelefone] = useState(maskPhone(contatoInicial.telefone))
  // Sobra da F33 (8ª simulação; princípio 3): com duas ou mais unidades,
  // nenhuma vem escolhida — nascia na primeira em ordem alfabética.
  // AG2 do Bloco Tags (2026-11-14): a tag não escolhe a unidade (não existe
  // tag de unidade) — quem agenda escolhe na caixa.
  const [branchId,   setBranchId]   = useState(() => unidadeInicial(branches))
  const [data,       setData]       = useState<CrmSchedulingData | null>(null)
  const [loadingData, setLoadingData] = useState(!!branchId)
  const [procedureId, setProcedureId] = useState('')
  // A1 da 11ª: o procedimento que veio escolhido, e de onde (a tela diz).
  const [sugerido, setSugerido] = useState<SugestaoDoAgendar | null>(null)
  const interesseRef = useRef<string[]>(procedimentosDeInteresse ?? [])
  const [professionalId, setProfessionalId] = useState('')
  const [roomId,     setRoomId]     = useState('')
  const [date,       setDate]       = useState(() => hojeNoFuso(fuso))
  // Revisão da A3 da 65ª (FU-02): a janela abre no hoje da UNIDADE. Até o fuso
  // dela chegar, o da tela; chegou e a pessoa não mexeu na data, o dela.
  const mexeuNaData = useRef(false)
  const [slots,      setSlots]      = useState<string[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [slot,       setSlot]       = useState('')
  const [saving,     startSave]     = useTransition()
  const [error,      setError]      = useState<string | null>(null)

  // O que o cliente já pagou (fase 3 de "Vender"): usar fixa o procedimento.
  const [creditos, setCreditos] = useState<CreditoParaAgendar[]>([])
  const [creditoSel, setCreditoSel] = useState('')
  useEffect(() => {
    if (!clienteId) return
    let vivo = true
    creditosParaAgendar(clienteId).then(c => { if (vivo) setCreditos(c) }).catch(() => { /* sem créditos a oferecer */ })
    return () => { vivo = false }
  }, [clienteId])
  const chaveDoCredito = (c: CreditoParaAgendar) => `${c.tipo}:${c.id}`
  const credito = creditos.find(c => chaveDoCredito(c) === creditoSel) ?? null

  // A3 da 65ª (FU-02, FU-04): os horários livres são os do relógio da UNIDADE
  // escolhida; a janela diz qual é e lê nele a hora escolhida (no portal da
  // rede com fusos diferentes, o da tela é o de Brasília). Antes de carregar, o da tela.
  const fusoDaUnidade = data?.fuso ?? fuso
  const durationMin = data?.procedures.find(p => p.id === procedureId)?.duration_min ?? 60

  // O plano com o mesmo procedimento (D-18, A68; r2-age-07 — o Heitor, 03/11:
  // "Pôr o aviso também no agendar pelo CRM"): a cliente já ligada tem plano
  // proposto ou fechado com este procedimento — "Agendar pelo plano?". A
  // MESMA conta do modal da agenda (avisoDoPlanoAoAgendar). Só aviso.
  const pathname = usePathname()
  const chaveDoPlano = clienteId && procedureId && !credito ? `${clienteId}|${procedureId}` : ''
  const [avisoDoPlano, setAvisoDoPlano] = useState<{ chave: string; texto: string; planId: string } | null>(null)
  useEffect(() => {
    if (!chaveDoPlano || !clienteId) return
    let vivo = true
    avisoDoPlanoAoAgendar(clienteId, procedureId)
      .then(r => { if (vivo) setAvisoDoPlano(r ? { chave: chaveDoPlano, ...r } : null) })
      .catch(() => { /* sem aviso */ })
    return () => { vivo = false }
  }, [chaveDoPlano, clienteId, procedureId])
  const avisoDoPlanoAgora = avisoDoPlano && avisoDoPlano.chave === chaveDoPlano ? avisoDoPlano : null
  const slugDaUnidade = branches.find(b => b.id === branchId)?.slug ?? null

  // Trocou a unidade: o que era da anterior sai no render (e não num efeito).
  const [unidadeAnterior, setUnidadeAnterior] = useState(branchId)
  if (unidadeAnterior !== branchId) {
    setUnidadeAnterior(branchId)
    setLoadingData(!!branchId)
    setData(null); setProcedureId(credito?.procedureId ?? ''); setProfessionalId(''); setRoomId(''); setSlots([]); setSlot('')
  }

  // Carrega profissionais/procedimentos/salas da unidade
  useEffect(() => {
    if (!branchId) return
    let active = true
    getCrmSchedulingData(branchId).then(d => {
      if (!active) return
      setData(d); setLoadingData(false)
      setDate(atual => (mexeuNaData.current ? atual : hojeNoFuso(d.fuso)))
      // A1 da 11ª: o de interesse do card (ou a avaliação da unidade) vem
      // escolhido — só se ninguém escolheu antes nem há crédito fixando outro.
      const s = sugestaoDoAgendar(d.procedures, interesseRef.current)
      setSugerido(s)
      setProcedureId(atual => atual || (s?.id ?? ''))
    })
    return () => { active = false }
  }, [branchId])

  // Carrega horários livres. Mudou qualquer coisa que define a grade: zera
  // horário e lista no render; o efeito só busca.
  const pronto = !!(branchId && professionalId && date && procedureId)
  const chaveDaGrade = pronto ? [branchId, professionalId, date, procedureId, durationMin].join('|') : ''
  const [gradeAnterior, setGradeAnterior] = useState(chaveDaGrade)
  if (gradeAnterior !== chaveDaGrade) {
    setGradeAnterior(chaveDaGrade)
    setSlots([])
    setSlot('')
    setLoadingSlots(pronto)
  }

  useEffect(() => {
    if (!(branchId && professionalId && date && procedureId)) return
    let active = true
    getCrmSlots(branchId, professionalId, date, durationMin).then(s => { if (active) { setSlots(s); setLoadingSlots(false) } })
    return () => { active = false }
  }, [branchId, professionalId, date, procedureId, durationMin])

  // As salas (D5, 2026-10-30): só as que servem ao procedimento, dizendo a
  // ocupada no horário; a primeira livre vem escolhida até a pessoa escolher.
  const temSalas = !!data && data.rooms.length > 0
  const horarioDaSala = slot ? instanteDoAgendarPeloCard({ date, slot, fusoDaUnidade: data?.fuso ?? null, fusoDaTela: fuso }) : null
  const chaveDasSalas = `${branchId}|${procedureId}|${horarioDaSala}`
  const [salasDoServidor, setSalasDoServidor] = useState<{ chave: string; salas: SalaParaAgendar[]; sugerida: string | null } | null>(null)
  useEffect(() => {
    if (!temSalas || !branchId) return
    let vivo = true
    salasParaAgendarNoCrm(branchId, procedureId || null, horarioDaSala)
      .then(r => { if (vivo) setSalasDoServidor({ chave: chaveDasSalas, ...r }) })
      // Falhou: fica a lista da unidade, sem sugestão (e o "Agendar" não espera para sempre).
      .catch(() => { if (vivo) setSalasDoServidor({ chave: chaveDasSalas, salas: (data?.rooms ?? []).map(r => ({ id: r.id, name: r.name, livre: true })), sugerida: null }) })
    return () => { vivo = false }
  }, [temSalas, branchId, procedureId, horarioDaSala, chaveDasSalas, data?.rooms])
  const salasOferecidas: SalaParaAgendar[] = salasDoServidor?.chave === chaveDasSalas
    ? salasDoServidor.salas
    : (data?.rooms ?? []).map(r => ({ id: r.id, name: r.name, livre: true }))
  // D12 da 7ª simulação: a sala sugerida chega do servidor DEPOIS do horário;
  // quem clicava "Agendar" antes dela gravava sem sala, e a janela, logo
  // depois, mostrava a sugerida escolhida. Enquanto a lista do horário não
  // chega, o "Agendar" espera — o que a janela mostra é o que grava.
  const carregandoSalas = temSalas && !!branchId && salasDoServidor?.chave !== chaveDasSalas
  const salaFinal = roomId !== ''
    ? (roomId === '-' ? '' : salasOferecidas.some(s => s.id === roomId) ? roomId : '')
    : (salasDoServidor?.chave === chaveDasSalas ? (salasDoServidor.sugerida ?? '') : '')

  // "Já existe a ficha de X" (r2-cli-01): a ficha que já existe para o nome e
  // o telefone digitados — nada foi gravado; a resposta agenda.
  const [jaExiste, setJaExiste] = useState<FichaQueJaExiste | null>(null)
  const [respostaJaExiste, setRespostaJaExiste] = useState('')

  function handleSubmit(resposta: string = respostaJaExiste) {
    if (carregandoSalas) return
    setError(null)
    setJaExiste(null)
    if (!branchId)                        { setError('Selecione a unidade.'); return }
    if (!professionalId)                  { setError('Selecione o profissional.'); return }
    if (!procedureId)                     { setError('Selecione o procedimento.'); return }
    if (!slot)                            { setError('Selecione um horário.'); return }
    if (!clienteLigado) {
      if (nome.trim().length < 2)                   { setError('Informe o nome de quem será atendido.'); return }
      if (telefone.replace(/\D/g, '').length < 10)  { setError('Informe um telefone com DDD.'); return }
    }

    const scheduledAt = instanteDoAgendarPeloCard({ date, slot, fusoDaUnidade: data?.fuso ?? null, fusoDaTela: fuso })
    startSave(async () => {
      const res = await createCrmAppointment({
        leadId,
        conversationId,
        branchId,
        professionalId,
        procedureId,
        scheduledAt,
        roomId: salaFinal || null,
        contato: clienteLigado ? null : { nome: nome.trim(), telefone: telefone.trim() },
        credito: credito ? { tipo: credito.tipo, id: credito.id } : null,
        jaExiste: resposta || null,
      })
      if (res.jaExiste) { setJaExiste(res.jaExiste); return }
      if (res.error) { setError(res.error); return }
      onScheduled()
    })
  }

  const selectStyle: React.CSSProperties = { fontSize: 'var(--text-base-sz)', width: '100%' }

  return (
    <JanelaModal onFechar={onClose} rotulo="Novo agendamento" largura={400}>
      <div>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Novo agendamento</h3>
          <button type="button" onClick={onClose} style={{
            width: 28, height: 28, borderRadius: 8, border: '1px solid var(--border)',
            background: 'var(--bg-app)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)',
          }}>
            <X size={14} />
          </button>
        </div>

        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Quem será atendido — vem da conversa, editável.
              Antes era preciso converter o contato em cliente (CPF + e-mail)
              para chegar até aqui. */}
          {clienteLigado ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 11px', borderRadius: 9, background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-border)' }}>
              <UserCheck size={13} style={{ color: 'var(--brand)', flexShrink: 0 }} />
              <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--brand)' }}>{clienteLigado}</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={labelStyle}>Quem será atendido</span>
                <Dica rotulo="Sobre o cadastro de quem será atendido">
                  O cliente é criado com estes dados. CPF e e-mail ficam para quando houver ficha completa.
                </Dica>
              </span>
              <input className="field" value={nome} onChange={e => setNome(e.target.value)}
                placeholder="Nome" style={{ fontSize: 'var(--text-base-sz)' }} />
              <input className="field" value={telefone} onChange={e => setTelefone(e.target.value)}
                placeholder="Telefone com DDD" style={{ fontSize: 'var(--text-base-sz)' }} />
            </div>
          )}

          {creditos.length > 0 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {/* A3 da 25ª: "Incluído", não "Já pago" (o crediário tem parcelas em aberto). */}
              <span style={labelStyle}>Incluído</span>
              <select className="field" aria-label="Usar o que já está incluído" value={creditoSel} style={selectStyle}
                onChange={e => {
                  setCreditoSel(e.target.value)
                  const c = creditos.find(x => chaveDoCredito(x) === e.target.value)
                  if (c) setProcedureId(c.procedureId)
                }}>
                <option value="">Não usar — cobrar no atendimento</option>
                {creditos.map(c => (
                  <option key={chaveDoCredito(c)} value={chaveDoCredito(c)}>
                    {c.procedimento} — {c.origem} · {c.restantes} restante{c.restantes > 1 ? 's' : ''} ({formatBRL(c.preco)})
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Unidade (AG2 do Bloco Tags): uma caixa simples, só quando a rede tem
              mais de uma — com uma, ela já vem escolhida e a caixa não aparece. */}
          {branches.length !== 1 && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={labelStyle}>Unidade</span>
            <select className="field" value={branchId} onChange={e => setBranchId(e.target.value)} style={selectStyle}>
              {branches.length === 0 && <option value="">Nenhuma unidade</option>}
              {branches.length > 1 && !branchId && <option value="">Selecione a unidade…</option>}
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          )}

          {/* Procedimento. Havia um checkbox "Consulta de avaliação" acima que
              escondia esta lista e marcava o agendamento SEM procedimento — a
              avaliação virou um procedimento como outro qualquer, e escolhê-la
              é escolhê-la aqui (2026-09-25). */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={labelStyle}>Procedimento</span>
            <select className="field" value={procedureId} disabled={loadingData || !!credito} onChange={e => setProcedureId(e.target.value)} style={selectStyle}>
              <option value="">{loadingData ? 'Carregando…' : 'Selecione…'}</option>
              {data?.procedures.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {sugerido && sugerido.id === procedureId && !credito && (
            <span data-procedimento-sugerido={sugerido.motivo} style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
              {TEXTO_DA_SUGESTAO[sugerido.motivo]}
            </span>
          )}
          {/* Fora do label: o aviso não entra no nome do campo. */}
          {avisoDoPlanoAgora && (
            <span data-aviso-do-plano role="status" style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', marginTop: 2 }}>
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden />
              <span>
                {avisoDoPlanoAgora.texto}{' '}
                <Link href={rotaNoPortal(pathname, slugDaUnidade, `/planejamentos/${avisoDoPlanoAgora.planId}`)} style={{ color: 'var(--brand)', fontWeight: 700 }}>
                  Abrir o plano
                </Link>
              </span>
            </span>
          )}

          {/* Profissional */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={labelStyle}>Profissional</span>
            <select className="field" value={professionalId} disabled={loadingData} onChange={e => setProfessionalId(e.target.value)} style={selectStyle}>
              <option value="">{loadingData ? 'Carregando…' : 'Selecione…'}</option>
              {data?.professionals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>

          {/* Sala (opcional) */}
          {temSalas && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={labelStyle}>Sala (opcional)</span>
              {/* "-" = "Nenhuma"; o estado vazio = ninguém escolheu (vale a sugerida). */}
              <select className="field" value={salaFinal || '-'} onChange={e => setRoomId(e.target.value)} style={selectStyle}>
                <option value="-">Nenhuma</option>
                {/* R13/R14 (o Heitor, 26/11): "Só mostra os horarios, salas e pessoas que estão livres" — a
                    ocupada ou bloqueada não aparece; só a já escolhida fica, marcada. */}
                {soOQueEstaLivre(salasOferecidas, salaFinal).map(r => (
                  <option key={r.id} value={r.id}>{rotuloDaEscolhida(r.name, r.livre ? null : r.indisponivel ?? 'ocupada')}</option>
                ))}
              </select>
              {salasOferecidas.length > 0 && !salasOferecidas.some(r => r.livre) && (
                <span data-nenhuma-sala-livre style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                  Nenhuma sala está livre nesse horário: o agendamento vai sem sala.
                </span>
              )}
            </label>
          )}

          {/* Data */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={labelStyle}>Dia</span>
            <input type="date" className="field" value={date} onChange={e => { mexeuNaData.current = true; setDate(e.target.value) }} style={selectStyle} />
          </label>

          {/* Horários */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {/* A24 da 22ª (princípio 3): os chips iguais pareciam a grade inteira — são só os livres. */}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={labelStyle}>{!loadingSlots && slots.length > 0 ? `Horários livres · ${slots.length}` : 'Horário'}<span style={{ textTransform: 'none', letterSpacing: 0 }}><NotaDoFuso fuso={fusoDaUnidade} prefixo=" · " /></span></span>
              {!loadingSlots && slots.length > 0 && (
                <Dica rotulo="Sobre os horários livres">
                  Só aparecem os horários em que quem atende está livre para a duração do procedimento; os ocupados e os bloqueados ficam de fora.
                </Dica>
              )}
            </span>
            {loadingSlots ? (
              <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Carregando horários…</span>
            ) : slots.length === 0 ? (
              <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>
                {professionalId && procedureId ? 'Sem horários livres neste dia.' : 'Escolha profissional e procedimento.'}
              </span>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {slots.map(h => (
                  <button key={h} type="button" onClick={() => setSlot(h)}
                    style={{
                      fontSize: 'var(--text-sm-sz)', fontWeight: 700, padding: '5px 11px', borderRadius: 99, cursor: 'pointer',
                      border: slot === h ? '1.5px solid var(--brand)' : '1.5px solid var(--border)',
                      background: slot === h ? 'var(--brand-soft)' : 'var(--bg-app)',
                      color: slot === h ? 'var(--brand)' : 'var(--text-muted)',
                    }}>
                    {h}
                  </button>
                ))}
              </div>
            )}
          </div>

          {jaExiste && !clienteLigado && (
            <PerguntaJaExiste
              ficha={jaExiste} pending={saving}
              aoCadastrarMesmoAssim={id => {
                const resposta = [...respostaJaExiste.split(' ').filter(Boolean), `cadastrar:${id}`].join(' ')
                setRespostaJaExiste(resposta)
                handleSubmit(resposta)
              }}
              aoAtualizar={id => handleSubmit(`atualizar:${id}`)}
              aoUsar={id => handleSubmit(`usar:${id}`)}
            />
          )}

          {error && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', background: 'var(--warning-soft)', borderRadius: 8, padding: '8px 12px', fontWeight: 700 }}>
              {error}
            </p>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={() => handleSubmit()} disabled={saving || !slot || carregandoSalas}>
              <Check size={14} /> {saving ? 'Agendando…' : carregandoSalas && slot ? 'Conferindo as salas…' : 'Agendar'}
            </button>
          </div>
        </div>
      </div>
    </JanelaModal>
  )
}

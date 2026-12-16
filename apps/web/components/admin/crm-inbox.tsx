'use client'

import {
  useState, useRef, useEffect, useTransition, useCallback,
} from 'react'
import {
  Search, MessageSquare, Phone, Mail, AtSign,
  Send, ChevronDown, ChevronUp, CheckCheck, AlertCircle, AlertTriangle, Plus, X, Paperclip, FileText, Zap, UserCheck,
  Mic, Square,
  ArrowLeft,
  Megaphone,
  Reply, Pencil, Check, RotateCw,
} from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { formatarNoFuso, diaRelativo } from '@/lib/formatar-no-fuso'
import { useSinais, useSinalDaConversa } from '@/components/shared/realtime-refresher'
import {
  getMessages, sendMessage, sendMediaMessage, markConversationRead,
  setConversationStatus, createConversationForLead, getMessageMediaUrl, editMessage, reenviarMensagem,
  numerosParaResponderAConversa, responderPorOutroNumero,
  type Conversation, type Message, type InboxChannel, type ConvStatus,
  type ReplyPreview, type AnuncioDaMensagem,
  type PaginaDoInbox, type CursorDoInbox, type OpcoesDoInbox,
} from '@/actions/inbox'
import { InboxLeadPanel, type PanelBranch } from '@/components/admin/inbox-lead-panel'
import { nomeDoAnuncio, legendaDoAnuncio } from '@/lib/ads/rotulo'
import { conversaCasaComBusca } from '@/lib/inbox/busca'
import { recusaDoNumeroRemovido } from '@/lib/inbox/numero-removido-texto'
import {
  InboxFiltros, ChipsDeFiltro, passaNosFiltros, contarFiltros,
  FILTROS_VAZIOS, type FiltrosInbox,
} from '@/components/admin/inbox-filtros'
import { TagBadge } from '@/components/shared/tag-badge'
import { estadoDaJanela } from '@/lib/channels/window'
import { InboxTemplatePicker } from '@/components/admin/inbox-template-picker'
import { InboxQuickReplies } from '@/components/admin/inbox-quick-replies'
import { useAnexos, PainelDeAnexo, BotoesDeAnexo } from '@/components/admin/inbox-anexos'
import {
  secondsSince, agingLevel, AGING_STYLE, AWAITING_THRESHOLDS,
  formatDurationShort, formatDurationLong, iniciaisDoNome,
  maskPhone,
} from '@estetica-os/utils'
import { JanelaModal } from '@/components/shared/janela-modal'
import { agruparPorDia } from '@/lib/inbox/dias-da-conversa'
import { AVISO_SEM_NUMERO_LIGADO } from '@/lib/inbox/aviso-sem-numero'
import { textoDoNumeroDeSaida } from '@/lib/inbox/numero-da-bolha'
import { trocarOtimista } from '@/lib/inbox/bolha-otimista'
import { comPreviaDaMensagem } from '@/lib/inbox/previa'
import { janelaFechadaNaCaixaDeSaida } from '@/lib/inbox/janela-da-caixa-de-saida'
import { mostraACaixaNaFila } from '@/lib/inbox/caixa-na-fila'
import type { AguardandoDoInbox } from '@/lib/inbox/pagina'
import { useFuso } from '@/components/shared/fuso'

// --- Gesto de puxar (só no celular) ---------------------------------------------

/** Mesmo corte do CSS: abaixo dele o card do contato é folha, não coluna. */
const CELULAR = '(max-width: 1023px)'
/** Menos que isto é toque, não arrasto — o botão de voltar continua clicável. */
const FOLGA_DO_TOQUE = 8
/** A partir daqui soltar o dedo completa o gesto; antes disso, desiste. */
const PUXAO_QUE_ABRE = 64

/**
 * Arrasto vertical num elemento que não rola, para abrir ou fechar a folha do
 * contato. Devolve os handlers e o quanto o dedo já andou na direção pedida
 * (`null` fora de um arrasto) — é esse número que desenha a folha seguindo o
 * dedo. O `touch-action: none` do elemento fica no CSS: sem ele o navegador
 * lê o mesmo gesto como "puxar para atualizar" e recarrega a página.
 */
function usePuxao(direcao: 'baixo' | 'cima', ativo: boolean, aoCompletar: () => void) {
  const inicio = useRef<number | null>(null)
  const andado = useRef(0)
  const [deslocamento, setDeslocamento] = useState<number | null>(null)

  const encerrar = (completou: boolean) => {
    if (inicio.current == null) return
    inicio.current = null
    setDeslocamento(null)
    if (completou && andado.current >= PUXAO_QUE_ABRE) aoCompletar()
  }

  return {
    deslocamento,
    handlers: {
      onTouchStart: (e: React.TouchEvent) => {
        const dedo = e.touches[0]
        if (!ativo || !dedo || e.touches.length !== 1 || !window.matchMedia(CELULAR).matches) return
        inicio.current = dedo.clientY
        andado.current = 0
      },
      onTouchMove: (e: React.TouchEvent) => {
        const dedo = e.touches[0]
        if (inicio.current == null || !dedo) return
        const dy = dedo.clientY - inicio.current
        andado.current = direcao === 'baixo' ? dy : -dy
        setDeslocamento(andado.current > FOLGA_DO_TOQUE ? andado.current : null)
      },
      onTouchEnd: () => encerrar(true),
      onTouchCancel: () => encerrar(false),
    },
  }
}

// --- Channel meta ------------------------------------------------------------

const CH = {
  whatsapp:  { label: 'WhatsApp',  color: '#25D366', bg: 'var(--success-bg)', border: '#25D36633' },
  instagram: { label: 'Instagram', color: '#E1306C', bg: 'var(--bg-app)', border: '#E1306C33' },
  messenger: { label: 'Messenger', color: '#0084FF', bg: 'var(--info-soft)', border: '#0084FF33' },
  email:     { label: 'E-mail',    color: 'var(--info)', bg: 'var(--info-soft)', border: 'color-mix(in srgb, var(--info) 20%, transparent)' },
  manual:    { label: 'Nota',      color: 'var(--text-faint)', bg: 'var(--bg-app)', border: 'var(--border)' },
} satisfies Record<InboxChannel, { label: string; color: string; bg: string; border: string }>

function ChannelBadge({ ch, size = 'sm' }: { ch: InboxChannel; size?: 'xs' | 'sm' }) {
  const m = CH[ch]
  return (
    <span style={{
      fontSize: size === 'xs' ? 10 : 11, fontWeight: 700,
      padding: size === 'xs' ? '2px 6px' : '3px 9px',
      borderRadius: 99, background: m.bg, color: m.color,
      border: `1px solid ${m.border}`,
      whiteSpace: 'nowrap',
    }}>
      {m.label}
    </span>
  )
}

function ChannelIcon({ ch }: { ch: InboxChannel }) {
  const p = { size: 13, color: CH[ch].color }
  if (ch === 'whatsapp')  return <Phone {...p} />
  if (ch === 'instagram') return <AtSign {...p} />
  if (ch === 'messenger') return <MessageSquare {...p} />
  if (ch === 'email')     return <Mail {...p} />
  return <MessageSquare size={13} color="var(--text-faint)" />
}

// O "Hoje" e a hora são os da UNIDADE (F64), não os do aparelho de quem abre.
function dayLabel(iso: string, fuso: string) {
  const rel = diaRelativo(iso, fuso)
  if (rel === 'hoje')  return 'Hoje'
  if (rel === 'ontem') return 'Ontem'
  return formatarNoFuso(iso, "d 'de' MMMM", fuso)
}

function relTime(iso: string | null, fuso: string) {
  if (!iso) return ''
  const rel = diaRelativo(iso, fuso)
  if (rel === 'hoje')  return formatarNoFuso(iso, 'HH:mm', fuso)
  if (rel === 'ontem') return 'Ontem'
  return formatarNoFuso(iso, 'dd/MM', fuso)
}

/**
 * Mesma ordem que `getConversations` devolve: mais recente primeiro, quem nunca
 * falou por último. Precisa existir no cliente porque o realtime entrega o
 * evento solto, sem reordenar a lista.
 */
function ordenarPorUltimaMensagem(convs: Conversation[]): Conversation[] {
  return [...convs].sort((a, b) => {
    if (!a.last_message_at) return 1
    if (!b.last_message_at) return -1
    return b.last_message_at.localeCompare(a.last_message_at)
  })
}

// --- Status chip -------------------------------------------------------------

const STATUS_META: Record<ConvStatus, { label: string; color: string; bg: string; border: string }> = {
  open:    { label: 'Aberta',    color: 'var(--success)', bg: 'var(--success-bg)', border: 'color-mix(in srgb, var(--success) 20%, transparent)' },
  pending: { label: 'Pendente',  color: 'var(--warning)', bg: 'var(--warning-soft)', border: 'color-mix(in srgb, var(--cat-5) 20%, transparent)' },
  closed:  { label: 'Encerrada', color: 'var(--text-faint)', bg: 'var(--bg-app)', border: 'var(--border)' },
}

// --- Left: conversation list item --------------------------------------------

/**
 * Uma linha da lista: uma CONVERSA.
 *
 * A fila foi por pessoa entre 2026-09-25 e 2026-09-26 — a mesma pessoa em duas
 * caixas virava uma linha só, e o clique escolhia a thread. O Heitor olhou com
 * um caso real e achou confuso: não dava para saber em qual conversa se ia
 * cair, nem alcançar a outra sem passar pelo painel. Voltou a ser uma linha por
 * conversa, e o que liga as duas é a PESSOA no painel do contato (as
 * oportunidades dela, as tags, o atalho "Também falou").
 *
 * `caixa` aparece quando a rede tem mais de uma: é o que distingue as duas
 * linhas da mesma pessoa no WhatsApp.
 */
function ConvItem({ conv, caixa, selected, onClick, nowMs }: {
  conv: Conversation; caixa: string | null; selected: boolean; onClick: () => void; nowMs: number | null
}) {
  // `nowMs` só existe depois de montar: 'há 4min' no servidor e 'há 5min' no
  // cliente é o bastante para o React descartar a árvore inteira na hidratação.
  const awaitingSecs = nowMs == null ? null : secondsSince(conv.awaiting_since, nowMs)
  const fuso = useFuso()
  return (
    <button
      type="button"
      className="inbox-conversa"
      onClick={onClick}
      style={{
        width: '100%', textAlign: 'left', cursor: 'pointer',
        padding: '11px 14px',
        background: selected ? 'var(--brand-soft)' : 'transparent',
        border: 'none', borderBottom: '1px solid var(--hairline)',
        transition: 'background 0.1s',
      }}
      onMouseEnter={e => { if (!selected) e.currentTarget.style.background = 'var(--bg-app)' }}
      onMouseLeave={e => { if (!selected) e.currentTarget.style.background = 'transparent' }}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        {/* Avatar */}
        <div style={{
          width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
          background: selected ? 'var(--brand)' : 'var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 'var(--text-base-sz)', fontWeight: 800,
          color: selected ? 'var(--on-brand)' : 'var(--text-muted)',
        }}>
          {iniciaisDoNome(conv.contact_name, 1)}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Name + time */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span style={{
              fontSize: 'var(--text-base-sz)', fontWeight: conv.unread_count > 0 ? 800 : 600,
              color: selected ? 'var(--brand)' : 'var(--text)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1,
            }}>
              {conv.contact_name ?? 'Sem nome'}
            </span>
            {/* Já é cliente: o comercial atende diferente quem já comprou, e
                precisa saber disso antes de abrir a conversa. */}
            {conv.eh_cliente && (
              <UserCheck size={11} color="var(--success)" style={{ flexShrink: 0 }} />
            )}
            {/* Veio de anúncio: muda a fila. Lead de campanha paga esfria em
                minutos, e quem escolhe a próxima conversa precisa ver isso
                antes de abrir. */}
            {conv.veio_de_anuncio && (
              <Megaphone size={11} color="var(--brand)" style={{ flexShrink: 0 }} aria-label="Veio de anúncio" />
            )}
            <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)', flexShrink: 0 }}>
              {relTime(conv.last_message_at, fuso)}
            </span>
          </div>

          {/* Channel + preview + unread */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
            <ChannelIcon ch={conv.channel} />
            <span style={{
              fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', flex: 1,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {conv.last_message ?? 'Nenhuma mensagem'}
            </span>
            {conv.unread_count > 0 && (
              <span style={{
                background: 'var(--brand)', color: 'var(--surface)',
                borderRadius: 99, fontSize: 'var(--text-overline)', fontWeight: 800,
                padding: '1px 6px', flexShrink: 0,
              }}>
                {conv.unread_count}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
            {conv.awaiting_since && awaitingSecs != null && (
              <TagBadge
                size="xs"
                label={`Aguardando ${formatDurationShort(awaitingSecs)}`}
                style={AGING_STYLE[agingLevel(awaitingSecs, AWAITING_THRESHOLDS)]}
              />
            )}
            {caixa && (
              <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>
                {caixa}
              </span>
            )}
            {conv.branch_name && (
              <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>
                {conv.branch_name}
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  )
}

// --- Right: message bubble ---------------------------------------------------

/** Rótulo curto da mídia, para a citação não mostrar "[image]" cru. */
const ROTULO_MIDIA: Record<string, string> = {
  image: 'Imagem', audio: 'Áudio', video: 'Vídeo', document: 'Documento',
}

function resumoDaCitada(preview: ReplyPreview): string {
  const texto = preview.content.trim()
  const rotulo = preview.media_type ? ROTULO_MIDIA[preview.media_type] : null
  if (rotulo && (!texto || texto.startsWith('['))) return rotulo
  return texto || 'Mensagem'
}

/**
 * Selo de "veio de anúncio" dentro da bolha.
 *
 * A **imagem** vem sempre que o aviso a trouxe — ela é guardada em base64
 * porque a URL que a Meta manda expira em quatro dias. Campanha e nome do
 * anúncio só aparecem com a integração Meta Ads conectada; sem ela o selo
 * continua valendo, porque saber que a pessoa veio de um anúncio já muda a
 * resposta, e o texto do criativo diz qual.
 */
function SeloDeAnuncio({ anuncio }: { anuncio: AnuncioDaMensagem }) {
  const linhas: { rotulo: string; valor: string }[] = []
  if (anuncio.campaignName) linhas.push({ rotulo: 'Campanha', valor: anuncio.campaignName })

  const nome = nomeDoAnuncio(anuncio)
  if (nome) linhas.push({ rotulo: 'Anúncio', valor: nome })

  const legenda = legendaDoAnuncio(anuncio)

  // O botão e o conjunto ficam no rodapé: contexto, não identidade.
  const rodape = [
    anuncio.plataforma,
    anuncio.adsetName,
    anuncio.headline ? `botão "${anuncio.headline}"` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div style={{
      background: 'var(--brand-soft)',
      border: '1px solid var(--brand-soft-border)',
      borderRadius: 8, padding: '6px 9px', marginBottom: 6,
      fontSize: 'var(--text-xs-sz)', lineHeight: 1.4, color: 'var(--text)',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4,
        fontSize: 'var(--text-overline)', fontWeight: 800, letterSpacing: '0.06em',
        textTransform: 'uppercase', color: 'var(--brand)', marginBottom: 3,
      }}>
        <Megaphone size={11} /> Veio de anúncio
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        {anuncio.imagem && (
          // A peça que a pessoa viu. Reconhecer a imagem é mais rápido que ler
          // o nome da campanha — quem atende sabe de cara de qual anúncio veio.
          <Image
            unoptimized
            src={anuncio.imagem}
            alt="Criativo do anúncio"
            width={44} height={44}
            style={{
              width: 44, height: 44, objectFit: 'cover', flexShrink: 0,
              borderRadius: 6, border: '1px solid var(--brand-soft-border)',
            }}
          />
        )}

        <div style={{ minWidth: 0, flex: 1 }}>
          {linhas.map(l => (
            <div key={l.rotulo} style={{ display: 'flex', gap: 5, minWidth: 0 }}>
              <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{l.rotulo}:</span>
              <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {l.valor}
              </span>
            </div>
          ))}
          {rodape && (
            <div style={{
              color: 'var(--text-muted)', fontSize: 'var(--text-overline)', marginTop: 1,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {rodape}
            </div>
          )}
          {/* Sem campanha nem texto não sobra nome nenhum: o id é o único fio
              que resta para achar o anúncio no gerenciador. */}
          {linhas.length === 0 && anuncio.adId && (
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-overline)' }}>id {anuncio.adId}</div>
          )}
        </div>
      </div>

      {legenda && <LegendaDoCriativo texto={legenda} />}
    </div>
  )
}

/**
 * A legenda do criativo, dobrada.
 *
 * É o texto que promete o desconto, a data, a condição — e é sobre isso que o
 * cliente vai falar na primeira frase. Mas são parágrafos: aberta por padrão,
 * ela empurraria a conversa inteira para baixo e o selo passaria a atrapalhar
 * justamente quem quer ler as mensagens.
 *
 * Fica fora da coluna da imagem, e não ao lado dela: um parágrafo espremido em
 * 44px a menos de largura ganha uma quebra por linha.
 */
function LegendaDoCriativo({ texto }: { texto: string }) {
  const [aberta, setAberta] = useState(false)

  // Três linhas já mostram a promessa principal; o resto costuma ser lista de
  // itens e link.
  const curta = texto.length <= 150 && !texto.includes('\n')

  return (
    <div style={{ marginTop: 5, paddingTop: 5, borderTop: '1px solid var(--brand-soft-border)' }}>
      <div style={{
        color: 'var(--text-soft)', fontSize: 'var(--text-2xs)', lineHeight: 1.45,
        whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        ...(aberta ? {
          // Teto com rolagem: alguns criativos passam de mil caracteres, e a
          // bolha não pode virar uma página.
          maxHeight: 190, overflowY: 'auto',
        } : {
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }),
      }}>
        {texto}
      </div>

      {!curta && (
        <button
          type="button"
          onClick={() => setAberta(v => !v)}
          style={{
            background: 'none', border: 'none', padding: '2px 0 0', cursor: 'pointer',
            color: 'var(--brand)', fontSize: 'var(--text-overline)', fontWeight: 700,
          }}
        >
          {aberta ? 'ver menos' : 'ver o anúncio todo'}
        </button>
      )}
    </div>
  )
}

/** A edição só vale nos primeiros 15 minutos — o WhatsApp recusa depois disso. */
const JANELA_DE_EDICAO_MS = 15 * 60 * 1000

function Bubble({
  msg, nomeDoContato, onResponder, onEditar, onTentarDeNovo, podeAgir, canalEdita, agora,
}: {
  msg: Message
  nomeDoContato: string
  onResponder: (m: Message) => void
  onEditar:    (m: Message) => void
  /** R11 (o Heitor, 26/11): reenvia a MESMA mensagem que não saiu. */
  onTentarDeNovo: (m: Message) => void
  podeAgir:    boolean
  /** O canal aceita editar? Só o WhatsApp não oficial aceita. */
  canalEdita:  boolean
  /** Null antes de montar: relógio no servidor difere do cliente e hidrata errado. */
  agora:       number | null
}) {
  const fuso   = useFuso()
  const out    = msg.direction === 'outbound'
  // Mensagem que o provedor recusou. Sem marcar, ela fica idêntica a uma
  // entregue e a pessoa segue a conversa achando que o cliente recebeu.
  const falhou = msg.status === 'failed'
  // Anexo sem legenda chega com o conteúdo '[image]' — só um rótulo do parser.
  // Com o arquivo na tela, repetir isso embaixo dele é ruído.
  const soRotulo = !!msg.media_url
    && (msg.content === `[${msg.media_type}]` || msg.content === '[sticker]')

  // Figurinha não é foto. No tamanho de foto ela domina a conversa, e o
  // WhatsApp a exibe pequena justamente por isso. A origem diz qual é
  // (`[sticker]`); o `.webp` cobre o que foi recebido antes de o rótulo existir,
  // e é seguro porque o WhatsApp entrega foto em jpeg.
  const arquivo = msg.media_path ?? ''
  const ehFigurinha = msg.media_type === 'image'
    && (msg.content === '[sticker]' || arquivo.toLowerCase().endsWith('.webp'))

  // Editar só faz sentido no que saiu daqui, é texto, chegou ao provedor e
  // ainda está dentro dos 15 minutos. `agora` é null até montar no cliente.
  const idade = agora === null ? Infinity : agora - new Date(msg.created_at).getTime()
  const podeEditar = podeAgir && canalEdita && out && !falhou
    && msg.status !== 'sending' && !msg.media_type && idade <= JANELA_DE_EDICAO_MS
  // R11 (o Heitor, 26/11, na página de perguntas): a bolha que não saiu se
  // tenta de novo — só para quem pode mandar nesta conversa (`podeAgir`), e não
  // na otimista, que ainda não tem linha no banco.
  const podeTentarDeNovo = podeAgir && out && falhou && !msg.id.startsWith(PREFIXO_OTIMISTA)
  return (
    <div
      className="bolha-linha"
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        justifyContent: out ? 'flex-end' : 'flex-start', padding: '2px 18px',
      }}
    >
      {/* Ações à esquerda quando a bolha é nossa, à direita quando é do
          contato: sempre do lado de fora, para não cobrir o texto. */}
      {podeAgir && out && (
        <AcoesDaBolha msg={msg} podeEditar={podeEditar} onResponder={onResponder} onEditar={onEditar} />
      )}

      <div style={{
        maxWidth: '70%',
        background: falhou ? 'var(--danger-soft)' : out ? 'var(--brand)' : 'var(--surface)',
        color:      falhou ? 'var(--danger)' : out ? 'var(--on-brand)' : 'var(--text)',
        border:     falhou ? '1px solid color-mix(in srgb, var(--danger) 20%, transparent)' : out ? 'none' : '1px solid var(--border)',
        borderRadius: out ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
        padding:   '8px 12px',
        fontSize: 'var(--text-base-sz)', lineHeight: 1.45,
        boxShadow:  out && !falhou ? '0 2px 8px -3px rgba(195,77,107,.3)' : 'none',
        opacity: msg.status === 'sending' ? 0.6 : 1,
        transition: 'opacity 0.2s',
      }}>
        {/* Mensagem citada. Sem ela a resposta perde o sentido, que é
            justamente o de apontar para uma mensagem específica. */}
        {msg.reply_to_external_id && (
          <div style={{
            borderLeft: `3px solid ${out ? 'rgba(255,255,255,0.65)' : 'var(--brand)'}`,
            background: out ? 'rgba(255,255,255,0.14)' : 'var(--bg)',
            borderRadius: 6, padding: '5px 8px', marginBottom: 6,
            fontSize: 'var(--text-sm-sz)', lineHeight: 1.35,
          }}>
            <div style={{
              fontWeight: 700, fontSize: 'var(--text-overline)', marginBottom: 1,
              color: out ? 'rgba(255,255,255,0.85)' : 'var(--brand)',
            }}>
              {msg.reply_preview
                ? (msg.reply_preview.direction === 'outbound' ? 'Você' : nomeDoContato)
                : 'Mensagem'}
            </div>
            <div style={{
              opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis',
              display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
            }}>
              {msg.reply_preview
                ? resumoDaCitada(msg.reply_preview)
                : 'Mensagem não disponível'}
            </div>
          </div>
        )}

        {/* Veio de anúncio. Fica DENTRO da bolha, colado na mensagem que
            trouxe: é a primeira frase do cliente que vem da campanha, e é ela
            que a recepção precisa reconhecer para responder de acordo. */}
        {msg.anuncio && <SeloDeAnuncio anuncio={msg.anuncio} />}

        {/* Mídia recebida. O arquivo vive no bucket privado e chega aqui como
            link assinado — a URL do provedor expiraria em horas. */}
        {msg.media_url && msg.media_type === 'image' && (
          <a href={msg.media_url} target="_blank" rel="noreferrer">
            <Image
              unoptimized
              src={msg.media_url}
              alt={msg.content}
              // Tamanho real desconhecido: 0×0 e o CSS decide, como no <img>.
              width={0} height={0}
              style={ehFigurinha
                ? { width: 128, height: 'auto', maxWidth: '100%', marginBottom: 6, display: 'block' }
                : { width: 'auto', height: 'auto', maxWidth: '100%', minWidth: 120, borderRadius: 10, marginBottom: 6, display: 'block' }}
            />
          </a>
        )}
        {msg.media_url && msg.media_type === 'audio' && (
          <audio controls src={msg.media_url} style={{ width: 220, marginBottom: 6 }} />
        )}
        {msg.media_url && msg.media_type === 'video' && (
          <video controls src={msg.media_url} style={{ maxWidth: '100%', borderRadius: 10, marginBottom: 6 }} />
        )}
        {msg.media_url && msg.media_type === 'document' && (
          <a
            href={msg.media_url} target="_blank" rel="noreferrer"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 6,
              fontSize: 'var(--text-sm-sz)', fontWeight: 700,
              color: out ? 'var(--on-brand)' : 'var(--brand)', textDecoration: 'underline',
            }}
          >
            <Paperclip size={13} /> Abrir arquivo
          </a>
        )}
        {/* Mídia que não desceu: o texto vira "[imagem]" e o link não existe. */}
        {msg.media_type && !msg.media_url && (
          <p style={{
            margin: '0 0 4px', fontSize: 'var(--text-xs-sz)',
            color: out ? 'rgba(255,255,255,0.7)' : 'var(--text-faint)',
          }}>
            Anexo indisponível
          </p>
        )}

        {!soRotulo && (
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.content}</p>
        )}
        {/* O porquê, quando o provedor disse: "sem forma de pagamento na Meta"
            pede um cartão, não um reenvio (2026-10-15). */}
        {falhou && msg.erro_texto && (
          <p data-motivo-da-falha style={{
            margin: '6px 0 0', fontSize: 'var(--text-xs-sz)', fontWeight: 600, lineHeight: 1.4,
            color: 'var(--danger)',
          }}>
            {msg.erro_texto}
          </p>
        )}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end', marginTop: 4,
        }}>
          {out && msg.sent_by_name && (
            <span style={{ fontSize: 'var(--text-overline)', color: falhou ? 'color-mix(in srgb, var(--danger) 60%, transparent)' : out ? 'rgba(255,255,255,0.55)' : 'var(--text-faint)' }}>
              {msg.sent_by_name}
            </span>
          )}
          {/* A2 da 32ª (WL-06): por qual número saiu (ou tentou sair), quando a rede tem mais de um. */}
          {out && msg.saiu_por && (
            <span data-numero-de-saida style={{ fontSize: 'var(--text-overline)', color: falhou ? 'color-mix(in srgb, var(--danger) 60%, transparent)' : 'rgba(255,255,255,0.55)' }}>
              {textoDoNumeroDeSaida(msg.saiu_por)}
            </span>
          )}
          {falhou && (
            <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--danger)' }}>
              Não enviada
            </span>
          )}
          {podeTentarDeNovo && (
            <button
              type="button" data-tentar-de-novo
              onClick={() => onTentarDeNovo(msg)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 3, padding: 0,
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--danger)',
                textDecoration: 'underline', textUnderlineOffset: 2,
              }}
            >
              <RotateCw size={10} /> Tentar de novo
            </button>
          )}
          {msg.edited_at && (
            <span style={{
              fontSize: 'var(--text-overline)', fontStyle: 'italic',
              color: out ? 'rgba(255,255,255,0.55)' : 'var(--text-faint)',
            }}>
              editada
            </span>
          )}
          <span style={{ fontSize: 'var(--text-overline)', color: falhou ? 'color-mix(in srgb, var(--danger) 60%, transparent)' : out ? 'rgba(255,255,255,0.55)' : 'var(--text-faint)' }}>
            {msg.status === 'sending' ? '…' : formatarNoFuso(msg.created_at, 'HH:mm', fuso)}
          </span>
          {out && !falhou && msg.status !== 'sending' && (
            <CheckCheck size={11} color={msg.status === 'read' ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.5)'} />
          )}
        </div>
      </div>

      {podeAgir && !out && (
        <AcoesDaBolha msg={msg} podeEditar={false} onResponder={onResponder} onEditar={onEditar} />
      )}
    </div>
  )
}

/**
 * Responder e editar, escondidos até o mouse passar pela linha.
 *
 * Sempre presentes no DOM (só invisíveis) porque aparecer no hover mudando o
 * layout faria as mensagens pularem sob o cursor.
 */
function AcoesDaBolha({
  msg, podeEditar, onResponder, onEditar,
}: {
  msg: Message
  podeEditar: boolean
  onResponder: (m: Message) => void
  onEditar:    (m: Message) => void
}) {
  const estilo: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    width: 26, height: 26, borderRadius: 999,
    border: '1px solid var(--border)', background: 'var(--surface)',
    color: 'var(--text-muted)', cursor: 'pointer', padding: 0,
  }
  return (
    <div className="bolha-acoes" style={{ display: 'flex', gap: 4 }}>
      <button type="button" style={estilo} title="Responder"
        onClick={() => onResponder(msg)}>
        <Reply size={13} />
      </button>
      {podeEditar && (
        <button type="button" style={estilo} title="Editar"
          onClick={() => onEditar(msg)}>
          <Pencil size={13} />
        </button>
      )}
    </div>
  )
}

// --- New conversation modal --------------------------------------------------

interface Lead { id: string; name: string; phone?: string | null; branch_name?: string | null }

function NewConvModal({
  leads,
  onCreated,
  onClose,
}: {
  leads: Lead[]
  onCreated: (convId: string) => void
  onClose: () => void
}) {
  const [leadId,  setLeadId]  = useState(leads[0]?.id ?? '')
  const [channel, setChannel] = useState<InboxChannel>('manual')
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!leadId) return
    setLoading(true)
    setError(null)
    const res = await createConversationForLead(leadId, channel)
    setLoading(false)
    if (res.error) { setError(res.error); return }
    onCreated(res.conversationId!)
  }

  return (
    <JanelaModal onFechar={onClose} rotulo="Nova conversa" largura={380}>
      <div>
        <div style={{
          padding: '18px 22px', borderBottom: '1px solid var(--hairline)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <h3 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Nova conversa</h3>
          <button type="button" onClick={onClose} style={{
            width: 28, height: 28, borderRadius: 8, border: '1px solid var(--border)',
            background: 'var(--bg-app)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)',
          }}>
            <X size={14} />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>OPORTUNIDADE</label>
            <select className="field" value={leadId} onChange={e => setLeadId(e.target.value)} required>
              {leads.length === 0 && <option value="">Nenhuma oportunidade disponível</option>}
              {leads.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name}{l.branch_name ? ` · ${l.branch_name}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>CANAL</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(Object.keys(CH) as InboxChannel[]).map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setChannel(c)}
                  style={{
                    fontSize: 'var(--text-sm-sz)', fontWeight: 700, padding: '5px 12px', borderRadius: 99, cursor: 'pointer',
                    border: channel === c ? `1.5px solid ${CH[c].color}` : '1.5px solid var(--border)',
                    background: channel === c ? CH[c].bg : 'var(--bg-app)',
                    color: channel === c ? CH[c].color : 'var(--text-muted)',
                    transition: 'all 100ms',
                  }}
                >
                  {CH[c].label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', background: 'var(--warning-soft)', borderRadius: 8, padding: '8px 12px', fontWeight: 700 }}>
              {error}
            </p>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" onClick={onClose} className="btn-secondary" disabled={loading}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={loading || !leadId}>
              <MessageSquare size={14} />
              {loading ? 'Criando…' : 'Iniciar conversa'}
            </button>
          </div>
        </form>
      </div>
    </JanelaModal>
  )
}

/**
 * As ações do compositor num botão só — para o celular.
 *
 * Quatro ícones de 36px consomem metade da largura de um telefone, e o que
 * sobra é o campo de escrever, que é o motivo de a tela existir. No desktop a
 * barra continua com tudo à mostra (`hide-mobile` nos botões originais): lá o
 * espaço existe, e um clique vale mais que dois.
 *
 * Gravar áudio fica FORA do menu enquanto grava: parar é urgente, e urgência
 * não pode estar a dois toques de distância.
 */
function MenuDeAcoes({
  podeTemplate, podeAtalhos, bloqueado, anexos, onTemplate, onAtalhos,
}: {
  podeTemplate: boolean
  podeAtalhos:  boolean
  bloqueado:    boolean
  anexos:       ReturnType<typeof useAnexos>
  onTemplate:   () => void
  onAtalhos:    () => void
}) {
  const [aberto, setAberto] = useState(false)

  const botao: React.CSSProperties = {
    flexShrink: 0, alignSelf: 'flex-end',
    height: 36, width: 36, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
    border: '1.5px solid var(--border)', background: 'var(--bg-app)',
    color: 'var(--text-muted)', cursor: 'pointer',
  }

  if (anexos.gravando) {
    return (
      <button
        type="button"
        className="show-mobile"
        onClick={anexos.alternarGravacao}
        title="Parar gravação"
        style={{ ...botao, borderColor: 'var(--danger)', background: 'var(--danger-soft)', color: 'var(--danger)' }}
      >
        <Square size={14} />
      </button>
    )
  }

  const itens: { rotulo: string; icone: React.ReactNode; acao: () => void }[] = [
    { rotulo: 'Anexar arquivo', icone: <Paperclip size={14} />, acao: anexos.abrirSeletor },
    { rotulo: 'Gravar áudio',   icone: <Mic size={14} />,       acao: anexos.alternarGravacao },
  ]
  if (podeAtalhos)  itens.push({ rotulo: 'Resposta rápida', icone: <Zap size={14} />,      acao: onAtalhos })
  if (podeTemplate) itens.push({ rotulo: 'Template',        icone: <FileText size={14} />, acao: onTemplate })

  return (
    <div className="show-mobile" style={{ position: 'relative', alignSelf: 'flex-end' }}>
      <button
        type="button"
        onClick={() => setAberto(a => !a)}
        disabled={bloqueado}
        title="Mais ações"
        style={{ ...botao, display: 'flex', opacity: bloqueado ? 0.5 : 1 }}
      >
        <Plus size={17} />
      </button>

      {aberto && !bloqueado && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setAberto(false)} />
          <div style={{
            position: 'absolute', bottom: 44, left: 0, zIndex: 41, width: 186,
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 'var(--radius-field-token)', padding: 6,
            boxShadow: 'var(--shadow-popover)',
          }}>
            {itens.map(i => (
              <button
                key={i.rotulo}
                type="button"
                onClick={() => { setAberto(false); i.acao() }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                  padding: '9px 8px', borderRadius: 8, border: 'none',
                  background: 'transparent', cursor: 'pointer',
                  fontSize: 'var(--text-base-sz)', color: 'var(--text)', textAlign: 'left',
                }}
              >
                <span style={{ color: 'var(--text-muted)', display: 'flex' }}>{i.icone}</span>
                {i.rotulo}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// --- Main export -------------------------------------------------------------

interface CRMInboxProps {
  /** A primeira página (30), já no alcance de quem abre — ver `getConversations`. */
  initialConversations: Conversation[]
  /** Há mais conversas além desta página: a lista busca ao chegar no fim. */
  initialTemMais?:      boolean
  initialCursor?:       CursorDoInbox
  /** A faixa "N aguardando resposta", contada no banco (D6 da 38ª; IN-10). */
  initialAguardando?:   AguardandoDoInbox | null
  /** Donos, funis, etapas, tags e unidades em uso na rede, para os filtros. */
  opcoesDosFiltros?:    OpcoesDoInbox | null
  leads:                { id: string; name: string; phone?: string | null; branch_name?: string | null }[]
  canEdit:              boolean
  branches:             PanelBranch[]
  /** As unidades em que a pessoa agenda pelo painel (as dela — OP-35; D2 da 41ª). Sem a lista, `branches`. */
  unidadesDeAgendar?:   PanelBranch[]
  /** Unidade em que a caixa está aberta — vazio no portal da rede. */
  slug?:                string
  /** Canais que a rede realmente conectou — decide o aviso de integração. */
  canaisConectados?:    InboxChannel[]
  /** Quem pode abrir Configurações → Integrações vê o atalho; os outros, a quem pedir (A16). */
  podeConfigurarIntegracoes?: boolean
  /**
   * As caixas de WhatsApp ATIVAS da rede.
   *
   * Serve para saber se a rede tem mais de uma — e então mostrar de qual delas
   * é cada conversa. **Não** serve para decidir a janela de 24h nem o botão de
   * editar: isso é por CONVERSA, e vem de `numero_provider`. Enquanto isto era
   * o escalar `provedorWhatsApp`, uma conversa da uazapi e uma da API oficial
   * recebiam a mesma resposta — e uma das duas estava errada.
   */
  numerosDaRede?:       { id: string; label: string; provider: string; isDefault: boolean }[]
  /**
   * A caixa DESTE usuário, quando ele tem uma.
   *
   * Decisão do Heitor (2026-09-25): quem tem número próprio responde por ele,
   * inclusive numa conversa que chegou por outro. Isto está aqui para o AVISO —
   * quem atende precisa saber, antes de digitar, que o cliente vai receber de
   * um número que não conhece, numa conversa nova do lado dele.
   */
  numeroDoUsuario?:     { id: string; label: string; provider: string } | null
  /** A1 da 32ª (IN-15): o cargo vê só os números ligados à pessoa, e ela não tem nenhum. */
  semNumeroLigado?:     boolean
  /** conversa pré-selecionada (deep-link ?c= vindo do card do funil) */
  initialSelectedId?:   string | null
  /**
   * Ocupa toda a área útil, sem cartão.
   *
   * A caixa de entrada não é um bloco de uma página: é a tela inteira, como
   * qualquer cliente de mensagem. Fora do inbox (se um dia for embutida em
   * outro lugar) o formato de cartão continua valendo.
   */
  telaCheia?:           boolean
}

/** Id da bolha que existe só na tela, enquanto o envio não voltou do servidor. */
const PREFIXO_OTIMISTA = 'opt-'

/** Id da bolha otimista. Fora do componente: é chamado no envio, não no render. */
function idOtimista(): string {
  return `${PREFIXO_OTIMISTA}${Date.now()}`
}

/** Acha a citada entre as mensagens já carregadas. Null = não está aqui. */
function previaDaCitada(lista: Message[], externalId: string): ReplyPreview | null {
  const citada = lista.find(m => m.external_id === externalId)
  if (!citada) return null
  return {
    id:         citada.id,
    content:    citada.content,
    direction:  citada.direction,
    media_type: citada.media_type,
  }
}

/**
 * Põe uma mensagem na lista sem duplicar.
 *
 * Três caminhos entregam mensagem à tela — a bolha otimista, o retorno da action
 * e o INSERT do realtime — e os três podem carregar a MESMA mensagem. Enquanto o
 * realtime não funcionava dava para somar sem pensar; assim que ele passou a
 * funcionar, toda mensagem enviada aparecia duas vezes: o evento chega antes da
 * resposta da action, e o id otimista (`opt-…`) não casa com o id real, então o
 * guarda por id não reconhecia nada.
 *
 * A ordem das checagens é a regra. O id real vem primeiro; a otimista só é
 * consumida se ainda estiver pendente, senão mandar "oi" duas vezes seguidas —
 * coisa comum no atendimento — faria a segunda engolir a primeira.
 */
function mesclarMensagem(lista: Message[], entrada: Message): Message[] {
  // A linha do realtime traz o id da citada, nunca a prévia dela — ela é
  // montada na leitura, no servidor. Aqui a citada quase sempre já está na
  // conversa aberta, então a citação se resolve sem mais uma ida ao servidor.
  const nova = entrada.reply_to_external_id && !entrada.reply_preview
    ? { ...entrada, reply_preview: previaDaCitada(lista, entrada.reply_to_external_id) }
    : entrada

  if (lista.some(m => m.id === nova.id)) {
    // O retorno das actions não traz o número de saída (A2 da 32ª): fica o que a releitura trouxe.
    return lista.map(m => (m.id === nova.id
      ? (nova.saiu_por === undefined ? { ...nova, saiu_por: m.saiu_por } : nova)
      : m))
  }

  if (nova.direction === 'outbound') {
    const i = lista.findIndex(m =>
      m.id.startsWith(PREFIXO_OTIMISTA)
      && m.status === 'sending'
      && m.content === nova.content
      && m.media_type === nova.media_type,
    )
    if (i >= 0) {
      const copia = [...lista]
      copia[i] = nova
      return copia
    }
  }

  return [...lista, nova]
}

export function CRMInbox({
  initialConversations, initialTemMais = false, initialCursor = null, initialAguardando = null, opcoesDosFiltros = null,
  leads, canEdit, branches, unidadesDeAgendar,
  slug = '', initialSelectedId = null, canaisConectados = [], podeConfigurarIntegracoes = false,
  numeroDoUsuario = null, telaCheia = false, semNumeroLigado = false, numerosDaRede,
}: CRMInboxProps) {
  // O dia das mensagens no relógio da unidade (F62b).
  const fuso = useFuso()
  const [conversations, setConversations] = useState(initialConversations)
  // A assinatura do Realtime é montada uma vez só (deps `[]`), então os
  // handlers não enxergam o estado por closure — enxergam por aqui.
  const conversasRef = useRef(conversations)
  const [selectedId,    setSelectedId]    = useState<string | null>(initialSelectedId)
  const [messages,      setMessages]      = useState<Message[]>([])
  // Já nasce carregando quando a página abre numa conversa (`?c=`).
  const [loadingMsgs,   setLoadingMsgs]   = useState(!!initialSelectedId)
  const [search,        setSearch]        = useState('')
  const [filtros,       setFiltros]       = useState<FiltrosInbox>(FILTROS_VAZIOS)
  /**
   * A lista vem de 30 em 30, já filtrada no banco (`inbox_pagina`). Era as 200
   * mais recentes filtradas aqui — a 201ª nunca aparecia, nem para o filtro.
   */
  const [temMais,       setTemMais]       = useState(initialTemMais)
  /** A faixa "aguardando": da rede inteira ao alcance, não das carregadas (D6 da 38ª). */
  const [aguardando,    setAguardando]    = useState<AguardandoDoInbox | null>(initialAguardando)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const cursorRef   = useRef<CursorDoInbox>(initialCursor)
  /** O que está pedido agora — o realtime recarrega com isto, e não do zero. */
  const consultaRef = useRef<{ filtros: FiltrosInbox; busca: string }>({ filtros: FILTROS_VAZIOS, busca: '' })
  /** Cada troca de filtro ou busca invalida a resposta que ainda estava a caminho. */
  const geracaoRef  = useRef(0)
  const fimDaListaRef = useRef<HTMLDivElement>(null)
  // Preenchidas por efeito, mais abaixo — ver lá.
  const selecionadaRef     = useRef<string | null>(initialSelectedId)
  const recarregarListaRef = useRef<() => Promise<Conversation[] | null>>(async () => null)
  const carregarMaisRef    = useRef<() => Promise<void>>(async () => {})
  const [draft,         setDraft]         = useState('')
  const [isPending,     startTransition]  = useTransition()
  const [showNewConv,   setShowNewConv]   = useState(false)
  // Nulo no servidor de propósito — ver ConvItem.
  const [nowMs,         setNowMs]         = useState<number | null>(null)
  const [sendError,     setSendError]     = useState<string | null>(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showAtalhos,   setShowAtalhos]   = useState(false)
  const [showMinhasRespostas, setShowMinhasRespostas] = useState(false)
  const [buscaAtalho,   setBuscaAtalho]   = useState('')
  const [enviandoAnexo, setEnviandoAnexo] = useState(false)
  /** Mensagem sendo respondida (citação presa ao compositor). */
  const [respondendoA, setRespondendoA] = useState<Message | null>(null)
  /** Mensagem sendo editada. Enquanto existe, o compositor troca de função. */
  const [editando,     setEditando]     = useState<Message | null>(null)
  /** Só no celular: o card do contato vira folha sobre a conversa. */
  const [painelAberto, setPainelAberto] = useState(false)
  /** Puxar o cabeçalho da conversa para baixo abre a folha; puxar a barra
   *  dela para cima fecha (pedido do Heitor, 2026-09-27). */
  const puxaoAbre  = usePuxao('baixo', !painelAberto, () => setPainelAberto(true))
  const puxaoFecha = usePuxao('cima',  painelAberto,  () => setPainelAberto(false))
  const bottomRef  = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  /** Mídias já pedidas ao servidor, para não assinar a mesma duas vezes. */
  const midiaPedida = useRef<Set<string>>(new Set())

  /**
   * Busca o link assinado de uma mensagem que voltou sem ele na releitura do
   * sinal (a assinatura em `getMessages` falhou, ou a mídia chegou depois).
   */
  // O retry chama `tentar` de novo, não o próprio callback: referenciar a
  // constante dentro do seu inicializador é o que o React Compiler recusa.
  const assinarMidiaSeFaltar = useCallback((linha: Message) => {
    const tentar = (tentativa: number) => {
    const path = linha.media_path
    if (!path || linha.media_url) return
    if (tentativa === 0 && midiaPedida.current.has(linha.id)) return

    midiaPedida.current.add(linha.id)
    getMessageMediaUrl(linha.id)
      .then(url => {
        if (!url) { midiaPedida.current.delete(linha.id); return }
        setMessages(prev => prev.map(m =>
          m.id === linha.id ? { ...m, media_url: url } : m,
        ))
      })
      .catch(err => {
        // Engolir esta falha em silêncio custou caro: a bolha ficava em "Anexo
        // indisponível" para sempre, idêntica a um download que nunca aconteceu,
        // e não havia como saber que bastava recarregar. Acontece de verdade
        // quando a aba atravessa um deploy — o id da Server Action muda a cada
        // build, e o servidor novo responde 404 para o bundle antigo.
        console.error('[inbox] falha ao assinar a mídia', linha.id, err)
        midiaPedida.current.delete(linha.id)
        if (tentativa === 0) setTimeout(() => tentar(1), 2_000)
      })
    }
    tentar(0)
  }, [])

  const selectedConv = conversations.find(c => c.id === selectedId) ?? null
  // O status que não gravou (conversa fora do alcance): volta e diz por quê.
  const [erroDoStatus, setErroDoStatus] = useState<string | null>(null)

  // Editar mensagem enviada existe no WhatsApp, mas não na API oficial: lá a
  // mensagem é imutável depois de entregue. Nota interna nunca saiu daqui, então
  // sempre pode ser corrigida. Sem este corte o botão apareceria em todo canal e
  // só daria erro ao salvar.
  //
  // O provedor vem da CAIXA desta conversa, não da rede: com uazapi e oficial
  // convivendo, o escalar de rede fazia o botão aparecer em conversa oficial
  // (onde editar dá erro) e sumir em conversa da uazapi.
  const provedorDaConversa = selectedConv?.numero_provider ?? selectedConv?.provider ?? null

  // ── Por qual caixa ESTA resposta vai sair ──────────────────────────────────
  //
  // O usuário com número próprio fala por ele, mesmo respondendo uma conversa
  // que chegou por outro. Quando as duas divergem, três coisas acontecem do
  // lado do cliente: ele recebe de um número que não conhece, abre-se uma
  // thread nova no celular dele, e a resposta dele volta como conversa nova
  // aqui. Nada disso pode ser descoberto depois de mandar.
  //
  // `respondendoPelaOutra` é `null` quando não há o que avisar, que é o caso
  // comum — rede com um número só nunca vê este aviso.
  const [ignorarCaixaPropria, setIgnorarCaixaPropria] = useState(false)

  const caixaDaConversa = selectedConv?.whatsapp_number_id ?? null
  const caixaQueVaiSair = !ignorarCaixaPropria && numeroDoUsuario
    ? numeroDoUsuario
    : null

  const respondendoPelaOutra =
    selectedConv?.channel === 'whatsapp'
    && caixaQueVaiSair
    && caixaDaConversa
    && caixaQueVaiSair.id !== caixaDaConversa
      ? caixaQueVaiSair
      : null

  // A janela de 24h é da caixa que VAI ENVIAR. Como o cliente nunca falou com
  // o número do usuário nesta conversa, ela está fechada por construção — SE
  // esse número tiver janela: só a API oficial tem (WT-12; D5 da 38ª: o
  // WhatsApp Web bloqueava sem motivo). O servidor recusa pelo mesmo motivo
  // (`ultimoInboundNaCaixa`); dizer aqui poupa a viagem e o erro genérico.
  const janelaFechadaNaCaixaPropria = janelaFechadaNaCaixaDeSaida('whatsapp', respondendoPelaOutra)

  const canalEdita = selectedConv?.channel === 'manual'
    || (selectedConv?.channel === 'whatsapp' && provedorDaConversa === 'uazapi')

  // Regra da Meta: só dá para responder livremente até 24h da última mensagem
  // do contato. Vale para Instagram, Messenger e WhatsApp pela API oficial —
  // não para a uazapi, que não passa pela API oficial.
  const janela = selectedConv
    ? estadoDaJanela(
        selectedConv.channel,
        selectedConv.last_inbound_at,
        // O provedor DESTA CAIXA manda. Era o provedor ativo da rede, e a
        // justificativa ("se a rede migrou, a janela passa a valer nas conversas
        // antigas") só fazia sentido com um número por rede: agora migrar é ter
        // uma caixa a mais, e a conversa antiga continua na caixa antiga.
        provedorDaConversa,
      )
    : { aberta: true, fechaEm: null, motivo: null }

  // Load messages + subscribe to realtime when conversation changes
  // Trocou de conversa: o que era da anterior sai AQUI, no render, e não num
  // efeito — setState síncrono em efeito renderiza duas vezes à toa.
  const [conversaAnterior, setConversaAnterior] = useState(selectedId)
  if (conversaAnterior !== selectedId) {
    setConversaAnterior(selectedId)
    setSendError(null)   // erro é da conversa anterior
    setPainelAberto(false)   // no celular, o card da conversa anterior sai junto
    // A escapatória "responder pelo número da conversa" vale para UMA conversa.
    // Deixar ligada ao trocar faria a pessoa mandar pela caixa errada sem ter
    // pedido — e sem o aviso, porque ele some quando a escapatória está ativa.
    setIgnorarCaixaPropria(false)
    if (!selectedId) setMessages([])
    else setLoadingMsgs(true)
  }

  useEffect(() => {
    if (!selectedId) return
    getMessages(selectedId).then(msgs => {
      setMessages(msgs)
      setLoadingMsgs(false)
    })
    markConversationRead(selectedId)
  }, [selectedId])

  // Realtime: o sinal DESTA conversa (`c:<id>`, sem conteúdo — o Heitor, 19/11,
  // "vai na 2"): a mensagem nova, o recibo do WhatsApp, a conversa ou a
  // oportunidade dela. O recibo de outra conversa não acorda esta tela. A
  // conversa aberta recarrega pelo servidor (getMessages, que aplica
  // o alcance e assina a mídia) e se MESCLA com a tela: a otimista que ainda
  // está "enviando" casa com a real (mesclarMensagem), e nada some.
  const mensagensRef = useRef(messages)
  useEffect(() => { mensagensRef.current = messages }, [messages])
  const lendoMensagens = useRef<{ em: boolean; de_novo: boolean }>({ em: false, de_novo: false })
  const aoSinalDaConversa = useCallback(() => {
    const id = selecionadaRef.current
    if (!id) return
    if (lendoMensagens.current.em) { lendoMensagens.current.de_novo = true; return }
    lendoMensagens.current = { em: true, de_novo: false }
    getMessages(id)
      .then(lidas => {
        if (selecionadaRef.current !== id) return
        const antes = new Set(mensagensRef.current.map(m => m.id))
        const chegou = lidas.some(m => m.direction === 'inbound' && !antes.has(m.id))
        // A mídia já assinada na tela não se perde se a releitura não a trouxe.
        setMessages(prev => {
          const porId = new Map(prev.map(m => [m.id, m]))
          return lidas.reduce((acc, m) => mesclarMensagem(acc, { ...m, media_url: m.media_url ?? porId.get(m.id)?.media_url ?? null }), prev)
        })
        for (const m of lidas) assinarMidiaSeFaltar(m)
        // Quem está com a conversa ABERTA já leu. Sem isto o trigger incrementa
        // `unread_count` e a conversa fica com badge de não lida na cara de
        // quem acabou de ler a mensagem.
        if (chegou) {
          markConversationRead(id)
          setConversations(prev => prev.map(c => c.id === id ? { ...c, unread_count: 0 } : c))
        }
      })
      .catch(err => console.error('[inbox] recarregar a conversa', err))
      .finally(() => {
        const deNovo = lendoMensagens.current.de_novo
        lendoMensagens.current = { em: false, de_novo: false }
        if (deNovo) aoSinalDaConversa()
      })
  }, [assinarMidiaSeFaltar])
  // 300 ms juntam a mensagem e os recibos que chegam em seguida numa leitura.
  useSinalDaConversa(selectedId, aoSinalDaConversa, 300)

  // Escrever a ref no efeito, e não durante o render, porque render tem de ser
  // puro — é o que o React Compiler cobra.
  useEffect(() => { conversasRef.current = conversations }, [conversations])

  // Realtime da lista: o sinal do inbox da rede (sem conteúdo). A lista
  // recarrega pelo servidor — com os filtros, a busca e o tanto que já está na
  // tela —, que monta o card inteiro (tags, dono, etapa) e aplica o alcance.
  // A lista só se move quando muda uma conversa ou uma oportunidade da rede
  // (o recibo do WhatsApp não). A rajada (uma campanha, várias conversas ao
  // mesmo tempo) vira no máximo uma recarga por segundo; e uma consulta de
  // cada vez — o que chega no meio pede mais uma volta no fim.
  const lendoLista = useRef<{ em: boolean; de_novo: boolean }>({ em: false, de_novo: false })
  const aoSinalDaLista = useCallback(() => {
    if (lendoLista.current.em) { lendoLista.current.de_novo = true; return }
    lendoLista.current = { em: true, de_novo: false }
    recarregarListaRef.current()
      .catch(err => console.error('[inbox] recarregar conversas', err))
      .finally(() => {
        const deNovo = lendoLista.current.de_novo
        lendoLista.current = { em: false, de_novo: false }
        if (deNovo) aoSinalDaLista()
      })
  }, [])
  useSinais(['inbox'], aoSinalDaLista, true, 1000)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  // Reactive "now" for aging metrics — refresh every minute
  useEffect(() => {
    // O primeiro valor também vem por callback (e não direto no efeito): nulo
    // no servidor, preenchido logo depois de montar.
    const primeiro = setTimeout(() => setNowMs(Date.now()), 0)
    const id = setInterval(() => setNowMs(Date.now()), 60000)
    return () => { clearTimeout(primeiro); clearInterval(id) }
  }, [])

  const handleSelect = useCallback((conv: Conversation) => {
    setSelectedId(conv.id)
    if (conv.unread_count > 0) {
      setConversations(prev => prev.map(c => c.id === conv.id ? { ...c, unread_count: 0 } : c))
    }
  }, [setSelectedId, setConversations])

  function iniciarResposta(m: Message) {
    setEditando(null)
    setRespondendoA(m)
    textareaRef.current?.focus()
  }

  function iniciarEdicao(m: Message) {
    setRespondendoA(null)
    setEditando(m)
    setDraft(m.content)
    textareaRef.current?.focus()
  }

  function cancelarEdicao() {
    setEditando(null)
    setDraft('')
  }

  function salvarEdicao() {
    const texto = draft.trim()
    const alvo  = editando
    if (!alvo || !texto) return
    if (texto === alvo.content) { cancelarEdicao(); return }

    setSendError(null)
    startTransition(async () => {
      const res = await editMessage(alvo.id, texto)
      if (!res.ok || !res.message) {
        setSendError(res.error ?? 'Não foi possível editar a mensagem.')
        return
      }
      setMessages(prev => mesclarMensagem(prev, res.message!))
      cancelarEdicao()
    })
  }

  function handleSend() {
    if (editando) { salvarEdicao(); return }

    const text = draft.trim()
    if (!text || !selectedId || !selectedConv) return

    // Só dá para citar no provedor o que tem id lá. Mensagem que falhou ou
    // ainda está saindo não tem — aí a resposta vai como mensagem comum.
    const citada = respondendoA?.external_id ? respondendoA : null

    const optimistic: Message = {
      id:              idOtimista(),
      conversation_id: selectedId,
      direction:       'outbound',
      content:         text,
      channel:         selectedConv.channel,
      status:          'sending',
      sent_by_name:    null,
      is_read:         true,
      created_at:      new Date().toISOString(),
      // Envio pela tela é só texto; anexo ainda não sai daqui.
      media_type:      null,
      media_url:       null,
      reply_to_external_id: citada?.external_id ?? null,
      // A prévia vai montada: a bolha já mostra a citação antes de o servidor
      // responder, como o resto do envio otimista.
      reply_preview: citada
        ? {
            id:         citada.id,
            content:    citada.content,
            direction:  citada.direction,
            media_type: citada.media_type,
          }
        : null,
    }
    setMessages(prev => [...prev, optimistic])
    setDraft('')
    setRespondendoA(null)
    // A prévia da lista e a "Última interação" esperam a mensagem SAIR (A6/A7
    // da 38ª; IN-18): a que não sai não é resposta.

    setSendError(null)
    startTransition(async () => {
      const res = await sendMessage(selectedId, text, citada?.external_id ?? null, ignorarCaixaPropria)
      if (res.ok && res.message) {
        // Mesclar, não substituir por id: o realtime pode ter chegado primeiro e
        // já consumido a bolha otimista.
        setMessages(prev => mesclarMensagem(prev, res.message!))
        setConversations(prev => prev.map(c => comPreviaDaMensagem(c, res.message!)))
        return
      }
      // Sem isto a bolha ficava eternamente em 'sending' e parecia enviada —
      // o mesmo engano que a rodada veio corrigir, só que na tela.
      setSendError(res.error ?? 'Falha ao enviar a mensagem.')
      // A3 da 32ª: com a mensagem gravada ("Não enviada", com o motivo), ela toma o lugar da
      // otimista — marcar só a otimista deixava as duas na tela depois da releitura do sinal.
      if (res.message) {
        setMessages(prev => trocarOtimista(prev, optimistic.id, res.message!))
        return
      }
      setMessages(prev => prev.map(m =>
        m.id === optimistic.id ? { ...m, status: 'failed' } : m,
      ))
    })
  }

  // R11 (o Heitor, 26/11): a MESMA linha volta a "enviando" e depois a
  // enviada (ou "Não enviada" de novo, com o motivo). Ela vai para o fim da
  // conversa: a hora dela passa a ser a do reenvio.
  function tentarDeNovo(alvo: Message) {
    if (alvo.status !== 'failed') return
    setSendError(null)
    setMessages(prev => prev.map(m => (m.id === alvo.id ? { ...m, status: 'sending', erro_texto: null } : m)))
    startTransition(async () => {
      const res = await reenviarMensagem(alvo.id)
      if (res.message) {
        setMessages(prev => mesclarMensagem(prev.filter(m => m.id !== alvo.id), res.message!))
      } else {
        setMessages(prev => prev.map(m => (m.id === alvo.id ? alvo : m)))
      }
      if (!res.ok) setSendError(res.error ?? 'Não foi possível enviar a mensagem.')
    })
  }

  function handleEnviarAnexo(file: File, caption: string) {
    if (!selectedId) return
    setSendError(null)
    setEnviandoAnexo(true)
    startTransition(async () => {
      const form = new FormData()
      form.append('conversationId', selectedId)
      form.append('file', file)
      form.append('caption', caption)

      const res = await sendMediaMessage(form)
      setEnviandoAnexo(false)

      // A mensagem vem tanto no sucesso quanto na falha: o arquivo já está
      // guardado, e escondê-lo da conversa faria a pessoa achar que nem chegou
      // a ser anexado.
      if (res.message) {
        setMessages(prev => mesclarMensagem(prev, res.message!))
        // Só o que saiu vira a prévia (A6/A7 da 38ª).
        setConversations(prev => prev.map(c => comPreviaDaMensagem(c, res.message!)))
      }
      if (!res.ok) setSendError(res.error ?? 'Não foi possível enviar o arquivo.')
    })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
    // Esc sai da edição sem salvar — e sem mandar o texto pela conversa, que é
    // o que aconteceria se a pessoa apagasse o rascunho e desse Enter.
    if (e.key === 'Escape') {
      if (editando)          cancelarEdicao()
      else if (respondendoA) setRespondendoA(null)
    }
  }

  /**
   * Barra no começo do campo abre as respostas rápidas, filtrando pelo que vier
   * depois. É como a recepção espera que funcione, e evita tirar a mão do
   * teclado no meio do atendimento.
   */
  function handleDraftChange(valor: string) {
    setDraft(valor)
    if (valor.startsWith('/')) {
      setBuscaAtalho(valor.slice(1))
      setShowAtalhos(true)
    }
  }

  const anexos = useAnexos(handleEnviarAnexo)

  function handleConvCreated(convId: string) {
    setShowNewConv(false)
    // Refresh conversations list
    void recarregarLista()
    setSelectedId(convId)
  }

  /**
   * Recarrega o que está na tela, com os filtros e a busca de agora, e o mesmo
   * tanto que já foi carregado — um evento do realtime não pode encolher a
   * lista de quem rolou até a página 4. Devolve nulo se a consulta mudou
   * enquanto isso (a resposta velha não sobrescreve a nova).
   */
  /**
   * Troca a lista inteira sem fechar a conversa aberta: ela fica no estado
   * (o painel a lê de lá) e só sai da LISTA, pelo filtro do navegador — como
   * era quando o filtro era só daqui. É também o que segura o deep-link.
   */
  function trocarLista(novas: Conversation[]) {
    setConversations(prev => {
      const aberta = prev.find(c => c.id === selecionadaRef.current)
      return aberta && !novas.some(c => c.id === aberta.id)
        ? ordenarPorUltimaMensagem([...novas, aberta])
        : novas
    })
  }

  async function recarregarLista(): Promise<Conversation[] | null> {
    const geracao = geracaoRef.current
    const { filtros: f, busca } = consultaRef.current
    const pagina = await getConversations_client({
      filtros: f, busca, limite: Math.max(30, conversasRef.current.length),
    })
    if (geracao !== geracaoRef.current) return null
    trocarLista(pagina.conversas)
    setTemMais(pagina.temMais)
    if (pagina.aguardando !== undefined) setAguardando(pagina.aguardando)
    cursorRef.current = pagina.cursor
    return pagina.conversas
  }

  /** A próxima página, pelo cursor. Chamada quando o fim da lista aparece. */
  const carregandoMaisRef = useRef(false)
  async function carregarMais() {
    if (carregandoMaisRef.current || !cursorRef.current) return
    carregandoMaisRef.current = true
    setCarregandoMais(true)
    const geracao = geracaoRef.current
    try {
      const { filtros: f, busca } = consultaRef.current
      const pagina = await getConversations_client({ filtros: f, busca, depois: cursorRef.current })
      if (geracao !== geracaoRef.current) return
      setConversations(prev => {
        const ja = new Set(prev.map(c => c.id))
        return [...prev, ...pagina.conversas.filter(c => !ja.has(c.id))]
      })
      setTemMais(pagina.temMais)
      cursorRef.current = pagina.cursor
    } catch (err) {
      console.error('[inbox] carregar mais conversas', err)
    } finally {
      carregandoMaisRef.current = false
      setCarregandoMais(false)
    }
  }
  // Os handlers montados uma vez (realtime, observador) chamam pela ref: assim
  // enxergam a versão mais nova, e não a da primeira renderização.
  useEffect(() => {
    selecionadaRef.current     = selectedId
    recarregarListaRef.current = recarregarLista
    carregarMaisRef.current    = carregarMais
  })

  // Filtro ou busca mudou: a lista volta à primeira página, filtrada no banco.
  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    // Nada mudou (a montagem, ou o efeito repetido do StrictMode): a primeira
    // página já veio do servidor.
    if (filtros === consultaRef.current.filtros && search.trim() === consultaRef.current.busca) return
    const buscaMudou = consultaRef.current.busca !== search.trim()
    consultaRef.current = { filtros, busca: search.trim() }
    const geracao = ++geracaoRef.current
    const t = setTimeout(() => {
      getConversations_client({ filtros, busca: search.trim() })
        .then(pagina => {
          if (geracao !== geracaoRef.current) return
          trocarLista(pagina.conversas)
          setTemMais(pagina.temMais)
          if (pagina.aguardando !== undefined) setAguardando(pagina.aguardando)
          cursorRef.current = pagina.cursor
        })
        .catch(err => console.error('[inbox] filtrar conversas', err))
    }, buscaMudou ? 300 : 0)
    return () => clearTimeout(t)
  }, [filtros, search])

  // O fim da lista apareceu: busca a próxima página.
  useEffect(() => {
    const alvo = fimDaListaRef.current
    if (!alvo || !temMais) return
    const obs = new IntersectionObserver(entradas => {
      if (entradas.some(e => e.isIntersecting)) void carregarMaisRef.current()
    }, { rootMargin: '200px' })
    obs.observe(alvo)
    return () => obs.disconnect()
  }, [temMais, conversations.length])

  const filtered = conversations.filter(c => {
    if (!passaNosFiltros(c, filtros)) return false

    // A busca é independente dos filtros: nome do contato, texto da última
    // mensagem, telefone e tag. O banco já aplica filtros e busca
    // (`inbox_pagina`); aqui é a guarda do que chega pelo realtime — com a
    // MESMA regra (sem acento, telefone por dígitos), senão esconde o que o
    // banco achou.
    return conversaCasaComBusca(c, search)
  })

  // `contarFiltros` já inclui a origem desde que ela virou uma seção do painel.
  const filtrosAtivos = contarFiltros(filtros) > 0

  // As mensagens por dia de Brasília (sobra da F33: era o dia em UTC, e a das
  // 23:30 caía no separador do dia seguinte).
  const dayGroups = agruparPorDia(messages, fuso)

  // Só avisa quando o canal DA CONVERSA não está conectado. Antes o aviso
  // aparecia em toda conversa que não fosse nota, mesmo com o canal ativo.
  const integrationRequired = !!selectedConv
    && selectedConv.channel !== 'manual'
    && !canaisConectados.includes(selectedConv.channel)

  // Escrever sem poder enviar só gera a frustração de ver o erro depois.
  // O número da conversa foi REMOVIDO da clínica (r2-cfg-06): a conversa fica,
  // e o campo dá lugar ao porquê.
  const numeroRemovido = !!selectedConv?.numero_removido
  const bloqueado = numeroRemovido || integrationRequired || !janela.aberta || janelaFechadaNaCaixaPropria

  // "Responder pelo X" (r3-f14-04, o Heitor: "Um botão 'Responder pelo número
  // X' com uma seleção dos números possíveis, na própria conversa, que abre a
  // conversa nova no número atual"). Os números vêm do SERVIDOR: os ativos que
  // esta pessoa alcança (as caixas do cargo), o dela primeiro.
  const [paraResponder, setParaResponder] = useState<{ conversa: string; numeros: { id: string; label: string; doUsuario: boolean }[] } | null>(null)
  const [numeroEscolhido, setNumeroEscolhido] = useState('')
  const [abrindoNoNumero, setAbrindoNoNumero] = useState(false)
  /** A conversa aberta pelo "Responder pelo X" chega com o campo focado. */
  const focarCampo = useRef(false)
  useEffect(() => {
    if (!selectedId || !numeroRemovido || !canEdit) return
    let vivo = true
    numerosParaResponderAConversa(selectedId)
      .then(numeros => {
        if (!vivo) return
        setParaResponder({ conversa: selectedId, numeros })
        setNumeroEscolhido(numeros[0]?.id ?? '')
      })
      .catch(() => { /* sem a lista, fica o aviso */ })
    return () => { vivo = false }
  }, [selectedId, numeroRemovido, canEdit])
  const numerosParaResponder = paraResponder?.conversa === selectedId ? paraResponder.numeros : []
  const numeroParaResponder = numerosParaResponder.find(n => n.id === numeroEscolhido) ?? numerosParaResponder[0] ?? null

  /**
   * Abre a conversa pelo id, também a que não está entre as carregadas (a lista
   * vem de 30 em 30): ela entra na lista antes, senão a tela ficaria vazia (IN-13).
   */
  async function abrirConversa(id: string) {
    if (!conversasRef.current.some(c => c.id === id)) {
      const pagina = await getConversations_client({ incluirId: id, limite: 1 })
      const aberta = pagina.conversas.find(c => c.id === id)
      if (aberta) setConversations(prev => prev.some(c => c.id === id) ? prev : [aberta, ...prev])
    }
    setSelectedId(id)
  }

  async function responderPeloNumero() {
    if (!selectedId || !numeroParaResponder) return
    setAbrindoNoNumero(true)
    setSendError(null)
    try {
      const r = await responderPorOutroNumero(selectedId, numeroParaResponder.id)
      if (r.error || !r.conversationId) { setSendError(r.error ?? 'Não foi possível abrir a conversa neste número.'); return }
      focarCampo.current = true
      // A conversa nova não tem mensagem: não vem na página do inbox, e entra ao abrir.
      await abrirConversa(r.conversationId)
    } finally {
      setAbrindoNoNumero(false)
    }
  }
  useEffect(() => {
    if (!focarCampo.current || !selectedConv || selectedConv.id !== selectedId) return
    focarCampo.current = false
    if (!bloqueado) textareaRef.current?.focus()
  }, [selectedId, selectedConv, bloqueado])

  // Template só existe no WhatsApp pela API oficial.
  const podeTemplate = canEdit
    && selectedConv?.channel === 'whatsapp'
    && provedorDaConversa === 'official'

  // A faixa "aguardando": conta CONVERSAS (uma linha por conversa), da rede
  // inteira ao alcance e com os filtros da lista — o banco conta, não as 30
  // carregadas (D6 da 38ª; IN-10). A cor é a da que espera há mais tempo.
  const awaitingCount = aguardando?.total ?? 0
  const hasAwaitingAlert = !!aguardando?.desde && nowMs != null
    && agingLevel(secondsSince(aguardando?.desde ?? null, nowMs), AWAITING_THRESHOLDS) === 'alert'

  // O rótulo da caixa só entra na linha quando a REDE fala por mais de uma
  // (IN-09) — contadas as caixas da rede, não as conversas carregadas (A6 da 58ª).
  const variasCaixas = mostraACaixaNaFila(numerosDaRede, conversations.map(c => c.numero_label))

  return (
    <>
      {showNewConv && canEdit && (
        <NewConvModal
          leads={leads}
          onCreated={handleConvCreated}
          onClose={() => setShowNewConv(false)}
        />
      )}

      {showMinhasRespostas && (
        // A8 da 14ª (H8): o lugar fixo das respostas rápidas da pessoa, fora
        // da conversa — também sem canal ligado.
        // Cada pessoa edita as suas (H8): não depende do CRM em Gerenciar.
        <InboxQuickReplies canEdit busca="" onClose={() => setShowMinhasRespostas(false)} />
      )}

      {showAtalhos && (
        <InboxQuickReplies
          canEdit
          busca={buscaAtalho}
          onEscolher={texto => {
            // Substitui a barra digitada; sem isso o '/limpeza' ficaria na
            // frente do texto escolhido.
            setDraft(d => (d.startsWith('/') ? '' : d) + texto)
            textareaRef.current?.focus()
          }}
          onClose={() => setShowAtalhos(false)}
        />
      )}

      {showTemplates && selectedConv && (
        <InboxTemplatePicker
          conversationId={selectedConv.id}
          janelaFechada={!janela.aberta}
          onClose={() => setShowTemplates(false)}
          onSent={msg => {
            setMessages(prev => mesclarMensagem(prev, msg))
            setSendError(null)
            // A conversa some do topo da lista se a prévia não acompanhar.
            setConversations(prev => prev.map(c => comPreviaDaMensagem(c, msg)))
          }}
        />
      )}

      <div
        className={telaCheia ? 'inbox-root' : 'card inbox-root'}
        /* No celular o CSS decide qual painel ocupa a tela; estes dois estados
           são a única coisa que ele precisa saber do React. */
        data-aberta={selectedId ? '1' : '0'}
        data-painel={painelAberto ? '1' : puxaoAbre.deslocamento != null ? 'puxando' : '0'}
        style={{
        // Quanto da folha já desceu, enquanto o dedo arrasta o cabeçalho.
        ['--puxado' as string]: `${puxaoAbre.deslocamento ?? 0}px`,
        display: 'flex', overflow: 'hidden', padding: 0,
        background: 'var(--surface)',
        ...(telaCheia
          // `flex: 1` + `minHeight: 0` é o que faz as três colunas rolarem por
          // dentro em vez de esticar a página: sem o minHeight, um item flex
          // nunca encolhe abaixo do conteúdo e a rolagem vaza para o body.
          ? { flex: 1, minHeight: 0, borderTop: '1px solid var(--border)' }
          : { height: 'calc(100vh - var(--topbar-h) - 200px)', minHeight: 520 }),
      }}>
        {/* -- Left panel: conversation list -- */}
        <div className="inbox-lista" style={{
          width: 300, flexShrink: 0, display: 'flex', flexDirection: 'column',
          borderRight: '1px solid var(--border)',
        }}>
          {/* Search + new */}
          <div style={{ padding: '12px 12px 0', flexShrink: 0 }}>
            <div data-tour="inbox-filtros" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)', pointerEvents: 'none' }} />
                <input
                  type="text" placeholder="Pesquisar…" value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="field campo-busca" style={{ paddingLeft: 28, fontSize: 'var(--text-sm-sz)' }}
                />
              </div>
              <InboxFiltros
                conversas={conversations}
                filtros={filtros}
                onChange={setFiltros}
                rede={opcoesDosFiltros}
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowNewConv(true)}
                  title="Nova conversa"
                  style={{
                    width: 34, height: 34, borderRadius: 8, flexShrink: 0,
                    border: '1px solid var(--border)', background: 'var(--bg-app)',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Plus size={15} />
                </button>
              )}
            </div>

            {/* Cada pessoa guarda as suas respostas rápidas (H8): o botão é de todos do inbox. */}
            <button
              type="button"
              onClick={() => setShowMinhasRespostas(true)}
              className="btn-ghost"
              data-minhas-respostas
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs-sz)', marginBottom: 8, padding: '4px 6px' }}
            >
              <Zap size={13} /> Minhas respostas rápidas
            </button>

            {/* A origem mudou para dentro do painel, junto dos outros cortes.
                O que sobra aqui é o resumo do que está filtrando — e ele só
                ocupa espaço quando há filtro, incluindo a linha de separação. */}
            <div style={filtrosAtivos
              ? { paddingBottom: 10, borderBottom: '1px solid var(--hairline)' }
              : undefined}
            >
              <ChipsDeFiltro
                conversas={conversations}
                filtros={filtros}
                onChange={setFiltros}
                rede={opcoesDosFiltros}
              />
            </div>
          </div>

          {/* A1 da 32ª (IN-15): sem número ligado, nenhuma conversa de WhatsApp aparece — a tela diz por quê. */}
          {semNumeroLigado && (
            <p data-inbox-sem-numero style={{
              flexShrink: 0, margin: 0, padding: '8px 14px',
              borderBottom: '1px solid var(--hairline)',
              fontSize: 'var(--text-xs-sz)', lineHeight: 1.5,
              color: 'var(--info)', background: 'var(--info-soft)',
            }}>
              {AVISO_SEM_NUMERO_LIGADO}
            </p>
          )}

          {/* Awaiting-response counter */}
          {awaitingCount > 0 && (
            <div style={{
              flexShrink: 0, padding: '7px 14px',
              borderBottom: '1px solid var(--hairline)',
              display: 'flex', alignItems: 'center', gap: 7,
              fontSize: 'var(--text-xs-sz)', fontWeight: 700,
              color: hasAwaitingAlert ? AGING_STYLE.alert.color : AGING_STYLE.warn.color,
              background: hasAwaitingAlert ? AGING_STYLE.alert.bg : AGING_STYLE.warn.bg,
            }}>
              <span style={{
                width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
                background: 'currentColor',
              }} />
              {awaitingCount} aguardando resposta
            </div>
          )}

          {/* List */}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: '40px 16px', textAlign: 'center' }}>
                <MessageSquare size={26} color="var(--border)" />
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', marginTop: 10 }}>
                  {search || filtrosAtivos ? 'Nenhuma conversa encontrada' : 'Nenhuma conversa ainda'}
                </p>
                {/* Sem canal nenhum, a caixa fica vazia para sempre: diz o porquê. */}
                {!search && !filtrosAtivos && canaisConectados.length === 0 && (
                  <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
                    {podeConfigurarIntegracoes
                      ? <>Nenhum canal ligado: as conversas chegam aqui depois que o WhatsApp (ou o Instagram) é ligado.{' '}
                          <Link href={`${slug ? `/${slug}` : '/admin'}/settings?tab=integrations`} style={{ color: 'var(--brand)', fontWeight: 700 }}>Conectar o WhatsApp</Link></>
                      : <>Nenhum canal ligado: as conversas chegam aqui depois que o WhatsApp (ou o Instagram) é ligado. Peça à Admin da rede para conectar o WhatsApp.</>}
                  </p>
                )}
                {/* Lista vazia por causa de filtro tem saída à mão: sem isto a
                    pessoa fica olhando um vazio que ela mesma causou. */}
                {filtrosAtivos && (
                  <button
                    type="button"
                    onClick={() => setFiltros(FILTROS_VAZIOS)}
                    className="btn-ghost"
                    style={{ fontSize: 'var(--text-sm-sz)', marginTop: 8 }}
                  >
                    Limpar filtros
                  </button>
                )}
                {canEdit && !search && !filtrosAtivos && canaisConectados.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowNewConv(true)}
                    className="btn-secondary"
                    style={{ fontSize: 'var(--text-sm-sz)', marginTop: 12 }}
                  >
                    <Plus size={13} /> Iniciar primeira conversa
                  </button>
                )}
              </div>
            ) : (
              filtered.map(c => (
                <ConvItem
                  key={c.id}
                  conv={c}
                  // O número REMOVIDO se diz sempre (r2-cfg-06), mesmo sem outras caixas.
                  caixa={variasCaixas || c.numero_removido ? c.numero_label : null}
                  selected={c.id === selectedId}
                  onClick={() => handleSelect(c)}
                  nowMs={nowMs}
                />
              ))
            )}
            {/* Chegar aqui busca a próxima página (o observador fica em cima). */}
            {temMais && (
              <div
                ref={fimDaListaRef}
                data-testid="inbox-fim-da-lista"
                style={{ padding: '12px 14px', textAlign: 'center', fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}
              >
                {carregandoMais ? 'Carregando mais conversas…' : ''}
              </div>
            )}
          </div>
        </div>

        {/* -- Right panel: thread -- */}
        <div className="inbox-thread" style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
          {!selectedConv ? (
            /* Empty state */
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: 14,
              color: 'var(--text-faint)',
            }}>
              <div style={{
                width: 64, height: 64, borderRadius: '50%',
                background: 'var(--bg-app)', border: '2px solid var(--border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <MessageSquare size={28} color="var(--border)" />
              </div>
              <div style={{ textAlign: 'center' }}>
                <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Selecione uma conversa
                </p>
                <p style={{ fontSize: 'var(--text-sm-sz)', maxWidth: 220 }}>
                  Escolha um contato na lista para ver o histórico e enviar mensagens
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Conversation header */}
              {/* `flexWrap`: sem ele, o seletor de status e os botões não
                  encolhem e espremem a identidade — no celular o telefone da
                  cliente saía cortado no meio do número. */}
              <div className="inbox-cabecalho" {...puxaoAbre.handlers} style={{
                padding: '13px 20px', borderBottom: '1px solid var(--hairline)',
                display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0, flexWrap: 'wrap',
              }}>
                {/* Voltar para a lista. Só no celular, onde a conversa ocupou a
                    tela inteira e a lista saiu de cena. */}
                <button
                  type="button"
                  className="show-mobile"
                  onClick={() => setSelectedId(null)}
                  title="Voltar para as conversas"
                  style={{
                    width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                    border: 'none', background: 'none', cursor: 'pointer',
                    alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)',
                    marginLeft: -6,
                  }}
                >
                  <ArrowLeft size={18} />
                </button>

                <div className="inbox-avatar" style={{
                  width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                  background: 'var(--brand-soft)', border: '2px solid var(--brand-soft-border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--brand)',
                }}>
                  {iniciaisDoNome(selectedConv.contact_name, 1)}
                </div>

                <div className="inbox-identidade" style={{ flex: '1 1 170px', minWidth: 0 }}>
                  <p className="inbox-nome" style={{
                    fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', margin: 0,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {selectedConv.contact_name ?? 'Sem nome'}
                  </p>
                  <div className="inbox-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                    <ChannelBadge ch={selectedConv.channel} />
                    {selectedConv.contact_phone && (
                      <span className="hide-mobile" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
                        {maskPhone(selectedConv.contact_phone)}
                      </span>
                    )}
                    {selectedConv.branch_name && (
                      <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
                        · {selectedConv.branch_name}
                      </span>
                    )}
                  </div>

                  {/* Service metrics */}
                  <div className="inbox-metricas" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                    <span className="hide-mobile" style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
                      {nowMs != null && <>Última interação há {formatDurationShort(secondsSince(selectedConv.last_message_at, nowMs))}</>}
                      {selectedConv.first_response_seconds != null && (
                        <>{nowMs != null && ' · '}1ª resposta em {formatDurationLong(selectedConv.first_response_seconds)}</>
                      )}
                    </span>
                    {selectedConv.awaiting_since && nowMs != null && (() => {
                      const s = secondsSince(selectedConv.awaiting_since, nowMs)
                      const st = AGING_STYLE[agingLevel(s, AWAITING_THRESHOLDS)]
                      return (
                        <span className="inbox-aguardando" style={{
                          fontSize: 'var(--text-2xs)', fontWeight: 700,
                          padding: '1px 8px', borderRadius: 99,
                          background: st.bg, color: st.color, whiteSpace: 'nowrap',
                        }}>
                          Aguardando<span className="hide-mobile"> resposta</span> há {formatDurationShort(s)}
                        </span>
                      )
                    })()}
                  </div>
                </div>

                {/* Card do contato. No desktop ele é a terceira coluna, sempre
                    visível; no celular vira folha por cima, aberta puxando o
                    cabeçalho para baixo. A seta é o que avisa que o gesto
                    existe — e continua sendo botão, para quem só toca. */}
                <button
                  type="button"
                  className="show-mobile"
                  onClick={() => setPainelAberto(true)}
                  title="Contato e oportunidades"
                  aria-expanded={painelAberto}
                  style={{
                    width: 28, height: 32, flexShrink: 0,
                    border: 'none', background: 'none', padding: 0,
                    cursor: 'pointer', alignItems: 'center', justifyContent: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  <ChevronDown size={18} />
                </button>

                {/* Status dropdown */}
                <StatusDropdown
                  status={selectedConv.status}
                  disabled={!canEdit}
                  onChange={async (s) => {
                    const antes = selectedConv.status
                    setErroDoStatus(null)
                    // R74 (o Heitor, 01/12): encerrar tira o "aguardando" (o banco faz o mesmo, por gatilho).
                    setConversations(prev => prev.map(c => c.id === selectedConv.id
                      ? (s === 'closed' ? { ...c, status: s, awaiting_since: null } : { ...c, status: s }) : c))
                    const r = await setConversationStatus(selectedConv.id, s).catch(() => ({ error: 'Não deu certo. Tente de novo.' }))
                    if (r?.error) {
                      // Volta o status e diz por quê. O aguardando fica com o que o servidor trouxer
                      // (o tempo real pode ter trazido um mais novo que o do clique).
                      setConversations(prev => prev.map(c => c.id === selectedConv.id ? { ...c, status: antes } : c))
                      setErroDoStatus(r.error)
                    }
                  }}
                />
                {erroDoStatus && (
                  <span role="alert" style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)', fontWeight: 600 }}>{erroDoStatus}</span>
                )}
              </div>

              {/* Messages area */}
              <div className="inbox-mensagens" style={{
                flex: 1, minHeight: 0, overflowY: 'auto',
                display: 'flex', flexDirection: 'column', gap: 2,
                padding: '16px 0',
                background: 'var(--bg-app)',
              }}>
                {loadingMsgs ? (
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <p style={{ color: 'var(--text-faint)', fontSize: 'var(--text-base-sz)' }}>Carregando mensagens…</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <MessageSquare size={22} color="var(--border)" />
                    <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Nenhuma mensagem ainda. Inicie a conversa!</p>
                  </div>
                ) : (
                  dayGroups.map(g => (
                    <div key={g.date}>
                      {/* Day separator */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 20px' }}>
                        <div style={{ flex: 1, height: 1, background: 'var(--hairline)' }} />
                        <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)', fontWeight: 700 }}>
                          {dayLabel(g.msgs[0]!.created_at, fuso)}
                        </span>
                        <div style={{ flex: 1, height: 1, background: 'var(--hairline)' }} />
                      </div>
                      {g.msgs.map(m => (
                        <Bubble
                          key={m.id}
                          msg={m}
                          nomeDoContato={selectedConv?.contact_name ?? 'Contato'}
                          onResponder={iniciarResposta}
                          onEditar={iniciarEdicao}
                          onTentarDeNovo={tentarDeNovo}
                          podeAgir={canEdit && selectedConv?.status !== 'closed'}
                          canalEdita={canalEdita}
                          agora={nowMs}
                        />
                      ))}
                    </div>
                  ))
                )}
                <div ref={bottomRef} />
              </div>

              {/* O número desta conversa foi removido (r2-cfg-06): ela fica no
                  inbox como estava, mas não se responde por ela. */}
              {numeroRemovido && (
                <div data-numero-removido role="status" style={{
                  margin: '0 16px 8px',
                  padding: '8px 12px', borderRadius: 8,
                  background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
                  display: 'flex', alignItems: 'flex-start', gap: 8,
                  fontSize: 'var(--text-sm-sz)', color: 'var(--warning)',
                }}>
                  <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span>{recusaDoNumeroRemovido(selectedConv.numero_label ?? 'sem nome')}</span>
                    {/* r3-f14-04: responder por um número que está no ar. */}
                    {canEdit && numeroParaResponder && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        {numerosParaResponder.length > 1 && (
                          <select
                            aria-label="Responder por outro número"
                            className="filtro-select"
                            value={numeroParaResponder.id}
                            onChange={e => setNumeroEscolhido(e.target.value)}
                            disabled={abrindoNoNumero}
                          >
                            {numerosParaResponder.map(n => (
                              <option key={n.id} value={n.id}>{n.label}{n.doUsuario ? ' (o seu)' : ''}</option>
                            ))}
                          </select>
                        )}
                        <button type="button" className="btn-secondary" onClick={responderPeloNumero} disabled={abrindoNoNumero}>
                          {abrindoNoNumero ? 'Abrindo…' : `Responder pelo ${numeroParaResponder.label}`}
                        </button>
                      </div>
                    )}
                    {canEdit && paraResponder?.conversa === selectedId && numerosParaResponder.length === 0 && (
                      <span style={{ color: 'var(--text-muted)' }}>Nenhum número da rede está no ar para você responder.</span>
                    )}
                  </div>
                </div>
              )}

              {/* Integration warning */}
              {integrationRequired && !numeroRemovido && (
                <div style={{
                  margin: '0 16px 8px',
                  padding: '8px 12px', borderRadius: 8,
                  background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
                  display: 'flex', alignItems: 'flex-start', gap: 8,
                  fontSize: 'var(--text-sm-sz)', color: 'var(--warning)',
                }}>
                  <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    Canal {CH[selectedConv.channel].label} não está conectado — não é possível responder por aqui.{' '}
                    <Link href="/admin/settings?tab=integrations" style={{ color: 'var(--warning)', fontWeight: 700, textDecoration: 'underline' }}>
                      Configurar integração →
                    </Link>
                  </span>
                </div>
              )}

              {/* O que só serve a quem responde (D1 da 38ª; CLAUDE.md §14: a tela
                  esconde o que a pessoa não pode usar): os avisos de envio, o
                  anexo, o contexto da resposta e o campo. Quem tem o CRM só em
                  Ver lê a conversa. */}
              {canEdit && (
                <>
                  {/* Você responde pelo SEU número, e este cliente não conhece ele.
                      O aviso vem ANTES de digitar porque depois é tarde: a mensagem
                      chegaria de um número estranho, numa conversa nova do lado
                      dele, e a resposta voltaria como outra conversa aqui. */}
                  {respondendoPelaOutra && !numeroRemovido && (
                    <div style={{
                      margin: '0 16px 8px',
                      padding: '9px 12px', borderRadius: 8,
                      background: 'var(--danger-soft)', border: '1px solid var(--danger-border)',
                      display: 'flex', alignItems: 'flex-start', gap: 8,
                      fontSize: 'var(--text-sm-sz)', color: 'var(--danger)',
                    }}>
                      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 600 }}>
                          Você fala pelo <strong>{respondendoPelaOutra.label}</strong>, e este
                          atendimento veio pelo <strong>{selectedConv.numero_label ?? 'outro número'}</strong>.
                          {janelaFechadaNaCaixaPropria && (
                            <> O cliente nunca falou com o seu — não há janela de 24h, e
                          o texto livre seria recusado.</>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIgnorarCaixaPropria(true)}
                          style={{
                            display: 'block', marginTop: 6, padding: 0, border: 'none',
                            background: 'none', cursor: 'pointer',
                            fontSize: 'var(--text-sm-sz)', fontWeight: 700,
                            color: 'var(--danger)', textDecoration: 'underline',
                          }}
                        >
                          Responder pelo {selectedConv.numero_label ?? 'número da conversa'} →
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Janela de 24h da Meta. Sem isto a pessoa escreve, vê "enviado"
                      e a mensagem nunca chega — a API recusa fora da janela. */}
                  {!janela.aberta && !respondendoPelaOutra && !numeroRemovido && (
                    <div style={{
                      margin: '0 16px 8px',
                      padding: '8px 12px', borderRadius: 8,
                      background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
                      display: 'flex', alignItems: 'flex-start', gap: 8,
                      fontSize: 'var(--text-sm-sz)', color: 'var(--warning)',
                    }}>
                      <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div style={{ flex: 1 }}>
                        <span>{janela.motivo}</span>
                        {/* Template é a única saída daqui: a Meta recusa texto livre
                            fora da janela, mas entrega template aprovado sempre. */}
                        {selectedConv.channel === 'whatsapp' && provedorDaConversa === 'official' && (
                          <button
                            type="button"
                            onClick={() => setShowTemplates(true)}
                            style={{
                              display: 'block', marginTop: 6, padding: 0, border: 'none',
                              background: 'none', cursor: 'pointer',
                              fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: 'var(--warning)',
                              textDecoration: 'underline',
                            }}
                          >
                            Enviar um template →
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {sendError && (
                    <div style={{
                      margin: '0 16px 8px',
                      padding: '8px 12px', borderRadius: 8,
                      background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)',
                      display: 'flex', alignItems: 'flex-start', gap: 8,
                      fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600,
                    }}>
                      <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>{sendError}</span>
                    </div>
                  )}

                  {selectedConv.status !== 'closed' && (
                    <PainelDeAnexo a={anexos} enviando={enviandoAnexo} />
                  )}

                  {/* Contexto preso ao compositor: respondendo a quem, ou editando o
                      quê. Sem isto, depois de rolar a conversa a pessoa perde de
                      vista a qual mensagem o que ela está digitando se refere. */}
                  {(respondendoA || editando) && (
                    <div style={{
                      margin: '0 16px 8px', padding: '7px 10px',
                      borderRadius: 8, borderLeft: '3px solid var(--brand)',
                      background: 'var(--brand-soft)',
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}>
                      {editando ? <Pencil size={13} color="var(--brand)" /> : <Reply size={13} color="var(--brand)" />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 'var(--text-overline)', fontWeight: 800, color: 'var(--brand)' }}>
                          {editando
                            ? 'Editando mensagem'
                            : `Respondendo ${respondendoA!.direction === 'outbound' ? 'você mesmo' : selectedConv.contact_name ?? 'o contato'}`}
                        </div>
                        <div style={{
                          fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        }}>
                          {(editando ?? respondendoA)!.content}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => (editando ? cancelarEdicao() : setRespondendoA(null))}
                        title={editando ? 'Cancelar edição' : 'Cancelar resposta'}
                        style={{
                          border: 'none', background: 'none', cursor: 'pointer',
                          color: 'var(--text-muted)', padding: 2, display: 'flex',
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Input */}
                  {selectedConv.status !== 'closed' && (
                    <div className="inbox-composer" style={{
                      padding: '10px 14px', borderTop: '1px solid var(--hairline)',
                      display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0,
                      background: 'var(--surface)',
                    }}>
                      {/* No celular, tudo isto vira um botão só: quatro ícones de
                          36px comem metade da largura, e o que resta é o campo de
                          escrever — que é o que importa ali. No desktop cada ação
                          continua a um clique de distância. */}
                      <MenuDeAcoes
                        podeTemplate={podeTemplate}
                        podeAtalhos={canEdit}
                        bloqueado={bloqueado}
                        anexos={anexos}
                        onTemplate={() => setShowTemplates(true)}
                        onAtalhos={() => { setBuscaAtalho(''); setShowAtalhos(true) }}
                      />

                      {/* Template a qualquer momento, não só quando a janela fecha:
                          lembrete e retorno são mensagem padronizada que a recepção
                          manda o dia inteiro, dentro do prazo ou fora dele. */}
                      {podeTemplate && (
                        <button className="hide-mobile"
                          type="button"
                          onClick={() => setShowTemplates(true)}
                          title="Enviar um template aprovado"
                          style={{
                            flexShrink: 0, alignSelf: 'flex-end',
                            height: 36, width: 36, borderRadius: 9,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            border: '1.5px solid var(--border)', background: 'var(--bg-app)',
                            color: 'var(--text-muted)', cursor: 'pointer',
                          }}
                        >
                          <FileText size={15} />
                        </button>
                      )}
                      <span className="hide-mobile" style={{ display: "contents" }}><BotoesDeAnexo a={anexos} disabled={bloqueado} /></span>
                      {canEdit && (
                        <button className="hide-mobile"
                          type="button"
                          onClick={() => { setBuscaAtalho(''); setShowAtalhos(true) }}
                          title="Respostas rápidas (ou digite / no campo)"
                          style={{
                            flexShrink: 0, alignSelf: 'flex-end',
                            height: 36, width: 36, borderRadius: 9,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            border: '1.5px solid var(--border)', background: 'var(--bg-app)',
                            color: 'var(--text-muted)', cursor: 'pointer',
                          }}
                        >
                          <Zap size={15} />
                        </button>
                      )}
                      <textarea
                        ref={textareaRef}
                        value={draft}
                        onChange={e => handleDraftChange(e.target.value)}
                        onKeyDown={handleKeyDown}
                        rows={1}
                        placeholder={bloqueado
                          ? 'Não é possível responder agora'
                          : editando
                            ? 'Edite a mensagem… (Enter para salvar, Esc para cancelar)'
                            : 'Digite uma mensagem… (Enter para enviar)'}
                        disabled={bloqueado}
                        className="field"
                        style={{ flex: 1, resize: 'none', fontSize: 'var(--text-base-sz)', lineHeight: 1.5, maxHeight: 100, overflowY: 'auto' }}
                      />
                      <button
                        type="button"
                        onClick={handleSend}
                        disabled={!draft.trim() || isPending || (bloqueado && !editando)}
                        className="btn-primary"
                        style={{ flexShrink: 0, alignSelf: 'flex-end', height: 36, padding: '0 14px' }}
                        title={editando ? 'Salvar edição' : 'Enviar'}
                      >
                        {editando ? <Check size={14} /> : <Send size={14} />}
                      </button>
                    </div>
                  )}
                </>
              )}
              {/* Fim do que só serve a quem responde */}
              {selectedConv.status === 'closed' && (
                <div className="inbox-encerrada" style={{
                  padding: '12px 16px', borderTop: '1px solid var(--hairline)',
                  textAlign: 'center', fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)',
                  background: 'var(--bg-app)',
                }}>
                  Conversa encerrada · Altere o status para reabrir
                </div>
              )}
            </>
          )}
        </div>

        {/* -- 3rd panel: lead card -- */}
        {selectedConv && (
          <div className="inbox-painel" style={{
            width: 320, flexShrink: 0, overflowY: 'auto',
            borderLeft: '1px solid var(--border)', background: 'var(--surface)',
          }}>
            {/* Fechar existe só no celular: no desktop o painel é coluna fixa e
                não há o que fechar. */}
            <div
              className="show-mobile inbox-painel-barra"
              // Puxar esta barra para cima fecha — o caminho de volta do gesto
              // que abriu.
              {...puxaoFecha.handlers}
              style={{
                position: 'sticky', top: 0, zIndex: 1,
                padding: '10px 14px', background: 'var(--surface)',
                borderBottom: '1px solid var(--hairline)',
                alignItems: 'center', justifyContent: 'space-between', gap: 8,
              }}
            >
              <strong style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)' }}>Contato</strong>
              <button
                type="button"
                onClick={() => setPainelAberto(false)}
                title="Recolher"
                style={{
                  width: 28, height: 28, padding: 0,
                  border: 'none', background: 'none',
                  cursor: 'pointer', display: 'flex', alignItems: 'center',
                  justifyContent: 'center', color: 'var(--text-muted)',
                }}
              >
                <ChevronUp size={18} />
              </button>
            </div>

            <InboxLeadPanel
              conversation={selectedConv}
              canEdit={canEdit}
              branches={branches}
              unidadesDeAgendar={unidadesDeAgendar}
              slug={slug}
              onLeadChanged={() => { void recarregarLista() }}
              // O cruzamento do handoff: abrir outra thread da mesma pessoa.
              onAbrirConversa={id => { void abrirConversa(id) }}
            />
          </div>
        )}
      </div>
    </>
  )
}

// --- Status dropdown ---------------------------------------------------------

function StatusDropdown({
  status, disabled, onChange,
}: {
  status: ConvStatus
  disabled: boolean
  onChange: (s: ConvStatus) => void
}) {
  const [open, setOpen] = useState(false)
  const m = STATUS_META[status]

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 5,
          fontSize: 'var(--text-xs-sz)', fontWeight: 700, padding: '4px 10px', borderRadius: 99, cursor: disabled ? 'default' : 'pointer',
          background: m.bg, color: m.color,
          border: `1px solid ${m.border}`,
        }}
      >
        {m.label}
        {!disabled && <ChevronDown size={11} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />}
      </button>

      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 9 }} onClick={() => setOpen(false)} />
          <div style={{
            position: 'absolute', right: 0, top: 'calc(100% + 4px)',
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 10, boxShadow: 'var(--shadow-popover)',
            zIndex: 10, overflow: 'hidden', minWidth: 140,
          }}>
            {(Object.entries(STATUS_META) as [ConvStatus, typeof STATUS_META[ConvStatus]][]).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                onClick={() => { onChange(key); setOpen(false) }}
                style={{
                  width: '100%', textAlign: 'left', padding: '10px 14px',
                  fontSize: 'var(--text-sm-sz)', fontWeight: key === status ? 800 : 500,
                  color: key === status ? meta.color : 'var(--text)',
                  background: key === status ? meta.bg : 'transparent',
                  border: 'none', borderBottom: '1px solid var(--hairline)', cursor: 'pointer',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => { if (key !== status) e.currentTarget.style.background = 'var(--bg-app)' }}
                onMouseLeave={e => { if (key !== status) e.currentTarget.style.background = 'transparent' }}
              >
                {meta.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// Client-side helper to refresh conversations without full page reload
async function getConversations_client(
  opcoes: Parameters<typeof import('@/actions/inbox').getConversations>[0] = {},
): Promise<PaginaDoInbox> {
  const { getConversations } = await import('@/actions/inbox')
  return getConversations(opcoes)
}

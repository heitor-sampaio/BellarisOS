import type { WhatsAppProvider, UazapiConfig } from './types'
import type {
  InboundMsg, InboundMedia, InboundReferral, MediaKind, StatusUpdate, OutboundMedia, SendOptions,
} from '../channels/types'
import {
  montarIdentidade, classificarIdentificador, ehConversaDeGrupo,
} from '../channels/identity'

// -- O que se lê da uazapi --------------------------------------------------
//
// A uazapi repassa o protocolo do Baileys quase cru, e versões diferentes
// nomeiam os campos de jeitos diferentes. Estes tipos NÃO são contrato: são o
// mínimo que o código lê, todo campo opcional e no tipo mais largo que já
// chegou. Existem para o resto da função ser checado — um `any` na entrada
// desligava a checagem de tudo o que vinha depois dele.

/** Valor cru do protocolo: texto, número ou nada, conforme a versão. */
type Cru = string | number | boolean | null | undefined

interface AnuncioCru {
  sourceType?: Cru; sourceID?: Cru; sourceId?: Cru; sourceURL?: Cru; sourceUrl?: Cru
  ctwaClid?: Cru; title?: Cru; body?: Cru; mediaType?: Cru
  thumbnailURL?: Cru; thumbnailUrl?: Cru; thumbnail?: Cru; sourceApp?: Cru
}

interface ContextoCru { externalAdReply?: AnuncioCru; stanzaId?: Cru }

interface MensagemCrua {
  fromMe?: Cru; isGroup?: Cru
  chatid?: string; sender_pn?: string; sender?: string
  mediaType?: Cru; file?: string; fileURL?: string; mediaUrl?: string; mimetype?: string
  owner?: Cru; messageid?: Cru; id?: Cru
  text?: unknown; body?: unknown; caption?: unknown
  /** Texto — ou OBJETO, em resposta de botão e de lista. */
  content?: unknown
  messageTimestamp?: Cru; timestamp?: Cru
  senderName?: Cru; pushName?: Cru
  quoted?: Cru; quotedMsgId?: Cru; contextInfo?: ContextoCru
  message?: { extendedTextMessage?: { contextInfo?: ContextoCru } }
  edited?: Cru
  status?: Cru; ack?: Cru; messageStatus?: Cru; key?: { id?: Cru }
}

/** A mensagem guardada pela instância, como o `/message/find` a devolve. */
export type MensagemDoHistorico = MensagemCrua & { messageType?: Cru }

/** A conversa, como o `/chat/find` a devolve — só o que o histórico lê. */
export interface ChatDoHistorico {
  wa_chatid?: string; wa_chatlid?: string; phone?: string
  wa_contactName?: Cru; wa_name?: Cru; name?: Cru
  wa_isGroup?: Cru; wa_lastMsgTimestamp?: Cru
}

/** Timestamp da uazapi (segundos ou milissegundos) em milissegundos. */
export function emMilissegundos(valor: Cru): number | null {
  const n = Number(valor)
  if (!Number.isFinite(n) || n <= 0) return null
  return n > 1e12 ? n : n * 1000
}

/** Recibo no formato nativo do Baileys: `[{ key, update }]`. */
interface AtualizacaoCrua { key?: { id?: Cru }; update?: { status?: Cru } }

interface EntregaCrua {
  data?: EntregaCrua
  message?: MensagemCrua
  chat?: { phone?: string; name?: Cru }
  contextInfo?: ContextoCru
  messages?: AtualizacaoCrua[]
}

/** Resposta da API — cada rota devolve um pedaço disto. */
interface RespostaCrua {
  messageid?: Cru; id?: Cru; error?: Cru; message?: Cru
  name?: Cru; wa_name?: Cru; wa_contactName?: Cru
  fileURL?: string; fileUrl?: string; mimetype?: string
  status?: { connected?: boolean; loggedIn?: boolean; jid?: string }
  instance?: { status?: string }
}

/**
 * uazapi — provedor não oficial de WhatsApp.
 *
 * Substituiu a Z-API por três motivos: não tem teto de instâncias por chave,
 * custa uma fração, e sai por um proxy gerenciado por instância — que é o que
 * impede o banimento de uma clínica escalar para as outras do mesmo IP.
 *
 * A base URL vem da CONFIG, não de constante: cada conta tem seu subdomínio, e
 * instâncias criadas antes de uma troca de servidor precisam continuar apontando
 * para o antigo.
 */

/**
 * Ids de mensagem na uazapi vêm em duas formas.
 *
 * Os endpoints devolvem o COMPOSTO (`{owner}:{messageid}`) e o webhook traz os
 * dois. Gravamos sempre o curto em `messages.external_id`; se `parseStatus`
 * devolvesse o composto, `updateMessageStatus` nunca casaria e toda mensagem
 * ficaria eternamente em um tique — funcionando na aparência e quebrada de fato.
 */
function idCurto(valor: unknown): string {
  return String(valor ?? '').split(':').pop() ?? ''
}

/**
 * Telefone da conta conectada, a partir do JID.
 *
 * O JID do dono vem com o número do aparelho colado
 * (`554861360066:3@s.whatsapp.net`). Cortar só no `@` deixa o `:3` no telefone
 * — que é o que a tela mostra e o que vai para `connectedPhone`. Aqui a parte
 * de antes do `:` é sempre o número, ao contrário de `idCurto`, onde o que
 * interessa é a parte de depois.
 */
export function telefoneDoJid(jid: string | null | undefined): string | null {
  const antesDoArroba = String(jid ?? '').split('@')[0] ?? ''
  const numero = antesDoArroba.split(':')[0] ?? ''
  return numero || null
}

/** Texto pode vir em quatro campos, e `content` às vezes é objeto. */
/** `content` traz a mensagem original do WhatsApp na mídia: um objeto, ou ele serializado. Texto solto devolve nulo. */
function conteudoOriginal(content: unknown): { fileName?: unknown } | null {
  let c = content
  if (typeof c === 'string' && c.trimStart().startsWith('{')) {
    try { c = JSON.parse(c) } catch { return null }
  }
  return c && typeof c === 'object' ? c : null
}

/** Só o nome, sem pasta: quem escolhe é quem mandou o arquivo. */
function nomeDoArquivo(nome: unknown): string | undefined {
  if (typeof nome !== 'string') return undefined
  return nome.split(/[\\/]/).at(-1)!.trim().slice(0, 200) || undefined
}

function primeiroTexto(...candidatos: unknown[]): string | undefined {
  for (const c of candidatos) {
    if (typeof c === 'string' && c.trim()) return c
  }
  return undefined
}

/**
 * Anúncio de origem (click-to-WhatsApp) na uazapi.
 *
 * Aqui não existe um campo `referral` como na Cloud API: a uazapi repassa o
 * `contextInfo` do próprio protocolo, e o anúncio mora em `externalAdReply`.
 * O `contextInfo` aparece em dois lugares conforme o evento — na mensagem e na
 * raiz do payload —, e em mensagem de texto ele vem aninhado dentro de
 * `extendedTextMessage`. Os três caminhos são olhados porque custam nada e
 * perder a atribuição é irreversível: o aviso do anúncio só vem UMA vez, na
 * primeira mensagem.
 */
/**
 * O `mediaType` do `externalAdReply` é um NÚMERO, não um texto.
 *
 * São os códigos do Baileys. Guardar "1" como se fosse tipo de mídia deixaria
 * a tela mostrando `1` onde deveria dizer "imagem".
 */
const MIDIA_DO_ANUNCIO: Record<number, string> = {
  1: 'IMAGE',
  2: 'VIDEO',
}

/**
 * O anúncio que originou a mensagem (click-to-WhatsApp).
 *
 * ⚠️ **Os nomes conferidos contra o tráfego REAL de uma instância** (setembro
 * de 2026, 51 mensagens de anúncio em 200). O que a documentação sugeria e o
 * que chega são coisas diferentes, e errar aqui falha em silêncio: a mensagem
 * é gravada, a conversa nasce "Orgânico", e ninguém descobre que o anúncio
 * trouxe o cliente.
 *
 * As três diferenças que anulavam a captura:
 *
 *  1. **o caminho** é `content.contextInfo` — nenhum dos que se supunha;
 *  2. **`sourceID`** tem o ID em maiúsculas (51 de 51 mensagens; com
 *     `sourceId` minúsculo, zero). É o id do anúncio, o campo que liga à
 *     campanha — sem ele não há atribuição nenhuma;
 *  3. **`sourceURL`** e **`thumbnailURL`** seguem a mesma grafia.
 *
 * As duas grafias são aceitas porque a uazapi repassa o protocolo quase cru e
 * versões diferentes do Baileys já nomearam isto de formas diferentes.
 */
function lerAnuncio(m: MensagemCrua, raiz: EntregaCrua): InboundReferral | undefined {
  const ctx =
    (m?.content as { contextInfo?: ContextoCru } | null | undefined)?.contextInfo ??       // o caminho REAL, conferido no tráfego
    m?.contextInfo ??
    m?.message?.extendedTextMessage?.contextInfo ??
    raiz?.contextInfo
  const ad = ctx?.externalAdReply
  if (!ad) return undefined

  const ref: InboundReferral = {}
  const primeiro = (...vs: unknown[]) => vs.find(v => v !== undefined && v !== null && v !== '')

  if (ad.sourceType) ref.sourceType = String(ad.sourceType)

  const id = primeiro(ad.sourceID, ad.sourceId)
  if (id) ref.sourceId = String(id)

  const url = primeiro(ad.sourceURL, ad.sourceUrl)
  if (url) ref.sourceUrl = String(url)

  if (ad.ctwaClid) ref.ctwaClid = String(ad.ctwaClid)

  // `title` é o botão do anúncio ("Fale conosco") e `body`, o texto do
  // criativo. O nome da campanha não vem aqui — sai do `sourceId` pela Graph
  // API, em `lib/ads/ad-lookup.ts`.
  if (ad.title) ref.headline = String(ad.title)
  if (ad.body)  ref.body     = String(ad.body)

  if (ad.mediaType !== undefined && ad.mediaType !== null) {
    const n = Number(ad.mediaType)
    ref.mediaType = Number.isFinite(n)
      ? (MIDIA_DO_ANUNCIO[n] ?? String(ad.mediaType))
      : String(ad.mediaType)
  }

  const thumb = primeiro(ad.thumbnailURL, ad.thumbnailUrl)
  if (thumb) ref.thumbnailUrl = String(thumb)

  // A imagem do criativo vem DE GRAÇA no aviso, em base64. É ela que fica
  // guardada, e não a URL acima: aquela expira em quatro dias (o `oe=` é um
  // timestamp), e um selo que some depois de uma semana é pior que um selo sem
  // imagem — ninguém entende por que mudou.
  //
  // Teto de 64 KB por garantia: o medido é ~2,2 KB, mas o campo vem do
  // protocolo e não há contrato sobre o tamanho.
  if (typeof ad.thumbnail === 'string' && ad.thumbnail.length <= 64 * 1024) {
    ref.thumbnailData = ad.thumbnail
  }

  // `sourceApp` diz a plataforma de graça ("instagram" | "facebook"), sem
  // precisar adivinhar pela URL — que é o que a inferência fazia, e erra
  // quando o anúncio usa um encurtador (`fb.me`, `ig.me`).
  if (ad.sourceApp) ref.sourceApp = String(ad.sourceApp).toLowerCase()

  // Um `externalAdReply` sem nada dentro é ruído do protocolo, não anúncio.
  return Object.keys(ref).length ? ref : undefined
}

const TIPO_DE_MIDIA: Record<string, MediaKind> = {
  image: 'image', video: 'video', audio: 'audio',
  ptt: 'audio',        // nota de voz
  sticker: 'image',
  document: 'document', file: 'document',
}

/** Baileys usa inteiros para ACK; a uazapi repassa ora número, ora string. */
const STATUS_NUMERICO: Record<number, StatusUpdate['status'] | null> = {
  0: 'failed',
  1: null,          // pending — não é transição que interesse
  2: 'sent',
  3: 'delivered',
  4: 'read',
  5: 'read',        // played
}

const STATUS_TEXTO: Record<string, StatusUpdate['status'] | null> = {
  ERROR: 'failed', FAILED: 'failed',
  PENDING: null,
  SERVER_ACK: 'sent', SENT: 'sent',
  DELIVERY_ACK: 'delivered', DELIVERED: 'delivered',
  READ: 'read', PLAYED: 'read',
}

export class UazapiProvider implements WhatsAppProvider {
  private token: string
  private base:  string

  constructor(config: UazapiConfig) {
    this.token = config.token
    this.base  = (config.baseUrl ?? process.env.UAZAPI_BASE_URL ?? '').replace(/\/$/, '')
  }

  private async chamar(path: string, body?: unknown): Promise<RespostaCrua | null> {
    const res = await fetch(`${this.base}${path}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', token: this.token },
      body:    body ? JSON.stringify(body) : undefined,
    })
    const texto = await res.text()
    let json: RespostaCrua | null = null
    try { json = texto ? JSON.parse(texto) : null } catch { /* não-JSON */ }

    if (!res.ok) {
      throw new Error(`uazapi ${path} ${res.status}: ${json?.error ?? json?.message ?? texto}`)
    }
    return json
  }

  /** O WhatsApp segura o número que abre conversas demais: `/instance/wa_messages_limits`. */
  async podeAbrirConversas(): Promise<boolean | null> {
    try {
      const res = await fetch(`${this.base}/instance/wa_messages_limits`, { headers: { token: this.token }, signal: AbortSignal.timeout(10_000) })
      if (!res.ok) return null
      const { can_send_new_messages: pode } = await res.json() as { can_send_new_messages?: unknown }
      return typeof pode === 'boolean' ? pode : null
    } catch {
      return null
    }
  }

  /** Telefone vai em dígitos; `@lid` vai inteiro, senão a uazapi não resolve. */
  private destino(to: string): string {
    return classificarIdentificador(to) === 'phone' ? to.replace(/\D/g, '') : to
  }

  async send(
    to: string, content: string, options?: SendOptions,
  ): Promise<{ externalId: string }> {
    const corpo: Record<string, unknown> = {
      number: this.destino(to),
      text:   content,
      linkPreview: false,
    }
    // `replyid` aceita tanto o id curto quanto o composto; mandamos o curto,
    // que é o que guardamos em `messages.external_id`.
    if (options?.replyToExternalId) corpo.replyid = options.replyToExternalId

    const data = await this.chamar('/send/text', corpo)
    return { externalId: data?.messageid ? String(data.messageid) : idCurto(data?.id) }
  }

  /**
   * Edita uma mensagem já enviada.
   *
   * O WhatsApp só aceita edição nos primeiros 15 minutos; passando disso a
   * uazapi devolve erro, que sobe como está para quem chamou.
   *
   * ⚠️ A edição GERA UM ID NOVO para a mensagem. Devolvê-lo é o que permite
   * editar de novo e casar os recibos que vierem depois: guardar o id antigo
   * faria a segunda edição bater numa mensagem que não existe mais.
   */
  async editMessage(externalId: string, texto: string): Promise<{ externalId?: string }> {
    const data = await this.chamar('/message/edit', { id: externalId, text: texto })
    const novo = data?.messageid ? String(data.messageid) : idCurto(data?.id)
    return { externalId: novo || undefined }
  }

  /**
   * O contato editou uma mensagem dele.
   *
   * Chega como uma mensagem comum, com id NOVO e `edited` apontando para a
   * original — então, sem este corte, o inbox gravaria uma segunda mensagem com
   * o texto corrigido em vez de atualizar a primeira, e a conversa passaria a
   * mostrar as duas versões como se fossem duas falas.
   */
  parseEdit(payload: unknown): { externalId: string; texto: string } | null {
    const p = payload as EntregaCrua | null
    const raiz = p?.data ?? p
    const m = raiz?.message
    if (!m?.edited) return null

    const texto = primeiroTexto(m.text, m.body, m.caption, m.content)
    if (!texto) return null

    return { externalId: idCurto(m.edited), texto }
  }

  /**
   * Envia arquivo.
   *
   * Um endpoint só, com `type` discriminando — bem melhor que a Z-API, que
   * tinha rota diferente por tipo e ainda pedia a extensão no caminho.
   *
   * `file` vai como URL (link assinado do bucket, 1h) e não base64: um vídeo de
   * 16 MB viraria 21 MB de JSON.
   */
  async sendMedia(to: string, media: OutboundMedia): Promise<{ externalId: string }> {
    const corpo: Record<string, unknown> = {
      number: this.destino(to),
      type:   media.kind,
      file:   media.url,
    }
    // Áudio não tem legenda em lugar nenhum do WhatsApp.
    if (media.kind !== 'audio' && media.caption) corpo.text = media.caption
    if (media.kind === 'document') corpo.docName = media.filename

    const data = await this.chamar('/send/media', corpo)
    return { externalId: data?.messageid ? String(data.messageid) : idCurto(data?.id) }
  }

  /**
   * Baixa mídia recebida.
   *
   * Tenta a URL direta primeiro; se não houver, pede à uazapi. `generate_mp3`
   * não é capricho: nota de voz crua vem em ogg/opus, que o Safari não toca — a
   * bolha mostraria um player travado em 0:00.
   */
  /**
   * Nome do contato pelo `/chat/details`.
   *
   * `name` é o nome consolidado pela uazapi; `wa_name` é o que a pessoa põe no
   * perfil (o pushName) e `wa_contactName` é o da agenda do celular conectado —
   * os dois voltam string vazia quando não existem, e vazio não é nome.
   */
  async fetchDisplayName(externalUserId: string): Promise<string | null> {
    try {
      const data = await this.chamar('/chat/details', { number: this.destino(externalUserId) })
      for (const campo of [data?.name, data?.wa_name, data?.wa_contactName]) {
        if (typeof campo === 'string' && campo.trim()) return campo.trim()
      }
      return null
    } catch {
      return null
    }
  }

  async fetchMedia(media: InboundMedia): Promise<{ bytes: ArrayBuffer; mimeType: string } | null> {
    if (media.url) {
      try {
        const res = await fetch(media.url)
        if (res.ok) {
          return {
            bytes:    await res.arrayBuffer(),
            mimeType: res.headers.get('content-type') ?? media.mimeType ?? 'application/octet-stream',
          }
        }
      } catch { /* cai no download pela API */ }
    }

    if (!media.mediaId) return null

    try {
      const data = await this.chamar('/message/download', {
        id: media.mediaId, return_link: true, generate_mp3: media.kind === 'audio',
      })
      const url = data?.fileURL ?? data?.fileUrl
      if (!url) return null

      const arquivo = await fetch(url)
      if (!arquivo.ok) return null
      return {
        bytes:    await arquivo.arrayBuffer(),
        mimeType: data?.mimetype ?? arquivo.headers.get('content-type') ?? 'application/octet-stream',
      }
    } catch {
      return null
    }
  }

  // -- O histórico (2026-10-13, lib/whatsapp/historico-uazapi.ts) -------------

  /** As conversas individuais, da mais recente para a mais antiga. */
  async buscarConversas(offset: number, limite: number): Promise<{ chats: ChatDoHistorico[]; temMais: boolean; total: number | null }> {
    const r = await this.chamar('/chat/find', {
      wa_isGroup: false, sort: '-wa_lastMsgTimestamp', limit: limite, offset, compact: true,
    }) as unknown as { chats?: ChatDoHistorico[]; pagination?: { hasMore?: boolean; totalRecords?: number } } | null
    const chats = r?.chats ?? []
    const total = r?.pagination?.totalRecords
    return { chats, temMais: r?.pagination?.hasMore ?? chats.length === limite, total: typeof total === 'number' ? total : null }
  }

  /** As mensagens guardadas de uma conversa, da mais recente para a mais antiga. */
  async buscarMensagens(chatid: string, offset: number, limite: number): Promise<{ mensagens: MensagemDoHistorico[]; temMais: boolean }> {
    const r = await this.chamar('/message/find', { chatid, limit: limite, offset }) as unknown as
      { messages?: MensagemDoHistorico[]; pagination?: { hasMore?: boolean } } | null
    const mensagens = r?.messages ?? []
    return { mensagens, temMais: r?.pagination?.hasMore ?? mensagens.length === limite }
  }

  /**
   * O histórico inicial do pareamento já terminou de chegar à instância? Sem
   * rastreamento (pareamento antigo, ou a rota não respondeu), vale "sim": o
   * que está guardado é o que há.
   */
  async historicoInicialPronto(): Promise<boolean> {
    try {
      const res = await fetch(`${this.base}/instance/history-sync/status`, {
        headers: { token: this.token }, signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) return true
      const d = await res.json() as { processingComplete?: boolean; processingStopped?: boolean; progress?: number; diagnosis?: string[] }
      if (d.diagnosis?.includes('no_trace')) return true
      return d.processingComplete === true || d.processingStopped === true || (d.progress ?? 0) >= 100
    } catch {
      return true
    }
  }

  /**
   * Lê uma entrega do webhook.
   *
   * O payload real é PLANO (`{owner, chat, message, token}`), ao contrário do
   * `{event, instance, data}` que a documentação mostra — daí o `p?.data ?? p`.
   */
  parseInbound(payload: unknown): InboundMsg | null {
    const p = payload as EntregaCrua | null
    const raiz = p?.data ?? p
    const m = raiz?.message
    const c = raiz?.chat
    if (!m) return null

    // Eco: mensagem que nós mesmos enviamos volta como webhook, e o app da
    // clínica no celular também. Sem o corte, ela entra como se fosse do cliente
    // e ainda zera o "aguardando resposta".
    if (m.fromMe === true) return null

    // Grupo e lista viram lead no funil com o nome do grupo no lugar do cliente.
    if (m.isGroup === true || ehConversaDeGrupo(m.chatid, c?.phone)) return null

    // `sender_pn` primeiro: é o telefone de verdade, enquanto `sender` pode ser
    // um @lid. Isso faz a conversa nascer com telefone sempre que possível — e
    // de quebra evita ter de enviar para um @lid depois.
    const identidade = montarIdentidade([m.sender_pn, c?.phone, m.chatid, m.sender])
    if (!identidade) return null

    return this.montarMensagem(m, raiz!, identidade, c?.name || m.senderName || m.pushName, true)
  }

  /**
   * A mensagem que SAIU deste número, ao vivo: a resposta dada pelo celular e o
   * eco da que se mandou pela API (Conversas do Sistema, 01/01/2027). O inbox da
   * clínica não a usa (`parseInbound` a descarta). A identidade é a da CONVERSA:
   * o `sender_pn` aqui é o próprio número. Recibo sem conteúdo devolve nulo.
   */
  parseEnviada(payload: unknown): InboundMsg | null {
    const p = payload as EntregaCrua | null
    const raiz = p?.data ?? p
    const m = raiz?.message
    const c = raiz?.chat
    if (!m || m.fromMe !== true || m.edited) return null
    if (m.isGroup === true || ehConversaDeGrupo(m.chatid, c?.phone)) return null
    const identidade = montarIdentidade([m.chatid, c?.phone])
    return identidade && this.montarMensagem(m, raiz!, identidade, c?.name, false)
  }

  /**
   * Uma mensagem do HISTÓRICO que a instância guardou do pareamento
   * (`/message/find`), 2026-10-13. Ao contrário do webhook ao vivo, a enviada
   * pela clínica (`fromMe`) entra — como saída —, e a identidade é sempre a do
   * CLIENTE, tirada da conversa: na enviada, o `sender_pn` é a própria clínica.
   * O anúncio de origem não entra (atribuir agora uma conversa de semanas atrás
   * mexeria na conta das campanhas).
   */
  lerDoHistorico(m: MensagemDoHistorico, chat: ChatDoHistorico): { msg: InboundMsg; daRede: boolean } | null {
    const chatid = String(m.chatid ?? chat.wa_chatid ?? '')
    if (m.isGroup === true || chat.wa_isGroup === true) return null
    if (ehConversaDeGrupo(chatid, chat.wa_chatid, chat.phone)) return null
    if (['@broadcast', '@newsletter'].some(f => chatid.endsWith(f) || (chat.wa_chatid ?? '').endsWith(f))) return null
    // A que não abriu no aparelho vem só com o id e o horário.
    if (String(m.messageType ?? '').toLowerCase() === 'error') return null

    const identidade = montarIdentidade([chat.phone, chat.wa_chatid, m.chatid, chat.wa_chatlid])
    if (!identidade) return null
    const daRede = m.fromMe === true
    const nome = chat.wa_contactName || chat.wa_name || chat.name || (daRede ? undefined : (m.senderName || m.pushName))
    const msg = this.montarMensagem(m, { message: m }, identidade, nome, false)
    return msg ? { msg, daRede } : null
  }

  /** A mensagem no formato da entrada de conversa — o mesmo para o ao vivo e o histórico. */
  private montarMensagem(
    m: MensagemCrua, raiz: EntregaCrua,
    identidade: { externalUserId: string; phone: string | null; aliases: string[] },
    nome: Cru, comAnuncio: boolean,
  ): InboundMsg | null {
    const kind = m.mediaType ? TIPO_DE_MIDIA[String(m.mediaType).toLowerCase()] : undefined
    const original = kind ? conteudoOriginal(m.content) : null
    const media: InboundMedia | undefined = kind
      ? {
          kind,
          url:      m.file ?? m.fileURL ?? m.mediaUrl ?? undefined,
          mediaId:  m.owner && m.messageid ? `${m.owner}:${m.messageid}` : ((m.id ?? undefined) as string | undefined),
          mimeType: m.mimetype ?? undefined,
          fileName: kind === 'document' ? nomeDoArquivo(original?.fileName) : undefined,
        }
      : undefined

    // Figurinha é imagem para efeito de download e de bucket, mas não para a
    // tela: renderizada do tamanho de uma foto, ocupa a conversa inteira. O
    // rótulo preserva a distinção que `media_type` perde ao virar 'image' —
    // não há coluna para isso, e o texto de apoio já viaja junto.
    const ehSticker = String(m.mediaType ?? '').toLowerCase() === 'sticker'

    // ⚠️ `content` é OBJETO em resposta de botão e de lista. Sem filtrar por
    // string, a conversa gravaria "[object Object]".
    const texto = primeiroTexto(m.text, m.body, m.caption, original ? null : m.content)
      ?? (media ? (ehSticker ? '[sticker]' : `[${media.kind}]`) : undefined)
    if (!texto) return null

    // Timestamp vem em segundos ou em milissegundos, dependendo do evento.
    const ts = Number(m.messageTimestamp ?? m.timestamp ?? Date.now())
    const timestamp = new Date(ts > 1e12 ? ts : ts * 1000).toISOString()

    const out: InboundMsg = {
      externalUserId: identidade.externalUserId,
      phone:          identidade.phone,
      aliases:        identidade.aliases,
      content:        texto,
      externalId:     m.messageid ? String(m.messageid) : idCurto(m.id),
      timestamp,
      type:           media ? (media.kind === 'document' ? 'document' : media.kind) : 'text',
      media,
    }

    if (nome) out.displayName = String(nome)

    // Resposta a uma mensagem anterior. Vem no id curto ou composto; guardamos
    // sempre o curto, para casar com o que está em `messages.external_id`.
    const citada = m.quoted ?? m.quotedMsgId ?? m.contextInfo?.stanzaId
    if (citada) out.replyToExternalId = idCurto(citada)

    const anuncio = comAnuncio ? lerAnuncio(m, raiz) : undefined
    if (anuncio) out.referral = anuncio

    return out
  }

  /**
   * Lê um recibo de entrega.
   *
   * Chega em três formas, porque a uazapi repassa o evento do Baileys quase
   * cru: objeto de mensagem com `status`, array `[{key, update}]` nativo, ou
   * par `messageid` + código.
   */
  parseStatus(payload: unknown): StatusUpdate | null {
    const p = payload as EntregaCrua | AtualizacaoCrua[] | null
    const raiz = Array.isArray(p) ? p : (p?.data ?? p)

    // Forma 2: array nativo do Baileys.
    const doArray: AtualizacaoCrua | null | undefined =
      Array.isArray(raiz) ? raiz[0] : Array.isArray(raiz?.messages) ? raiz?.messages?.[0] : null
    if (doArray?.key?.id && doArray?.update?.status !== undefined) {
      const st = STATUS_NUMERICO[Number(doArray.update.status)]
      return st ? { externalId: idCurto(doArray.key.id), status: st } : null
    }

    // Formas 1 e 3: campo de status no objeto de mensagem.
    const m = ((Array.isArray(raiz) ? undefined : raiz?.message) ?? raiz) as MensagemCrua | null
    const bruto = m?.status ?? m?.ack ?? m?.messageStatus
    if (bruto === undefined || bruto === null) return null

    const id = m?.messageid ?? m?.id ?? m?.key?.id
    if (!id) return null

    const st = typeof bruto === 'number'
      ? STATUS_NUMERICO[bruto]
      : STATUS_TEXTO[String(bruto).toUpperCase()]

    return st ? { externalId: idCurto(id), status: st } : null
  }

  async testConnection(): Promise<{ ok: boolean; detail?: string }> {
    try {
      const res = await fetch(`${this.base}/instance/status`, {
        headers: { token: this.token },
      })
      if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` }
      const data = await res.json() as RespostaCrua | null

      const conectado = data?.status?.connected === true && data?.status?.loggedIn !== false
      return {
        ok: conectado,
        detail: data?.status?.jid ?? data?.instance?.status ?? undefined,
      }
    } catch (err) {
      return { ok: false, detail: (err as { message?: string } | null)?.message }
    }
  }
}

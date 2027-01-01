import http from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Uma uazapi de mentira, em `127.0.0.1`, para o envio de mensagem rodar de
 * ponta a ponta sem falar com ninguém.
 *
 * O E2E roda contra o banco da produção. Uma caixa `[e2e]` com `baseUrl`
 * apontando para cá faz o app executar o caminho de saída inteiro — escolher a
 * caixa, gravar `sending`, chamar o provedor, registrar o id devolvido — e o
 * teste lê exatamente o que teria saído. Antes, a caixa de teste apontava para
 * `https://e2e.invalido`: o envio sempre falhava na rede, e o caminho de
 * SUCESSO nunca era exercitado.
 *
 * - `modo = 'ok'`: responde como a uazapi, com um `messageid` novo por chamada.
 * - `modo = 'erro'`: responde 500, como um provedor fora do ar.
 * - Qualquer outro caminho (o `/chat/details` que o webhook consulta, por
 *   exemplo) responde `{}` e fica registrado também.
 *
 * O CICLO DA INSTÂNCIA (a conexão gerenciada, `lib/whatsapp/uazapi-admin.ts`):
 * `/instance/init` devolve um token novo; `/instance/status` diz "conectada"
 * para os tokens em `conectadas` e devolve um QR para os outros;
 * `/instance/connect` devolve o QR. O build sobe com `UAZAPI_BASE_URL` na
 * porta fixa `PORTA_DA_UAZAPI_FALSA` (playwright.build.config.ts) — criar uma
 * instância de verdade é COBRADO, e o E2E nunca deve falar com a uazapi real.
 *
 * O HISTÓRICO (2026-10-13): `historico` diz o que a instância "guardou" do
 * pareamento — `/chat/find` e `/message/find` paginam por `offset`/`limit`
 * como a real (mensagens da mais recente para a mais antiga), e
 * `/instance/history-sync/status` devolve `historico.status`.
 */

/** A porta fixa da uazapi falsa que o build conhece pelo ambiente. */
export const PORTA_DA_UAZAPI_FALSA = 3197

/** Um PNG de 1×1: o bastante para a tela desenhar "o QR". */
export const QR_FALSO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

export interface ChamadaRecebida {
  caminho: string
  token:   string | null
  corpo:   Record<string, unknown>
  em:      number
}

export interface UazapiFalsa {
  url: string
  chamadas: ChamadaRecebida[]
  modo: 'ok' | 'erro'
  /** Os próximos `/send/*` respondem esta recusa; `null` volta ao normal. */
  recusa: { status: number; error: string; /** A página do proxy, no lugar do JSON. */ html?: string } | null
  /** O status com que o `DELETE /instance` recusa (401: a instância não existe mais); `null` aceita. */
  recusaAoRemover: number | null
  /** O nome que `/chat/details` devolve, por número. */
  nomes: Map<string, string>
  /** O `messageid` do próximo envio aceito; depois dele, volta a ser um novo por chamada. */
  proximoId: string | null
  /** O que `/instance/wa_messages_limits` diz, por token da instância. */
  limites: Map<string, Record<string, unknown>>
  /** Token da instância → o número pareado. Fora daqui, a instância espera o QR. */
  conectadas: Map<string, { jid: string; nome: string }>
  /** O que a instância guardou do pareamento (o histórico). */
  historico: {
    status?:   Record<string, unknown>
    chats:     Record<string, unknown>[]
    mensagens: Record<string, Record<string, unknown>[]>
  }
  /** As chamadas para um caminho, na ordem em que chegaram. */
  para(caminho: string): ChamadaRecebida[]
  fechar(): Promise<void>
}

export async function subirUazapiFalsa(porta = 0): Promise<UazapiFalsa> {
  let contador = 0
  const estado: UazapiFalsa = {
    url: '',
    chamadas: [],
    modo: 'ok',
    recusa: null,
    recusaAoRemover: null,
    nomes: new Map(),
    proximoId: null,
    limites: new Map(),
    conectadas: new Map(),
    historico: { chats: [], mensagens: {} },
    para: caminho => estado.chamadas.filter(c => c.caminho === caminho),
    fechar: () => new Promise(resolve => servidor.close(() => resolve())),
  }

  const servidor = http.createServer((req, res) => {
    let bruto = ''
    req.on('data', parte => { bruto += parte })
    req.on('end', () => {
      let corpo: Record<string, unknown> = {}
      try { corpo = bruto ? JSON.parse(bruto) : {} } catch { /* não-JSON */ }
      const caminho = (req.url ?? '').split('?')[0]!
      estado.chamadas.push({ caminho, token: (req.headers['token'] as string | undefined) ?? null, corpo, em: Date.now() })

      const responder = (status: number, json: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(json))
      }
      const token = (req.headers['token'] as string | undefined) ?? ''
      if (caminho === '/instance/init') {
        const novo = `falsa-instancia-${++contador}`
        return responder(200, { token: novo, instance: { id: novo, name: String(corpo.name ?? novo), token: novo } })
      }
      if (caminho === '/instance/status') {
        const par = estado.conectadas.get(token)
        return responder(200, par
          ? { status: { connected: true, loggedIn: true, jid: par.jid }, instance: { profileName: par.nome } }
          : { status: { connected: false, loggedIn: false }, instance: { qrcode: QR_FALSO } })
      }
      if (caminho === '/instance/connect') return responder(200, { instance: { qrcode: QR_FALSO } })

      // O histórico: a página pedida (offset/limit) e se há mais.
      const pagina = <T,>(lista: T[]) => {
        const offset = Number(corpo.offset ?? 0), limit = Number(corpo.limit ?? 100)
        const fatia = lista.slice(offset, offset + limit)
        return { fatia, pagination: { limit, offset, totalRecords: lista.length, hasMore: offset + limit < lista.length, nextOffset: offset + fatia.length } }
      }
      if (caminho === '/instance/history-sync/status') return responder(200, estado.historico.status ?? { diagnosis: ['no_trace'] })
      if (caminho === '/chat/find') {
        const { fatia, pagination } = pagina(estado.historico.chats)
        return responder(200, { chats: fatia, pagination })
      }
      if (caminho === '/message/find') {
        const { fatia, pagination } = pagina(estado.historico.mensagens[String(corpo.chatid ?? '')] ?? [])
        return responder(200, { messages: fatia, pagination })
      }

      if (caminho === '/instance/wa_messages_limits') return responder(200, estado.limites.get(token) ?? { can_send_new_messages: true })

      if (caminho === '/instance' && req.method === 'DELETE' && estado.recusaAoRemover) return responder(estado.recusaAoRemover, { error: 'recusada (uazapi falsa)' })
      if (caminho === '/chat/details') return responder(200, { name: '', wa_name: estado.nomes.get(String(corpo.number ?? '')) ?? '', wa_contactName: '' })

      const enviando = caminho.startsWith('/send/') || caminho === '/message/edit'
      if (enviando && estado.modo === 'erro') return responder(500, { error: 'fora do ar (uazapi falsa)' })
      if (enviando && estado.recusa?.html) { res.writeHead(estado.recusa.status, { 'content-type': 'text/html' }); return res.end(estado.recusa.html) }
      if (enviando && estado.recusa) return responder(estado.recusa.status, { error: estado.recusa.error })
      if (enviando) {
        const id = estado.proximoId ?? `falsa-${++contador}`
        estado.proximoId = null
        return responder(200, { messageid: id })
      }
      responder(200, {})
    })
  })

  await new Promise<void>(resolve => servidor.listen(porta, '127.0.0.1', () => resolve()))
  estado.url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  return estado
}

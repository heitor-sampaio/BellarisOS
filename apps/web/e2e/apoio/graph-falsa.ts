import http from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Uma Graph API da Meta de mentira, em `127.0.0.1` — a irmã de
 * `uazapi-falsa.ts` para o provedor OFICIAL e para a API de Conversões.
 *
 * A caixa oficial `[e2e]` (`config.graphBase`) e a integração de anúncios da
 * rede de teste (`config.graphBase`) apontam para cá; o app faz o envio inteiro
 * e o teste lê o que teria ido para a Meta. `graphBase` não é gravável pela tela
 * (fica fora das listas de chaves): só o teste o põe, direto no banco.
 *
 *  - POST `…/messages` → `{ messages: [{ id: 'wamid.falsa-N' }] }` (ou o 400
 *    de `falharMensagens`, no formato em que a Meta recusa: `{ error: {…} }`)
 *  - POST `…/events`   → `{ events_received: 1 }`
 *  - GET que termina num sufixo de `responder` → o corpo registrado
 *  - qualquer outro    → `{}`
 */

export interface ChamadaAGraph {
  metodo: string; caminho: string; corpo: Record<string, unknown>
  /** O token do `Authorization: Bearer`, quando veio (qual credencial falou com a Meta). */
  token?: string | null
  /** Os parâmetros do endereço (num POST; num GET eles já são o corpo). */
  busca?: Record<string, string>
}

export interface GraphFalsa {
  url: string
  chamadas: ChamadaAGraph[]
  terminadasEm(sufixo: string): ChamadaAGraph[]
  /** Resposta de um GET cujo caminho termina em `sufixo` (contas, pixels, campanhas). */
  responder(sufixo: string, corpo: unknown): void
  /** O mesmo para um POST (`/uploads`, `/media`). */
  responderPost(sufixo: string, corpo: unknown): void
  /** Os próximos POST `…/messages` respondem 400 com este erro; `null` volta ao normal. */
  falharMensagens(erro: { code: number; message: string } | null): void
  /** Os POST cujo caminho termina em `sufixo` (`/register`, `/subscribed_apps`) respondem 400 com este erro; `null` volta ao normal. */
  falharPost(sufixo: string, erro: { code: number; message: string } | null): void
  /** Os GET cujo caminho termina em `sufixo` (e que pedem `campo`, se dado) falham assim; `null` volta ao normal. */
  falharGet(sufixo: string, erro: { status: number; code?: number } | null, campo?: string): void
  fechar(): Promise<void>
}

export async function subirGraphFalsa(porta = 0): Promise<GraphFalsa> {
  let contador = 0
  const respostas = new Map<string, unknown>()
  const respostasDePost = new Map<string, unknown>()
  let falha: { code: number; message: string } | null = null
  const falhasDePost = new Map<string, { code: number; message: string }>()
  const falhasDeGet = new Map<string, { sufixo: string; campo?: string; status: number; code?: number }>()
  const estado: GraphFalsa = {
    url: '',
    chamadas: [],
    terminadasEm: sufixo => estado.chamadas.filter(c => c.caminho.endsWith(sufixo)),
    responder: (sufixo, corpo) => { respostas.set(sufixo, corpo) },
    responderPost: (sufixo, corpo) => { respostasDePost.set(sufixo, corpo) },
    falharMensagens: erro => { falha = erro },
    falharPost: (sufixo, erro) => { if (erro) falhasDePost.set(sufixo, erro); else falhasDePost.delete(sufixo) },
    falharGet: (sufixo, erro, campo) => { const k = `${sufixo} ${campo ?? ''}`; if (erro) falhasDeGet.set(k, { sufixo, campo, ...erro }); else falhasDeGet.delete(k) },
    fechar: () => new Promise(resolve => servidor.close(() => resolve())),
  }
  const servidor = http.createServer((req, res) => {
    let bruto = ''
    req.on('data', parte => { bruto += parte })
    req.on('end', () => {
      let corpo: Record<string, unknown> = {}
      try { corpo = bruto ? JSON.parse(bruto) : {} } catch { /* não-JSON */ }
      const caminho = (req.url ?? '').split('?')[0]!
      // Num GET, os parâmetros (o token, por exemplo) contam como o corpo.
      if (req.method === 'GET') corpo = Object.fromEntries(new URL(req.url ?? '/', 'http://x').searchParams)
      const token = String(req.headers.authorization ?? '').replace(/^Bearer /, '') || null
      estado.chamadas.push({ metodo: req.method ?? '', caminho, corpo, token, busca: Object.fromEntries(new URL(req.url ?? '/', 'http://x').searchParams) })
      if (falha && req.method === 'POST' && caminho.endsWith('/messages')) {
        res.writeHead(400, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ error: { ...falha, type: 'OAuthException', fbtrace_id: 'e2e' } }))
      }
      const recusa = req.method === 'POST' ? [...falhasDePost.entries()].find(([s]) => caminho.endsWith(s)) : undefined
      if (recusa) {
        res.writeHead(400, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ error: { ...recusa[1], type: 'OAuthException', fbtrace_id: 'e2e' } }))
      }
      const negado = req.method === 'GET' ? [...falhasDeGet.values()].find(f => caminho.endsWith(f.sufixo) && (!f.campo || String(corpo.fields ?? '').includes(f.campo))) : undefined
      if (negado) {
        res.writeHead(negado.status, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ error: { message: 'x', type: 'OAuthException', ...(negado.code ? { code: negado.code } : {}), fbtrace_id: 'e2e' } }))
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      if (req.method === 'GET') {
        // O sufixo mais longo vence: `/act_1/adspixels` antes de `/act_1`.
        const achado = [...respostas.keys()].sort((a, b) => b.length - a.length).find(s => caminho.endsWith(s))
        if (achado) return res.end(JSON.stringify(respostas.get(achado)))
      }
      const doPost = req.method === 'POST' ? [...respostasDePost.keys()].find(s => caminho.endsWith(s)) : undefined
      if (doPost) return res.end(JSON.stringify(respostasDePost.get(doPost)))
      if (req.method === 'POST' && caminho.endsWith('/messages')) return res.end(JSON.stringify({ messages: [{ id: `wamid.falsa-${++contador}` }] }))
      if (req.method === 'POST' && caminho.endsWith('/events')) return res.end(JSON.stringify({ events_received: 1 }))
      res.end('{}')
    })
  })
  await new Promise<void>(resolve => servidor.listen(porta, '127.0.0.1', () => resolve()))
  estado.url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  return estado
}

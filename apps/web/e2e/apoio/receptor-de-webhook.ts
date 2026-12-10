import http from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Um receptor de webhook de mentira em `127.0.0.1` (a irmã de `asaas-falso.ts`):
 * o teste cadastra a URL dele num webhook do sistema e lê o que chegou.
 * `status` é o que ele responde (padrão 200) e `atrasoMs`, quanto demora para
 * responder (o receptor lento).
 */
export interface ReceptorDeWebhook {
  url: string
  recebidos: { corpo: unknown; tipo: string | null }[]
  status: number
  atrasoMs: number
  fechar(): Promise<void>
}

export async function subirReceptor(): Promise<ReceptorDeWebhook> {
  const estado: ReceptorDeWebhook = {
    url: '', recebidos: [], status: 200, atrasoMs: 0,
    fechar: () => new Promise(resolve => { servidor.closeAllConnections(); servidor.close(() => resolve()) }),
  }
  const servidor = http.createServer((req, res) => {
    let bruto = ''
    req.on('data', p => { bruto += p })
    req.on('end', () => {
      let corpo: unknown = bruto
      try { corpo = JSON.parse(bruto) } catch { /* não-JSON: fica o texto */ }
      estado.recebidos.push({ corpo, tipo: (req.headers['content-type'] as string | undefined) ?? null })
      setTimeout(() => {
        if (res.destroyed) return
        res.writeHead(estado.status, { 'content-type': 'application/json' })
        res.end('{}')
      }, estado.atrasoMs)
    })
  })
  await new Promise<void>(resolve => servidor.listen(0, '127.0.0.1', () => resolve()))
  estado.url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/hook`
  return estado
}

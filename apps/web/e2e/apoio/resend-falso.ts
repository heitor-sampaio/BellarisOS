import http from 'node:http'

/**
 * Um RESEND de mentira em `127.0.0.1`: o servidor do build sobe com
 * `RESEND_BASE_URL_TESTE` apontando para cá (playwright.build.config.ts, porta
 * fixa), À FORÇA. Nenhum teste fala com o Resend real.
 *
 * `POST /emails` guarda o e-mail; `falhas` faz o endereço receber 500. Sem ele
 * de pé, o cadastro dos outros specs falha o envio e segue, como em produção.
 */
export const PORTA_DO_RESEND_FALSO = 3195

export interface EmailMandado { para: string; assunto: string; html: string; cabecalhos: Record<string, string>; chave: string | undefined }
export interface ResendFalso { emails: EmailMandado[]; falhas: Set<string>; fechar(): Promise<void> }

export async function subirResendFalso(): Promise<ResendFalso> {
  const emails: EmailMandado[] = [], falhas = new Set<string>()
  const servidor = http.createServer((req, res) => {
    let bruto = ''
    req.on('data', p => { bruto += p })
    req.on('end', () => {
      const c = JSON.parse(bruto || '{}') as { to: string[]; subject: string; html: string; headers: Record<string, string> }
      const para = c.to?.[0] ?? ''
      const falha = falhas.has(para)
      if (!falha) emails.push({ para, assunto: c.subject, html: c.html, cabecalhos: c.headers, chave: req.headers['idempotency-key'] as string | undefined })
      res.writeHead(falha ? 500 : 200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(falha ? { name: 'application_error', message: 'fora do ar' } : { id: `falso-${emails.length}` }))
    })
  })
  await new Promise<void>((ok, erro) => { servidor.once('error', erro); servidor.listen(PORTA_DO_RESEND_FALSO, '127.0.0.1', ok) })
  return { emails, falhas, fechar: () => new Promise(ok => servidor.close(() => ok())) }
}

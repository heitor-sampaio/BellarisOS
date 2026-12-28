import 'server-only'

/** O contato com o Resend, só aqui. Os e-mails de acesso saem pelo Auth do Supabase, na mesma conta. */
/** "esses emails sao do tipo nao responda" (o Heitor, 27/12/2026). */
const REMETENTE = 'BellarisOS <nao-responda@bellarisos.com>'

type Mensagem = {
  para: string; assunto: string; html: string; texto: string
  /** O link que cancela com um pedido só (`List-Unsubscribe`, RFC 8058). */
  cancelar: string
  /** A mesma nas tentativas do mesmo e-mail: o Resend não manda de novo por 24 horas. */
  chave: string
}
export type Envio = { ok: true } | { ok: false; definitivo: boolean; erro: string }

/** O falso dos testes só vale nesta máquina. */
function endereco(): string {
  const falso = process.env.RESEND_BASE_URL_TESTE
  return falso?.startsWith('http://127.0.0.1:') ? falso : 'https://api.resend.com'
}

/**
 * As redes de simulação e as do E2E têm e-mail `.invalid`, que não existe: o
 * Resend de verdade nunca as recebe, e o falso só recebe a elas (o E2E pode
 * rodar no banco da produção, e marcaria a clínica como atendida).
 */
export const podeReceber = (email: string) =>
  /\.invalid$/i.test(email) === (endereco() !== 'https://api.resend.com')

export async function enviarPeloResend(m: Mensagem): Promise<Envio> {
  try {
    const r = await fetch(`${endereco()}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': m.chave },
      body: JSON.stringify({
        from: REMETENTE, to: [m.para], subject: m.assunto, html: m.html, text: m.texto,
        headers: { 'List-Unsubscribe': `<${m.cancelar}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (r.ok) return { ok: true }
    const corpo = await r.json().catch(() => ({})) as { name?: string; message?: string }
    // A chave já valeu nas últimas 24 horas com outro texto (a rede criou a unidade entre as tentativas): já saiu.
    if (r.status === 409 && corpo.name === 'invalid_idempotent_request') return { ok: true }
    // Só o endereço de quem recebe é culpa dele; remetente ou chave errados são nossos, e se tenta de novo.
    const definitivo = r.status >= 400 && r.status < 500 && /invalid [`'"]?to[`'"]? field/i.test(corpo.message ?? '')
    return { ok: false, definitivo, erro: `${r.status} ${corpo.name ?? ''} ${corpo.message ?? ''}`.trim().slice(0, 300) }
  } catch (e) {
    return { ok: false, definitivo: false, erro: (e instanceof Error ? e.message : String(e)).slice(0, 300) }
  }
}

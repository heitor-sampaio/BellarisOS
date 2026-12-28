import { NextResponse, type NextRequest } from 'next/server'
import { segredoInternoConfere } from '@estetica-os/nucleo/lib/interno'
import { validarTexto } from '@estetica-os/nucleo/lib/emails-do-teste/textos'
import { enviarProva } from '@/lib/emails-do-teste/enviar'
import { mensagemDoErro } from '@/lib/db'

/**
 * O "Enviar um teste para mim" da aba E-mails do Sistema: a chave do Resend mora
 * neste app. Pública no proxy: se defende pelo segredo entre os apps
 * (`INTERNO_SECRET`), como `/api/interno/expirar`.
 */
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!segredoInternoConfere(req.headers.get('authorization'))) return NextResponse.json({ error: 'Sem acesso.' }, { status: 401 })
  const c = await req.json().catch(() => null) as Record<string, unknown> | null
  const numero = Number(c?.numero)
  const texto = validarTexto(numero, c?.texto)
  if (!texto.ok) return NextResponse.json({ error: texto.error }, { status: 400 })
  if (typeof c?.para !== 'string' || typeof c.nome !== 'string' || typeof c.authId !== 'string') return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  try {
    const erro = await enviarProva({ numero, para: c.para, nome: c.nome, authId: c.authId, temUnidade: c.temUnidade === true, texto: texto.texto })
    return NextResponse.json(erro ? { error: erro } : { ok: true })
  } catch (e) {
    console.error('[interno/email-do-teste]', mensagemDoErro(e))
    return NextResponse.json({ error: 'Não deu para enviar o teste.' }, { status: 502 })
  }
}

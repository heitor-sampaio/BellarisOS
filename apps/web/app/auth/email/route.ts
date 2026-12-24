import { NextResponse, type NextRequest } from 'next/server'
import { confirmarPeloToken } from '@/lib/cadastro/email-a-confirmar'
import { lerClaims } from '@/lib/plataforma/contexto'
import { comAviso } from '@/lib/aviso-da-url'
import { urlPublica } from '@/lib/origem'

/**
 * A volta do link que confirma o e-mail (o Heitor, 2026-12-23). Pública no
 * proxy: o link se abre também no celular, sem sessão. Não abre sessão
 * nenhuma; o que decide é o token assinado pelo servidor.
 */
export async function GET(req: NextRequest) {
  const authId = await confirmarPeloToken(req.nextUrl.searchParams.get('t') ?? '').catch(e => {
    console.error('[auth/email]', e)
    return null
  })
  const minha = authId ? (await lerClaims())?.sub === authId : !!(await lerClaims())
  if (minha) {
    return NextResponse.redirect(urlPublica(req, comAviso('/admin/settings?tab=assinatura', authId ? 'email-confirmado' : 'email-link-invalido')))
  }
  return NextResponse.redirect(urlPublica(req, `/login?acesso=${authId ? 'email-confirmado' : 'email-link-invalido'}`))
}

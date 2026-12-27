import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar } from '@/lib/db'
import { lerTokenDeSaida } from '@/lib/emails-do-teste/saida'
import { urlPublica } from '@/lib/origem'

/**
 * Sair da lista dos e-mails do teste. Sem sessão: quem prova é o código
 * assinado do link. Só o POST tira (o botão da página e o "cancelar inscrição"
 * do programa de e-mail, RFC 8058): antivírus abre link sozinho.
 */
const pagina = (req: NextRequest) =>
  urlPublica(req, `/emails/sair?t=${encodeURIComponent(new URL(req.url).searchParams.get('t') ?? '')}`)

export function GET(req: NextRequest) {
  return NextResponse.redirect(pagina(req))
}

export async function POST(req: NextRequest) {
  const authId = lerTokenDeSaida(new URL(req.url).searchParams.get('t'))
  if (!authId) return NextResponse.json({ error: 'Link inválido.' }, { status: 400 })
  await gravar(createAdminClient().from('platform_emails_saidas')
    .upsert({ auth_id: authId }, { onConflict: 'auth_id', ignoreDuplicates: true }), 'sair dos e-mails do teste')
  const pedido = await req.text().catch(() => '')
  return pedido.includes('One-Click') ? NextResponse.json({ ok: true }) : NextResponse.redirect(pagina(req), 303)
}

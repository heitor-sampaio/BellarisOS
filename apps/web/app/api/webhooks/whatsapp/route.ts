import { after, type NextRequest, NextResponse } from 'next/server'
import { OfficialAPIProvider } from '@/lib/whatsapp/official'
import { getNumeroPorPhoneNumberId, getNumerosOficiaisDaConta } from '@/lib/whatsapp/factory'
import { resolveConversation, insertInboundMessage, updateMessageStatus } from '@/lib/inbox/resolve-conversation'
import { tratarPreferenciasDaMeta } from '@/lib/campanhas/depois'
import type { OfficialConfig } from '@/lib/whatsapp/types'
import { ler } from '@/lib/db'
import { decifrarSegredos } from '@/lib/integracoes/cofre'
import { contasAvisadas } from '@/lib/whatsapp/avisos-de-conta'
import { conferirSaudeSemParar } from '@/lib/whatsapp/saude'
import { mudancasDaCoexistencia, tratarCoexistencia } from '@/lib/whatsapp/coexistencia'

// -- GET: Meta webhook subscription verification ------------------------------
export async function GET(req: NextRequest) {
  const url = new URL(req.url)

  // O webhook do APP do BellarisOS (Tech Provider): um só para todas as redes,
  // configurado no painel da Meta com o `META_VERIFY_TOKEN` — o mesmo do
  // `/api/webhooks/meta`. Os tokens por caixa, abaixo, são das caixas que
  // ligam um app próprio da clínica.
  const doApp = process.env.META_VERIFY_TOKEN
  if (doApp
    && url.searchParams.get('hub.mode') === 'subscribe'
    && url.searchParams.get('hub.verify_token') === doApp
    && url.searchParams.get('hub.challenge')) {
    return new Response(url.searchParams.get('hub.challenge'), { status: 200 })
  }

  // No handshake não há de onde saber a caixa: a Meta só manda o `verifyToken`,
  // e é justamente compará-lo que identifica quem está sendo verificado. Daí a
  // varredura.
  //
  // ⚠️ Sem filtro `is_active`, e isto é deliberado: o handshake acontece DURANTE
  // a configuração, antes de a linha entrar no ar. Filtrar aqui faria a
  // verificação falhar exatamente na primeira vez, que é a única que importa.
  const { createAdminClient } = await import('@/lib/supabase/admin')
  const admin = createAdminClient()

  const linhas = await ler(admin
    .from('whatsapp_numbers')
    .select('config')
    .eq('provider', 'official'), 'carregar as caixas de WhatsApp')

  for (const row of (linhas ?? [])) {
    // O verifyToken vem CIFRADO do banco (lib/integracoes/cofre.ts). A caixa
    // que não decifra (outra chave) é pulada: não derruba a verificação das outras.
    let segredos: Record<string, unknown>
    try { segredos = decifrarSegredos(row.config as Record<string, unknown>) } catch (e) {
      console.error('[webhook/whatsapp] caixa sem decifrar:', e instanceof Error ? e.message : e)
      continue
    }
    const config = { ...segredos, provider: 'official' } as OfficialConfig
    const provider = new OfficialAPIProvider(config)
    const challenge = provider.handleChallenge(url)
    if (challenge) return new Response(challenge, { status: 200 })
  }

  return new Response('Forbidden', { status: 403 })
}

/**
 * O aviso da Meta sobre a conta (restrição, revisão, qualidade, limite). Vem sem o número: acha os da
 * conta e confere a assinatura com o segredo deles. O conteúdo não decide nada, só manda ler de novo.
 */
async function avisoDeConta(contas: string[], corpo: string, assinatura: string | null) {
  const numeros = (await Promise.all(contas.map(getNumerosOficiaisDaConta))).flat()
  if (!numeros.length) {
    console.warn('[webhook/whatsapp] aviso de conta sem número oficial:', contas.join(', '))
    return NextResponse.json({ ok: true })
  }
  const conferidos = numeros.filter(n => new OfficialAPIProvider(n.config as OfficialConfig).verifySignature(corpo, assinatura))
  if (!conferidos.length) return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  after(() => Promise.all(conferidos.map(n => conferirSaudeSemParar(n.id))))
  return NextResponse.json({ ok: true })
}

// -- POST: Receive messages + status updates -----------------------------------
export async function POST(req: NextRequest) {
  let rawText: string
  let body: unknown

  try {
    rawText = await req.text()
    body    = JSON.parse(rawText)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const p = body as {
    entry?: { changes?: { value?: { metadata?: { phone_number_id?: string } } }[] }[]
  } | null

  // Extract phoneNumberId from payload to identify tenant
  const phoneNumberId = p?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id
  if (!phoneNumberId) {
    const contas = contasAvisadas(body)
    return contas.length ? avisoDeConta(contas, rawText, req.headers.get('x-hub-signature-256')) : NextResponse.json({ ok: true })
  }

  // A CAIXA que recebeu, não "a config da rede".
  //
  // Antes isto devolvia só o tenant e o número era descartado: recarregava-se a
  // config oficial ativa da rede e era com o `appSecret` DELA que a assinatura
  // era conferida. Com um número só dava na mesma; com dois apps na Meta, toda
  // entrega do segundo cairia em 401 — e o log diria "assinatura inválida", que
  // é a pista errada.
  const numero = await getNumeroPorPhoneNumberId(phoneNumberId)
  if (!numero || numero.provider !== 'official') {
    // 200 de propósito (a Meta reenviaria sem parar), mas NÃO calado (F7c,
    // 2026-11-02): é a primeira pista do "conectei e nenhuma mensagem chega"
    // — a Meta entregando o número antigo, ou um que saiu do sistema.
    console.warn('[webhook/whatsapp] entrega descartada: phone_number_id sem caixa da API oficial:', phoneNumberId,
      numero ? `(é de uma caixa ${numero.provider})` : '')
    return NextResponse.json({ ok: true })
  }

  const tenantId = numero.tenantId
  const provider = new OfficialAPIProvider(numero.config as OfficialConfig)

  // Validate HMAC signature — com o segredo DESTA caixa.
  const signature = req.headers.get('x-hub-signature-256')
  if (!provider.verifySignature(rawText, signature)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const caixa = { id: numero.id, channel: 'whatsapp' as const, provider: numero.provider }

  // Coexistência: o que a clínica mandou pelo celular, o histórico e a agenda
  // do aplicativo (lib/whatsapp/coexistencia.ts). Formatos próprios, que o
  // parse de mensagem recebida não conhece.
  const coexistencia = mudancasDaCoexistencia(body)
  if (coexistencia.length) {
    await tratarCoexistencia(tenantId, caixa, provider, coexistencia)
    return NextResponse.json({ ok: true })
  }

  const preferencias = provider.parsePreferencias(body)
  if (preferencias) {
    await tratarPreferenciasDaMeta(tenantId, preferencias)
    return NextResponse.json({ ok: true })
  }

  // Status update
  const statusUpdate = provider.parseStatus(body)
  if (statusUpdate) {
    // Com o que a Meta cobrou e o motivo da falha, quando vierem.
    await updateMessageStatus(tenantId, statusUpdate.externalId, statusUpdate.status, statusUpdate)
    return NextResponse.json({ ok: true })
  }

  // Inbound message
  const inbound = provider.parseInbound(body)
  if (!inbound) return NextResponse.json({ ok: true })

  const result = await resolveConversation(
    tenantId, inbound, 'whatsapp',
    { id: numero.id, channel: 'whatsapp', provider: numero.provider },
    provider,
  )
  if (!result) return NextResponse.json({ ok: true })

  // O provedor vai junto: é ele que sabe autenticar o download da mídia.
  await insertInboundMessage(
    result.conversationId, tenantId, inbound, 'whatsapp', provider,
    { id: numero.id, channel: 'whatsapp', provider: numero.provider },
  )

  return NextResponse.json({ ok: true })
}

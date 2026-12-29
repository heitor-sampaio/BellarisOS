import { NextResponse, type NextRequest } from 'next/server'
import { FUNCIONALIDADES_DE_USO } from '@estetica-os/nucleo/lib/uso/catalogo'
import { getTenantContext } from '@/lib/auth'
import { origemConfere } from '@/lib/origem-confere'
import { registrarUso } from '@/lib/uso/registrar'

/**
 * A pessoa da equipe abriu uma funcionalidade (`components/shared/registro-de-uso.tsx`).
 * Só a chave do catálogo chega aqui, nunca o endereço. Defende-se sozinha: a
 * origem é o próprio app (403), há sessão da equipe (401/403), e a de suporte
 * responde sem anotar (não é a rede usando).
 */
export const dynamic = 'force-dynamic'

const CHAVES = new Set(FUNCIONALIDADES_DE_USO.map(f => f.chave))
const resposta = (status: number) => new NextResponse(null, { status })

export async function POST(req: NextRequest) {
  if (!origemConfere(req)) return resposta(403)
  const ctx = await getTenantContext().catch(() => null)
  if (!ctx) return resposta(401)
  if (ctx.isClient || !ctx.tenantId || !ctx.internalUserId) return resposta(403)
  const corpo = await req.json().catch(() => null) as { chave?: unknown } | null
  if (typeof corpo?.chave !== 'string' || !CHAVES.has(corpo.chave)) return resposta(400)
  if (!ctx.suporte) await registrarUso(ctx.tenantId, ctx.internalUserId, corpo.chave)
  return resposta(204)
}

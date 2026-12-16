import { NextRequest, NextResponse } from 'next/server'
import { getTenantContext } from '@/lib/auth'
import { encerrarEdicaoDoPlano } from '@/actions/treatment-plans'
import { origemConfere } from '@/lib/origem-confere'

/**
 * O editor do plano saiu junto com a PÁGINA (outro endereço, recarregar, fechar
 * a aba): o navegador não espera uma action nessa hora, só o `sendBeacon`
 * (`useEncerrarAoDeixarAPagina`). Faz o mesmo que sair do editor: os documentos
 * do plano acompanham o que ficou gravado (DE-07 e DE-09 de Documentos). A trava
 * é a da action (o Atendimento em Gerenciar na unidade do plano).
 */

export const dynamic = 'force-dynamic'

const recusa = (status: number, error: string) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  if (!origemConfere(req)) return recusa(403, 'Pedido de outra origem.')
  try {
    const ctx = await getTenantContext()
    if (ctx.isClient || !ctx.tenantId) return recusa(403, 'Sem acesso.')
  } catch {
    return recusa(401, 'Não autenticado.')
  }
  const corpo = await req.json().catch(() => null) as { planos?: unknown } | null
  const planos = Array.isArray(corpo?.planos) ? corpo.planos.filter((p): p is string => typeof p === 'string').slice(0, 10) : []
  if (!planos.length) return recusa(400, 'Pedido inválido.')
  const erros: string[] = []
  for (const id of planos) {
    const r = await encerrarEdicaoDoPlano(id)
    if (r.error) erros.push(r.error)
  }
  return erros.length ? recusa(400, erros[0]!) : NextResponse.json({ ok: true })
}

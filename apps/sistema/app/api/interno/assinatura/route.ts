import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import type { PedidoDaRede } from '@estetica-os/types'
import { segredoInternoConfere } from '@estetica-os/nucleo/lib/interno'
import { mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { atenderPedidoDaRede } from '@/lib/redes/assinatura-pela-rede'

/**
 * A REDE pede ao sistema uma mudança na assinatura (desenho de 2026-12-09):
 * assinar, trocar de plano, mexer num adicional, cancelar, desfazer. O app da
 * rede não tem a chave nem o código do Asaas. Pública no proxy: se defende
 * pelo segredo entre os apps (`INTERNO_SECRET`, lib/interno), como
 * `levar-valor`. Recebe o id da rede, o pedido e quem pediu; nunca um valor.
 *
 * 200 com o resultado (`{ ok }` ou `{ error }` com o texto para a tela), 400
 * para o pedido malformado, 401 sem o segredo, 502 se algo lançou no meio.
 */
export const dynamic = 'force-dynamic'

const UUID = z.string().uuid()

/**
 * O que sai no plano menor (R120 e R122, o Heitor, 17/12): só ids, o repasse
 * de cada membro e quem escolheu. O sistema só guarda com a descida; quem
 * confere tudo de novo e desativa é o app da rede, quando ela vale.
 */
const REPASSE = z.object({
  agendamentos: z.array(z.object({ id: UUID, para: UUID })).max(2000),
  cancelar: z.array(UUID).max(2000),
  oportunidades: z.array(z.object({ id: UUID, para: UUID.nullable() })).max(5000),
})
const ESCOLHA = z.object({
  saem: z.object({
    unidades: z.array(UUID).max(200),
    membros: z.array(z.object({ id: UUID, repasse: REPASSE.optional() })).max(1000),
    whatsapp: z.array(UUID).max(200),
  }),
  ator: z.object({ id: UUID, nome: z.string().trim().min(1).max(200) }).optional(),
})

const PEDIDO: z.ZodType<PedidoDaRede> = z.discriminatedUnion('acao', [
  z.object({
    acao: z.literal('plano'), planoId: UUID,
    // CPF (11) ou CNPJ (14) dígitos: o Asaas recusa outro formato.
    documento: z.string().transform(d => d.replace(/\D/g, '')).refine(d => d.length === 11 || d.length === 14).optional(),
    escolha: ESCOLHA.optional(),
  }),
  z.object({ acao: z.literal('adicional'), chave: z.string().min(1).max(40), quantidade: z.number().int().min(0).max(1000) }),
  z.object({ acao: z.literal('cancelar'), motivo: z.string().trim().min(1).max(500) }),
  z.object({ acao: z.literal('desfazer') }),
]) as z.ZodType<PedidoDaRede>

const CORPO = z.object({
  tenantId: UUID,
  pedido: PEDIDO,
  ator: z.object({ id: UUID, nome: z.string().trim().min(1).max(200) }),
})

export async function POST(req: NextRequest) {
  if (!segredoInternoConfere(req.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Sem acesso.' }, { status: 401 })
  }
  const corpo = CORPO.safeParse(await req.json().catch(() => null))
  if (!corpo.success) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  const { tenantId, pedido, ator } = corpo.data
  try {
    return NextResponse.json(await atenderPedidoDaRede(tenantId, pedido, ator))
  } catch (e) {
    console.error('[interno/assinatura]', tenantId, mensagemDoErro(e))
    return NextResponse.json({ error: 'O BellarisOS não conseguiu atender o pedido. Tente de novo em instantes.' }, { status: 502 })
  }
}

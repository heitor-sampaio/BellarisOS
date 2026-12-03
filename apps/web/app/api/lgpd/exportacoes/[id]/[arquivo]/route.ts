import { NextRequest, NextResponse } from 'next/server'
import type { TenantContext } from '@estetica-os/types'
import { getTenantContext, can, getRedirectPath } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { getCachedFichasDoLogin } from '@/lib/cached-queries'
import { ehUuid } from '@/lib/id-da-rota'
import { origemPublica, urlPublica, caminhoInterno } from '@/lib/origem'
import { comAviso, type ChaveDoAviso } from '@/lib/aviso-da-url'
import { destinoDaCliente } from '@/lib/clientes/destino'
import { slugDaUnidadeDeEntrada } from '@/lib/unidades/de-entrada'
import {
  ARQUIVOS_DO_PACOTE, COLUNAS_DO_PEDIDO, recusaDoBaixar, caminhoDoArquivo, assinarOArquivoDoPacote,
  type ArquivoDoPacote, type PedidoDoPacote, type QuemBaixa,
} from '@/lib/lgpd/baixar-o-pacote'

/**
 * O "Baixar" do pacote da LGPD (A11 da 67ª; o Heitor, 03/12, à R89:
 * "Endereço do sistema, que gera o link na hora (a proposta)"), da ficha da
 * equipe e do app da cliente.
 *
 * Toda rota de /api se defende sozinha (§6): sessão (sem ela, o login); a
 * equipe com Clientes em Gerenciar, o pacote da rede gerado pela ficha e, com o
 * prontuário dentro, o Prontuário em Gerenciar; a cliente, só o pacote de uma
 * ficha dela, de qualquer rede (a rota não tem a unidade no endereço). Passou,
 * o link assinado nasce agora, por 10 minutos, e a rota redireciona para ele.
 * A recusa nunca é JSON: volta à tela de onde a pessoa veio (ou ao início
 * dela), com o aviso do sistema (`?aviso=`, J-29).
 */

export const dynamic = 'force-dynamic'

/** A tela de onde veio (o Referer, se é deste endereço), sem o aviso anterior; sem ela, o início da pessoa. */
async function telaDaVolta(req: NextRequest, ctx: TenantContext): Promise<string> {
  const referer = req.headers.get('referer')
  if (referer) {
    try {
      const u = new URL(referer)
      if (u.origin === origemPublica(req) && !u.pathname.startsWith('/api/')) {
        u.searchParams.delete('aviso')
        const caminho = caminhoInterno(`${u.pathname}${u.search}`, '')
        if (caminho) return caminho
      }
    } catch { /* Referer torto: vai ao início */ }
  }
  if (ctx.isClient) return (await destinoDaCliente(ctx.userId)) ?? '/auth/redirect'
  if (ctx.branchId) return getRedirectPath(ctx.role, await slugDaUnidadeDeEntrada(ctx.userId, ctx.branchId))
  return getRedirectPath(ctx.role, null)
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; arquivo: string }> }) {
  const { id, arquivo } = await params
  let ctx: TenantContext
  try {
    ctx = await getTenantContext()
  } catch {
    return NextResponse.redirect(urlPublica(req, '/login'), 303)
  }

  const recusar = async (chave: ChaveDoAviso) =>
    NextResponse.redirect(urlPublica(req, comAviso(await telaDaVolta(req, ctx), chave)), 303)

  try {
    if (!ehUuid(id) || !ARQUIVOS_DO_PACOTE.includes(arquivo as ArquivoDoPacote)) return await recusar('lgpd-nao-encontrado')
    const qual = arquivo as ArquivoDoPacote

    let quem: QuemBaixa
    if (ctx.isClient) {
      const fichas = (await getCachedFichasDoLogin(ctx.userId)).map(f => f.clientId)
      quem = { cliente: { fichas: fichas.length ? fichas : ctx.clientId ? [ctx.clientId] : [] } }
    } else {
      quem = { equipe: { tenantId: ctx.tenantId!, podeClientes: can(ctx, 'clients', 'MANAGE'), podeProntuario: can(ctx, 'medical_records', 'MANAGE') } }
    }
    // Sem a permissão, nada se lê.
    if ('equipe' in quem && !quem.equipe.podeClientes) return await recusar('lgpd-sem-acesso')

    const pedido = await ler(createAdminClient().from('lgpd_requests')
      .select(COLUNAS_DO_PEDIDO).eq('id', id).maybeSingle(), 'buscar o pacote da LGPD') as PedidoDoPacote | null
    const recusa = recusaDoBaixar(pedido, quem)
    if (recusa) return await recusar(`lgpd-${recusa}`)

    const caminho = caminhoDoArquivo(pedido!, qual)
    const url = caminho ? await assinarOArquivoDoPacote(caminho, qual, ctx.isClient) : null
    if (!url) return await recusar('lgpd-sem-arquivo')
    const resposta = NextResponse.redirect(url, 307)
    resposta.headers.set('Cache-Control', 'private, no-store')
    return resposta
  } catch (e) {
    console.error('[lgpd] baixar o pacote:', e instanceof Error ? e.message : e)
    return await recusar('lgpd-sem-arquivo')
  }
}

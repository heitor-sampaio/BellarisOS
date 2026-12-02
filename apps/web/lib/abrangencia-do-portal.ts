import { cache } from 'react'
import { redirect, notFound } from 'next/navigation'
import type { TenantContext } from '@estetica-os/types'
import { getTenantContext, caminhoDaRequisicao, alcancaUnidade, unidadesDoContexto } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { getCachedBranchBySlug, getCachedTodasAsUnidades } from '@/lib/cached-queries'
import { comAviso } from '@/lib/aviso-da-url'
import { ENDERECOS_RESERVADOS } from '@/lib/unidades/endereco'
import { saidaDoEndereco } from '@/lib/unidades/desativada-no-endereco'

/**
 * A ABRANGÊNCIA dos dois portais da equipe, num lugar só (D1 da 63ª; CLAUDE.md
 * §6 e §11). O layout do portal e cada tela dele chamam daqui.
 *
 * Por que a tela também: layout e página renderizam em PARALELO. O `redirect`
 * do layout decide a resposta (307), mas o código da página roda junto, e o que
 * ela leu ia serializado no CORPO do redirect — quem só alcança a unidade A lia
 * as comissões, o Financeiro e o estoque da B na resposta crua. Com a trava no
 * começo da página, ela sai pelo mesmo redirect antes de ler qualquer coisa.
 */

/**
 * O portal da REDE (`/admin`): de quem tem "A rede inteira" e da Admin da rede.
 * A cliente volta à home dela (A43); quem tem unidades vai à principal, com o
 * aviso (J-29). Devolve o contexto.
 */
export const portalDaRede = cache(async function portalDaRede(): Promise<TenantContext> {
  const ctx = await getTenantContext()
  if (ctx.isClient) redirect('/auth/redirect')
  if (ctx.branchId !== null && !ctx.isNetworkAdmin) {
    const unidade = (await getCachedTodasAsUnidades(ctx.tenantId!)).find(u => u.id === ctx.branchId)
    redirect(unidade?.slug ? comAviso(`/${unidade.slug}/dashboard`, 'portal-da-rede') : '/')
  }
  return ctx
})

export interface UnidadeDoEndereco { id: string; name: string; slug: string }

export type PortalDaUnidade =
  | { tipo: 'cliente'; ctx: TenantContext; tenantId: string; unidadeId: string }
  | { tipo: 'equipe'; ctx: TenantContext; unidade: UnidadeDoEndereco; todas: Awaited<ReturnType<typeof getCachedTodasAsUnidades>> }
  /** A unidade do endereço fora do alcance (ou inexistente): quem chama sai por `saidaDoEndereco`. */
  | { tipo: 'fora'; ctx: TenantContext; todas: Awaited<ReturnType<typeof getCachedTodasAsUnidades>> }

/**
 * O portal da UNIDADE (`/[slug]`). O layout chama sem opção: a cliente passa
 * nas telas dela (`/[slug]/cliente`). A tela da equipe chama com
 * `{ tela: 'equipe' }` (por `portalDaUnidade`): a cliente vai ao portal dela.
 *
 * - O endereço reservado não é unidade: 404 (a completa de 2026-10-28).
 * - A cliente: só unidade ATIVA da rede da ficha (H5, 2026-11-02: "A cliente é
 *   da clínica, pode agendar em qualquer unidade da clínica"); fora, o login.
 *   Tela da equipe aberta por ela leva ao portal dela (2026-10-21).
 * - A equipe: a unidade do endereço ao alcance (EQ1a/PO1, 2026-11-14) e ativa;
 *   fora, devolve `{ tipo: 'fora' }`, e quem chama sai por `saidaDoEndereco`
 *   (J-29, D5 da 30ª): o layout e `portalDaUnidade`.
 */
export function abrirPortalDaUnidade(slug: string, opcoes: { tela?: 'equipe' } = {}): Promise<PortalDaUnidade> {
  // Uma vez por requisição: o layout, os layouts de dentro e a página chamam juntos.
  return abrirNaRequisicao(slug, opcoes.tela ?? 'portal')
}

const abrirNaRequisicao = cache(async function abrirNaRequisicao(slug: string, tela: 'equipe' | 'portal'): Promise<PortalDaUnidade> {
  // `/api/rota-velha` cai no [...rota] como "unidade api": sem isto, pedia a
  // sessão (que o proxy não exige em /api/*) e o 404 virava 500.
  if (ENDERECOS_RESERVADOS.includes(slug)) notFound()
  const ctx = await getTenantContext()

  if (ctx.isClient) {
    const admin = createAdminClient()
    const ficha = await ler(admin.from('clients').select('tenant_id')
      .eq('id', ctx.clientId!).maybeSingle(), 'buscar o cliente')
    const unidade = ficha
      ? await ler(admin.from('branches').select('id, is_active')
          .eq('slug', slug).eq('tenant_id', ficha.tenant_id as string)
          .maybeSingle(), 'buscar a unidade')
      : null
    // Só unidade ATIVA da rede da ficha (auditoria das regras, 18/11: "o
    // cliente não é da unidade, o cliente é da rede").
    if (!unidade || !unidade.is_active) redirect('/login')
    if (tela === 'equipe') redirect(`/${slug}/cliente`)
    const caminho = (await caminhoDaRequisicao()).split(' ')[1]?.split('?')[0] ?? ''
    if (caminho.startsWith(`/${slug}/`) && !caminho.startsWith(`/${slug}/cliente`)) redirect(`/${slug}/cliente`)
    return { tipo: 'cliente', ctx, tenantId: ficha!.tenant_id as string, unidadeId: unidade.id as string }
  }

  const [unidade, todas] = await Promise.all([
    getCachedBranchBySlug(slug, ctx.tenantId!),
    getCachedTodasAsUnidades(ctx.tenantId!),
  ])
  // As unidades vêm do servidor (D9 da 9ª: o token pode ter a claim velha).
  if (!unidade || !alcancaUnidade(ctx, unidade.id as string)) return { tipo: 'fora', ctx, todas }
  return { tipo: 'equipe', ctx, unidade: unidade as UnidadeDoEndereco, todas }
})

/** A saída de quem abriu uma unidade fora do alcance (J-29, D5 da 30ª): o redirect com o aviso, ou 404. */
export function sairDoEndereco(saida: ReturnType<typeof saidaDoEndereco>): never {
  if (saida.tipo === 'redirecionar') redirect(saida.para)
  notFound()
}

/** A trava da tela da equipe no portal da unidade: a unidade do endereço ao alcance. Devolve o contexto. */
export async function portalDaUnidade(slug: string): Promise<TenantContext> {
  const portal = await abrirPortalDaUnidade(slug, { tela: 'equipe' })
  if (portal.tipo === 'fora') sairDoEndereco(saidaDoEndereco({ slug, todas: portal.todas, unidades: unidadesDoContexto(portal.ctx) }))
  return portal.ctx
}

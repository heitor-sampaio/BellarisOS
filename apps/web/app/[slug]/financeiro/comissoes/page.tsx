import { notFound } from 'next/navigation'
import { alcancaUnidade, assertRecurso, can, vistaPessoal } from '@/lib/auth'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { unidadesParaLer, nomeNaTela } from '@/lib/unidades/da-tela'
import { unidadesDasMinhasComissoes } from '@/lib/comissoes/unidades-das-minhas'
import { ComissoesDaEquipe } from '@/app/_shared/comissoes-da-equipe'

/** Financeiro → Comissões, no portal da unidade. */
export default async function ComissoesDaUnidadePage({
  params,
  searchParams,
}: {
  params:       Promise<{ slug: string }>
  searchParams: Promise<{ periodo?: string; unidade?: string; tags?: string }>
}) {
  const { slug } = await params
  const ctx = await portalDaUnidade(slug)
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'comissoes')
  // Com o Financeiro em Ver, as de todos; quem atende sem ele, a vista pessoal
  // ("Minhas comissões": só as dela).
  const minhas = can(ctx, 'financial', 'VIEW') ? null : vistaPessoal(ctx, 'financial')
  if (!minhas && !can(ctx, 'financial', 'VIEW')) throw semAcesso()
  const sp = await searchParams

  const unidade = await ler(createAdminClient().from('branches').select('id, name')
    .eq('slug', slug).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade')
  if (!unidade || !alcancaUnidade(ctx, unidade.id as string)) notFound()

  // As Minhas comissões são só as DELA (MC-01), de toda unidade de LEITURA da
  // rede em que elas estejam (MC-03, UN-13): a do endereço primeiro, as do
  // "Atende" (decisão 2 da 8ª: a Talita da Água Verde cobre o Batel) e as em
  // que há comissão no nome dela — a desativada de onde ela saiu, com o selo
  // (D1 e D6 da 44ª). Quem vê as de todos fica na unidade dele.
  const agora = new Date()
  const daTela = minhas
    ? await unidadesDasMinhasComissoes({
        tenantId: ctx.tenantId!, profissionalId: minhas,
        // O movimento conta nos períodos que a tela oferece (os 12 últimos), como no portal da rede.
        lidas: await unidadesParaLer(ctx.tenantId!, { periodo: { de: new Date(agora.getTime() - 400 * 86_400_000), ate: agora } }),
        jaDela: id => id === unidade.id || (ctx.atendeEm ?? []).includes(id),
        primeira: unidade.id as string,
      })
    : []
  if (!daTela.some(u => u.id === unidade.id)) daTela.unshift({ id: unidade.id as string, name: unidade.name as string, slug, ativa: true })
  const unidades = daTela.map(u => ({ id: u.id, name: nomeNaTela(u), ativa: u.ativa }))
  // O filtro da vista pessoal aceita o id ou o endereço (CLAUDE.md §6, D7 da 44ª).
  const unidadeAtual = unidades.length > 1
    ? daTela.find(u => u.id === sp.unidade || u.slug === sp.unidade)?.id : undefined

  return (
    <ComissoesDaEquipe
      ctx={ctx}
      unidades={unidades}
      unidadeAtual={unidadeAtual}
      basePath={`/${slug}/financeiro/comissoes`}
      // A 27ª (princípio 7): a vista pessoal não leva ao Financeiro, que ela não abre.
      voltarPara={minhas ? `/${slug}/dashboard` : `/${slug}/financeiro`}
      voltarRotulo={minhas ? 'Dashboard' : 'Financeiro'}
      periodoPedido={sp.periodo}
      tagsPedidas={sp.tags}
      abas={{ base: `/${slug}/financeiro`, titulo: 'Financeiro' }}
    />
  )
}

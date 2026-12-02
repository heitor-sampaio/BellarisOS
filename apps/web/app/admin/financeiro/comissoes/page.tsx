import { assertRecurso, can, vistaPessoal } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { semAcesso } from '@/lib/sem-acesso'
import { unidadesParaLer, nomeNaTela } from '@/lib/unidades/da-tela'
import { ComissoesDaEquipe } from '@/app/_shared/comissoes-da-equipe'
import { tituloDoFinanceiroDaRede } from '@/lib/financeiro/titulo-do-financeiro'

/** Financeiro → Comissões, no portal da rede: todas as unidades, com filtro. */
export default async function ComissoesDaRedePage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; unidade?: string; tags?: string }>
}) {
  const ctx = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'comissoes')
  // Com o Financeiro em Ver, as de todos; quem atende sem ele, a vista pessoal
  // ("Minhas comissões": só as dela).
  const minhas = can(ctx, 'financial', 'VIEW') ? null : vistaPessoal(ctx, 'financial')
  if (!minhas && !can(ctx, 'financial', 'VIEW')) throw semAcesso()
  const sp = await searchParams

  // F72 (A32 da 14ª; H6): as unidades de LEITURA — a desativada com comissão a
  // pagar (ou o que mais ficou nela) segue no filtro, com o selo: o "Fechar as
  // comissões" da janela de desativar chega aqui.
  // O movimento conta nos períodos que a tela oferece (os 12 últimos): a comissão
  // já paga de lá entra no total da rede (C45).
  const agora = new Date()
  const lidas = await unidadesParaLer(ctx.tenantId!, {
    periodo: { de: new Date(agora.getTime() - 400 * 86_400_000), ate: agora },
  })
  const unidades = lidas.map(u => ({ id: u.id, name: nomeNaTela(u), ativa: u.ativa }))
  // O drill-down da rede é `?unidade=<id|slug>` (CLAUDE.md §6; D7 da 44ª): o
  // endereço vira o id, como no Financeiro, no PDV e no estoque da rede.
  const unidadeAtual = lidas.find(u => u.id === sp.unidade || u.slug === sp.unidade)?.id

  return (
    <ComissoesDaEquipe
      ctx={ctx}
      unidades={unidades}
      unidadeAtual={unidadeAtual}
      basePath="/admin/financeiro/comissoes"
      // Na vista pessoal volta para o início: o financeiro da rede a manda para cá.
      voltarPara={minhas ? '/admin/dashboard' : '/admin/financeiro'}
      // A 27ª (princípio 7): o link diz para onde volta.
      voltarRotulo={minhas ? 'Dashboard' : 'Financeiro'}
      periodoPedido={sp.periodo}
      tagsPedidas={sp.tags}
      // A3 da 50ª: com uma unidade filtrada, o título diz a unidade (como o Financeiro).
      abas={{ base: '/admin/financeiro', titulo: tituloDoFinanceiroDaRede({
        umaUnidade: unidades.length <= 1, unidade: unidades.length > 1 ? unidades.find(u => u.id === unidadeAtual)?.name ?? null : null,
      }) }}
    />
  )
}

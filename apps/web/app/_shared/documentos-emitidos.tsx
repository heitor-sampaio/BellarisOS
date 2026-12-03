import { getTenantContext, assertRecurso, can } from '@/lib/auth'
import { assertVeOsDocumentos } from '@/lib/documentos/acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { unidadesParaLer, periodoDaTela, nomeNaTela } from '@/lib/unidades/da-tela'
import { ler } from '@/lib/db'
import { falaDaTela } from '@/lib/unidades/uma-so'
import { resolvePeriod } from '@/lib/metrics'
import { getDocumentosDoPainel, getResumoDosDocumentos, DOCUMENTOS_POR_PAGINA } from '@/lib/metrics/documentos'
import { ehSituacao, ehTipoDeDocumento } from '@/lib/documentos/situacao'
import { renderizarPendentes, COLUNAS_DO_DOCUMENTO, type DocumentoEmitido } from '@/lib/documentos/renderizar'
import { rotuloDoQueFalta } from '@/lib/documentos/leitura'
import { oQueFalta, faltaNoCadastro } from '@/lib/documentos/o-que-falta'
import { quemCompletaOCadastro } from '@/lib/equipe/quem-desfaz'
import { textoDeQuemCompletaOCadastro } from '@/lib/equipe/textos-de-quem-pode'
import { PainelDeDocumentos } from '@/components/shared/painel-de-documentos'
import { fusoDoRecorte } from '@/lib/unidades/fuso-da-unidade'
import { tagsDaUrl } from '@/lib/tags/filtro-na-url'
import { tagsAtivasDaRede, comAsArquivadasEmUso } from '@/lib/tags/vocabulario'

export interface ParamsDosDocumentos {
  period?: string; from?: string; to?: string
  situacao?: string; tipo?: string; q?: string; pagina?: string; unidade?: string
  /** DT-01: as tags da cliente do documento (`?tags=`). */
  tags?: string
}

/**
 * Documentos — a mesma tela nos dois portais (pedido do Heitor, 2026-10-14).
 *
 * Todos os termos e contratos emitidos no período, com a situação de cada um
 * (faltam dados, a enviar, enviado, assinado…) e a trilha de cada documento.
 * Só leitura: colher, gerar link e pedir no portal continuam na ficha do
 * cliente, que a janela do documento abre.
 *
 * `unidade` vem da página: a da rota no portal da unidade; nula no da rede
 * (aí o filtro `?unidade=` recorta).
 */
export async function DocumentosEmitidos({
  unidade, params,
}: {
  unidade: { id: string; name: string; slug: string } | null
  params:  ParamsDosDocumentos
}) {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'documentos')
  assertVeOsDocumentos(ctx)
  const admin = createAdminClient()

  // F72: as unidades de LEITURA (a desativada com o que ficou ou movimento no período, com o selo).
  const unidades = (await unidadesParaLer(ctx.tenantId!, {
    periodo: await periodoDaTela(ctx.tenantId!, params.period ?? 'month', params.from, params.to),
  })).map(u => ({ id: u.id, name: nomeNaTela(u), slug: u.slug }))

  // Quem tem unidade fixa vê a dela, peça a URL o que pedir (ctx.branchId ?? pedido).
  const escolhida = unidade ?? unidades.find(u => u.id === params.unidade || u.slug === params.unidade) ?? null
  const branchIds = ctx.branchId ? [ctx.branchId] : escolhida ? [escolhida.id] : null

  // F62: o período no fuso do recorte (a unidade, o dela; a rede, o comum).
  const periodo = resolvePeriod(params.period ?? 'month', params.from, params.to, new Date(), await fusoDoRecorte(ctx.tenantId, branchIds))
  const recorte = {
    tenantId: ctx.tenantId!, branchIds, from: periodo.from, to: periodo.fullTo,
    professionalId: null,
    // DT-01: só os documentos das clientes com todas as tags marcadas (a lista e os números).
    tags: tagsDaUrl(params.tags),
  }
  const filtros = {
    situacao: ehSituacao(params.situacao) ? params.situacao : null,
    tipo:     ehTipoDeDocumento(params.tipo) ? params.tipo : null,
    busca:    params.q ?? null,
  }
  let pagina = Math.max(1, Number.parseInt(params.pagina ?? '1', 10) || 1)

  let [lista, resumo] = await Promise.all([
    getDocumentosDoPainel({ ...recorte, ...filtros, offset: (pagina - 1) * DOCUMENTOS_POR_PAGINA }),
    getResumoDosDocumentos(recorte),
  ])
  const tagsDaRede = await comAsArquivadasEmUso(ctx.tenantId!, tagsAtivasDaRede(ctx.tenantId!))

  // O documento que o gatilho acabou de criar (A_GERAR) ainda não tem texto:
  // monta como a ficha monta, e lê de novo — senão ele não saberia se falta dado.
  const aGerar = lista.linhas.filter(l => l.status === 'A_GERAR').map(l => l.id)
  if (aGerar.length) {
    const docs = await ler(admin.from('issued_documents').select(COLUNAS_DO_DOCUMENTO)
      .eq('tenant_id', ctx.tenantId!).in('id', aGerar), 'carregar os documentos a montar')
    await renderizarPendentes(ctx.tenantId!, (docs ?? []) as unknown as DocumentoEmitido[])
    ;[lista, resumo] = await Promise.all([
      getDocumentosDoPainel({ ...recorte, ...filtros, offset: (pagina - 1) * DOCUMENTOS_POR_PAGINA }),
      getResumoDosDocumentos(recorte),
    ])
  }

  // Filtro novo com a página de antes: volta para a primeira em vez de "nada".
  if (lista.linhas.length === 0 && pagina > 1) {
    pagina = 1
    lista = await getDocumentosDoPainel({ ...recorte, ...filtros, offset: 0 })
  }

  const slugDe = new Map(unidades.map(u => [u.id, u.slug]))
  const nomeDe = new Map(unidades.map(u => [u.id, u.name]))
  const completaAFicha = can(ctx, 'clients', 'MANAGE')
  const linhas = lista.linhas.map(l => ({
    ...l,
    // A2 da 26ª: o campo que falta ("CPF"), não "Cliente · CPF" — o oQueFalta da janela e da venda.
    faltando: oQueFalta(l.faltando.map(rotuloDoQueFalta)),
  }))
  // D2 da 66ª (DD-02): quem não completa lê quem completa, pela unidade do
  // documento (como a janela do agendamento, actions/documentos-da-janela.ts).
  const quemCompletaNa = new Map<string | null, string>()
  if (!completaAFicha) {
    const unidadesQuePedem = [...new Set(linhas.filter(l => l.situacao === 'FALTAM_DADOS' && faltaNoCadastro(l.faltando)).map(l => l.branchId))]
    await Promise.all(unidadesQuePedem.map(async b => {
      quemCompletaNa.set(b, textoDeQuemCompletaOCadastro(await quemCompletaOCadastro(ctx.tenantId!, b)))
    }))
  }

  return (
    <PainelDeDocumentos
      escopo={unidade?.name ?? escolhida?.name ?? (await falaDaTela(ctx.tenantId))('Rede')}
      periodo={{ chave: periodo.key, rotulo: periodo.label, de: params.from, ate: params.to }}
      unidades={!unidade && !ctx.branchId && unidades.length > 1 ? unidades.map(u => ({ id: u.id, nome: u.name })) : null}
      unidadeEscolhida={escolhida?.id ?? null}
      filtros={filtros}
      pagina={pagina}
      paginas={Math.max(1, Math.ceil(lista.total / DOCUMENTOS_POR_PAGINA))}
      total={lista.total}
      resumo={resumo}
      linhas={linhas.map(l => ({
        ...l,
        unidade: l.branchId ? nomeDe.get(l.branchId) ?? null : null,
        slug:    l.branchId ? slugDe.get(l.branchId) ?? unidade?.slug ?? null : unidade?.slug ?? null,
        // "Completar o cadastro" é editar a cliente: só com Clientes em Gerenciar
        // (como a janela do agendamento, actions/documentos-da-janela.ts).
        podeCompletar: completaAFicha,
        quemCompleta: quemCompletaNa.get(l.branchId) ?? null,
      }))}
      comUnidade={!unidade && !ctx.branchId && !escolhida && unidades.length > 1}
      tagsDaRede={tagsDaRede}
      tagsEscolhidas={recorte.tags}
    />
  )
}

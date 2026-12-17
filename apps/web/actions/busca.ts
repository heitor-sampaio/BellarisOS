'use server'

import { getTenantContext, assertUnidade, temRecurso, can } from '@/lib/auth'
import type { ChaveDeFuncionalidade } from '@estetica-os/nucleo/lib/planos/recursos'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedBranchBySlug } from '@/lib/cached-queries'
import { ler, mensagemDoErro } from '@/lib/db'
import { idsDaPaginaDoInbox } from '@/lib/inbox/pagina'
import {
  GRUPOS, POR_TIPO, TERMO_MAXIMO, TERMO_MINIMO, tiposPermitidos,
  type GrupoDaBusca, type ResultadoDaBusca,
} from '@/lib/busca/tipos'
import {
  resultadoDaLinha, semOCadastro, subtituloDaConversa, type LinhaDaBusca,
} from '@/lib/busca/formatar'
import { telefoneLegivel } from '@/lib/busca/texto'
import { fusoDaUnidade, fusoDoRecorte } from '@/lib/unidades/fuso-da-unidade'

/**
 * A busca universal da topbar.
 *
 * O navegador manda só o termo e o slug do portal em que a pessoa está. O que
 * procurar (os tipos) e em qual unidade é decidido AQUI, pelo
 * contexto: a busca não abre exceção de alcance — quem não vê um registro na
 * tela própria dele não o acha por aqui.
 *
 * - conversas: `idsDaPaginaDoInbox`, a mesma conta do inbox (as caixas do
 *   cargo);
 * - o resto: `busca_universal` (migration 20261003000001), com a abrangência
 *   da unidade.
 *
 * Páginas não passam por aqui: o catálogo é montado no navegador
 * (`lib/busca/paginas.ts`), a partir do menu.
 */
export async function buscarTudo(termo: string, slug: string | null): Promise<
  { grupos: GrupoDaBusca[]; error?: undefined } | { grupos?: undefined; error: string }
> {
  const ctx = await getTenantContext()
  // O cliente final tem o portal dele; a busca é da equipe.
  if (ctx.isClient || !ctx.tenantId) throw semAcesso()

  const busca = (typeof termo === 'string' ? termo : '').trim().slice(0, TERMO_MAXIMO)
  if (busca.length < TERMO_MINIMO) return { grupos: [] }

  try {
    const admin = createAdminClient()

    // A unidade do portal: o pedido não vence a abrangência. Quem é de unidade
    // fica na dela; quem é da rede, num portal de unidade, fica nela também.
    let unidadeDoPortal: string | null = null
    if (typeof slug === 'string' && slug) {
      const unidadeDaPagina = await getCachedBranchBySlug(slug, ctx.tenantId) as { id: string } | null
      if (unidadeDaPagina) {
        assertUnidade(ctx, unidadeDaPagina.id)
        unidadeDoPortal = unidadeDaPagina.id
      }
    }
    // A da TELA primeiro (já conferida acima): pela rota do Copilot, o contexto
    // de quem tem várias unidades vem com a principal (CJ-13; CF2, 16/12).
    const unidade = unidadeDoPortal ?? ctx.branchId
    // O "quando" do agendamento no fuso do recorte (F62b).
    const fuso = await fusoDoRecorte(ctx.tenantId, unidade ? [unidade] : null)

    const doCargo = tiposPermitidos(ctx.permissions, c => temRecurso(ctx, c as ChaveDeFuncionalidade))
    // Quem agenda e não tem como abrir a ficha (nem o Clientes, nem o Prontuário) acha a cliente PARA
    // AGENDAR: o modal de agendar dela já a acha (o Heitor, 17/12, fora da lista da Conferência 2:
    // "Corrigir"). A linha leva ao novo agendamento com ela, não à ficha (`paraAgendar`, lib/busca/destino.ts).
    const paraAgendar = !doCargo.includes('cliente') && can(ctx, 'agenda', 'MANAGE')
    const tipos = paraAgendar ? (['cliente', ...doCargo] as typeof doCargo) : doCargo
    const doBanco = tipos.filter(t => t !== 'conversa' && t !== 'contato')
    // A pessoa do CRM sem oportunidade nem conversa (A15): o destino é criar a
    // oportunidade dela, então só para quem cria (o CRM em Gerenciar).
    const comPessoas = tipos.includes('contato') && can(ctx, 'crm', 'MANAGE')
    // Sem o Clientes (quem a acha pelo Prontuário), a cliente se acha SÓ PELO
    // NOME (D2/A4 da 51ª; CG-17, BA-05): o telefone e o CPF que ela não vê não a
    // confirmam. O banco faz a conta (migration 20261230100001).
    const soPeloNome = !can(ctx, 'clients', 'VIEW')
    const tiposDoBanco = soPeloNome ? doBanco.map(t => t === 'cliente' ? 'cliente_pelo_nome' : t) : doBanco

    // A cliente ARQUIVADA também se acha (A19), marcada, depois das ativas.
    const [linhas, conversas, arquivadas, pessoas] = await Promise.all([
      doBanco.length > 0
        ? ler(admin.rpc('busca_universal', {
            p_tenant:      ctx.tenantId,
            p_termo:       busca,
            p_tipos:       tiposDoBanco,
            p_unidade:     unidade,
            // Sem dono: o "só os meus" saiu (SM1, 23/11). A função ainda os recebe.
            p_crm_dono:    null,
            p_agenda_dono: null,
            p_limite:      POR_TIPO,
          }), 'buscar') as Promise<LinhaDaBusca[] | null>
        : Promise.resolve([] as LinhaDaBusca[]),
      tipos.includes('conversa')
        ? conversasQueCasam(admin, ctx, busca)
        : Promise.resolve([] as ResultadoDaBusca[]),
      // A arquivada não se agenda (AO-06): quem só agenda não a acha.
      tipos.includes('cliente') && !paraAgendar
        ? ler(admin.rpc('busca_clientes_arquivados', {
            p_tenant: ctx.tenantId, p_termo: busca, p_limite: POR_TIPO, ...(soPeloNome ? { p_so_nome: true } : {}),
          }),
            'buscar as clientes arquivadas') as Promise<Omit<LinhaDaBusca, 'tipo'>[] | null>
        : Promise.resolve([] as Omit<LinhaDaBusca, 'tipo'>[]),
      comPessoas
        ? ler(admin.rpc('busca_pessoas_sem_oportunidade', { p_tenant: ctx.tenantId, p_termo: busca, p_limite: POR_TIPO }),
            'buscar as pessoas do CRM sem oportunidade') as Promise<Omit<LinhaDaBusca, 'tipo'>[] | null>
        : Promise.resolve([] as Omit<LinhaDaBusca, 'tipo'>[]),
    ])

    // Revisão da A4 da 65ª (FU-02, FU-04): o agendamento diz a hora no relógio
    // da unidade DELE (no portal da rede com fusos diferentes, a tela está em
    // Brasília). O banco já devolve a unidade (`unidade_id`); o fuso vem do
    // cache das unidades da rede.
    const unidadesDosAgendamentos = [...new Set((linhas ?? []).filter(l => l.tipo === 'agendamento')
      .map(l => l.extra?.unidade_id).filter((u): u is string => typeof u === 'string' && !!u))]
    const fusosDasUnidades = Object.fromEntries(await Promise.all(
      unidadesDosAgendamentos.map(async u => [u, await fusoDaUnidade(ctx.tenantId!, u)] as const)))
    const todos = [
      ...(linhas ?? []).map(l => resultadoDaLinha(l, fuso, fusosDasUnidades)).filter((r): r is ResultadoDaBusca => r !== null),
      ...(arquivadas ?? []).map(a => resultadoDaLinha({ ...a, tipo: 'cliente' })).filter((r): r is ResultadoDaBusca => r !== null),
      ...conversas,
      ...(pessoas ?? []).map(a => resultadoDaLinha({ ...a, tipo: 'contato' })).filter((r): r is ResultadoDaBusca => r !== null),
    ]
    // Quem acha a cliente pelo Prontuário, sem o Clientes, vê só o nome (a ficha dela também).
    const comCadastro = can(ctx, 'clients', 'VIEW') ? todos
      : todos.map(semOCadastro).map(r => paraAgendar && r.tipo === 'cliente' ? { ...r, paraAgendar: true } : r)
    // D5 da 29ª (AL-01, decisão do Claude): o agendamento se acha pela Agenda;
    // sem o Atendimento em Ver, a tela do atendimento não abre — ele abre na
    // agenda, no dia dele (lib/busca/destino.ts).
    const abreOAtendimento = can(ctx, 'atendimento', 'VIEW')
    const resultados = abreOAtendimento ? comCadastro
      : comCadastro.map(r => r.tipo === 'agendamento' ? { ...r, abreNaAgenda: true } : r)

    const grupos = GRUPOS
      .map(g => ({ tipo: g.tipo, itens: resultados.filter(r => r.tipo === g.tipo) }))
      .filter(g => g.itens.length > 0)
    return { grupos }
  } catch (e) {
    // semAcesso segue adiante: é a tela que diz "sem acesso".
    if (e instanceof Error && (e as Error & { digest?: string }).digest) throw e
    return { error: mensagemDoErro(e) }
  }
}

type Admin = ReturnType<typeof createAdminClient>
type Ctx = Awaited<ReturnType<typeof getTenantContext>>

/** As conversas que o inbox mostraria para este termo, prontas para a lista. */
async function conversasQueCasam(admin: Admin, ctx: Ctx, busca: string): Promise<ResultadoDaBusca[]> {
  const pagina = await idsDaPaginaDoInbox(admin, ctx, { busca, limite: POR_TIPO })
  // Alcance ilegível: nada (mostrar tudo seria vazar).
  if (!pagina || pagina.length === 0) return []
  const ids = pagina.map(p => p.id)

  const lidas = await ler(admin
    .from('conversations')
    .select('id, channel, contact_name, contact_phone, last_message, whatsapp_number_id, pessoa:contacts!conversations_contato_id_fkey(name)')
    .eq('tenant_id', ctx.tenantId!)
    .in('id', ids), 'carregar as conversas encontradas') as unknown as {
      id: string; channel: string | null; contact_name: string | null; contact_phone: string | null
      last_message: string | null; whatsapp_number_id: string | null
      pessoa: { name: string | null } | null
    }[] | null

  const caixaIds = [...new Set((lidas ?? []).map(c => c.whatsapp_number_id).filter((x): x is string => !!x))]
  const rotulos = new Map<string, string>()
  if (caixaIds.length > 0) {
    const caixas = await ler(admin
      .from('whatsapp_numbers').select('id, label')
      .eq('tenant_id', ctx.tenantId!).in('id', caixaIds), 'carregar o nome das caixas')
    for (const n of (caixas ?? []) as { id: string; label: string | null }[]) {
      if (n.label) rotulos.set(n.id, n.label)
    }
  }

  // A ordem é a do inbox (mais recente primeiro); o `in` não a preserva.
  const porId = new Map((lidas ?? []).map(c => [c.id, c]))
  return ids.flatMap(id => {
    const c = porId.get(id)
    if (!c) return []
    // O nome é o da PESSOA (§9.2.1); a cópia da conversa só na falta.
    const nome = c.pessoa?.name?.trim() || c.contact_name?.trim() || telefoneLegivel(c.contact_phone) || 'Sem nome'
    return [{
      tipo: 'conversa' as const,
      id: c.id,
      titulo: nome,
      subtitulo: subtituloDaConversa({
        channel: c.channel,
        caixa: c.whatsapp_number_id ? rotulos.get(c.whatsapp_number_id) ?? null : null,
        last_message: c.last_message,
      }),
    }]
  })
}

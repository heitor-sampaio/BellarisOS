import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { unidadesDoContexto, assertAuditoria } from '@/lib/auth'
import type { TenantContext } from '@estetica-os/types'
import { resolvePeriod } from '@/lib/metrics'
import { OPERACOES, type FiltrosDaAuditoria, type NomesDaAuditoria, type RegistroDaAuditoria } from './tipos'
import { conferidoDoFechamento, gravacoesDaUnidade, valorDaParcelaNaAuditoria } from './frase'
import { unidadeDoInsumo, type UnidadesDoProduto } from '@/lib/estoque/unidade-de-consumo'
import { fusoDoRecorte } from '@/lib/unidades/fuso-da-unidade'
import { nomesDosAnexosEDevolucoes } from './nomes-dos-anexos-e-devolucoes'
import { unidadesDosRegistrosClinicos } from './unidades-dos-registros-clinicos'
import { contasDasAutorizacoes } from './contas-das-autorizacoes'
import { assinaturasDosDocumentos } from './assinaturas-dos-documentos'
import { documentosDosLinks } from './documentos-dos-links'
import { fusoValido } from '@/lib/unidades/fuso'
import { LOTE_DE_IDS, lerEmLotes } from './em-lotes'
import { importacaoDaVia } from './importacao-agrupada'

/**
 * A leitura da auditoria (CF3a) — pelo servidor, só para a Admin da rede
 * (`assertAuditoria`; o Heitor, 2026-11-16: "Auditoria é só admin"): a sessão
 * não lê a tabela (`public.auditoria` não tem política nem privilégio para ela).
 *
 * - **A abrangência**: a Admin da rede tem "A rede inteira" (o cargo de sistema
 *   não se dá com unidades) e lê tudo. O recorte por unidade abaixo fica como
 *   segunda parede (`unidadesDoContexto`, a regra do `alcancaUnidade`): a
 *   unidade pedida na URL não vence a abrangência.
 * - **Paginada no banco** (`.range`): a lista cresce sem fim, e o PostgREST
 *   corta em 1000 em silêncio. A tela lê uma página; o CSV, um teto de páginas.
 * - **O período** é o de `resolvePeriod`, até o FIM dele (`fullTo`).
 */

export const POR_PAGINA = 50
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const COLUNAS = 'id, criado_em, branch_id, client_id, tabela, operacao, registro_id, colunas, antes, depois, ator_user_id, ator_cliente_id, ator_nome, ator_tipo, incompleto, via'
const baseDaAuditoria = (admin: ReturnType<typeof createAdminClient>) => admin.from('auditoria').select(COLUNAS)
type Consulta = ReturnType<typeof baseDaAuditoria>

export interface PaginaDaAuditoria {
  registros: RegistroDaAuditoria[]
  nomes:     NomesDaAuditoria
  temMais:   boolean
  pagina:    number
  /** A unidade pedida, só se estiver ao alcance (senão, nula: a URL não vence a abrangência). */
  unidade:   string | null
  periodo:   { key: string; label: string; from?: string; to?: string }
  /**
   * D2 da 23ª (F62b): o relógio da leitura — o da unidade filtrada, senão o
   * comum das unidades de quem lê. O período e a coluna "Quando" vão nele.
   */
  fuso:      string
  /** Na leitura por gravação: o cursor da próxima página (as linhas antes deste id). */
  proximo?:  string | null
  /** Na leitura por gravação: o cursor desta página (nulo na primeira). */
  antes?:    string | null
}

/**
 * O recorte de quem tem unidades (A32 da 18ª simulação): as linhas das
 * unidades dela, e as sem unidade que ELA gravou (a oportunidade e o contato
 * que ela criou, que são da rede) — a Gabriela não via a oportunidade que
 * ela mesma criou e marcou perdida. A linha sem unidade dos outros segue da rede.
 */
export function filtroDoAlcanceDaAuditoria(minhas: readonly string[], eu: string | null): string {
  const dasUnidades = `branch_id.in.(${minhas.join(',')})`
  return eu && UUID_OU_ID.test(eu) ? `${dasUnidades},and(branch_id.is.null,ator_user_id.eq.${eu})` : dasUnidades
}
const UUID_OU_ID = /^[0-9a-zA-Z-]+$/
/** As linhas que ligam (ou desligam) a sessão do pacote ou do plano a um agendamento (D1 da 72ª). */
const SESSAO_LIGADA_A_AGENDAMENTO = 'and(tabela.in.(package_sessions,treatment_plan_sessions),colunas.cs.{appointment_id})'

export async function lerAuditoria(
  ctx: TenantContext, filtros: FiltrosDaAuditoria, opcoes: { porPagina?: number; porGravacao?: boolean } = {},
): Promise<PaginaDaAuditoria> {
  assertAuditoria(ctx)
  const admin = createAdminClient()
  const porPagina = opcoes.porPagina ?? POR_PAGINA
  const pagina = Math.max(1, Math.floor(Number(filtros.pagina) || 1))
  const minhas = unidadesDoContexto(ctx)
  const unidade = filtros.unidade && UUID.test(filtros.unidade) && (minhas === null || minhas.includes(filtros.unidade))
    ? filtros.unidade : null
  const fuso = await fusoDoRecorte(ctx.tenantId, unidade ? [unidade] : minhas)
  const periodo = resolvePeriod(filtros.period ?? 'month', filtros.from, filtros.to, new Date(), fuso)
  const vazia: PaginaDaAuditoria = {
    registros: [], nomes: { clientes: {}, membros: {}, unidades: {} }, temMais: false, pagina, unidade, fuso,
    periodo: { key: periodo.key, label: periodo.label, from: filtros.from, to: filtros.to },
  }
  if (minhas !== null && minhas.length === 0) return vazia

  // A cliente pelo nome: as linhas de TODAS as fichas da rede cujo nome casa,
  // filtradas no banco (`auditoria_das_clientes_do_nome`, revisão da 62ª): ler
  // as fichas com um teto e levar os ids a um `.in` cortava as outras em silêncio.
  const nomeDaCliente = filtros.cliente?.trim()

  // Um construtor a cada consulta: os filtros do supabase-js mudam o próprio objeto.
  // `semUnidade`: para completar a gravação filtrada pela unidade (A28 da 17ª).
  const consulta = (semUnidade = false) => {
    const base = nomeDaCliente
      ? admin.rpc('auditoria_das_clientes_do_nome', {
        p_tenant: ctx.tenantId!, p_nome: nomeDaCliente, p_de: periodo.from.toISOString(), p_ate: periodo.fullTo.toISOString(),
      }).select(COLUNAS) as unknown as Consulta
      : baseDaAuditoria(admin)
    let q = base
      .eq('tenant_id', ctx.tenantId!)
      .gte('criado_em', periodo.from.toISOString())
      .lte('criado_em', periodo.fullTo.toISOString())
    if (minhas !== null) {
      // A32 da 18ª: as linhas das unidades dela E o que ela mesma gravou sem
      // unidade (a oportunidade e o contato são da rede).
      q = q.or(filtroDoAlcanceDaAuditoria(minhas, ctx.internalUserId ?? null))
    }
    // A ficha é da REDE (auditoria das regras, 18/11): a linha dela não tem
    // unidade, e o filtro de unidade não a esconde.
    // D1 da 72ª (AD-23): a sessão do pacote ou do plano ligada a um agendamento é da unidade DELE
    // (`naUnidadeDoAgendamento`), e o gatilho a grava com a da venda. Numa gravação só dela, o banco
    // não a trazia no filtro da unidade do agendamento: vêm todas, e `gravacoesDaUnidade` fica com as dela.
    if (unidade && !semUnidade) q = q.or(`branch_id.eq.${unidade},and(branch_id.is.null,tabela.eq.clients,operacao.neq.entrou),${SESSAO_LIGADA_A_AGENDAMENTO}`)
    if (filtros.pessoa && UUID.test(filtros.pessoa)) q = q.eq('ator_user_id', filtros.pessoa)
    // A37 da 16ª: "Só o que foi pelo Copilot" — a marca que a gravação do Copilot deixa (`via`).
    else if (filtros.pessoa === 'copilot') q = q.eq('via', 'copilot')
    if (filtros.tipo && OPERACOES.some(o => o.key === filtros.tipo)) q = q.eq('operacao', filtros.tipo)
    return q
  }

  if (opcoes.porGravacao) {
    const lida = await lerPorGravacao(ctx, vazia, consulta, filtros.antes, porPagina)
    return unidade ? { ...lida, ...await soAsGravacoesDaUnidade(ctx, consulta, lida.registros, unidade) } : lida
  }

  const inicio = (pagina - 1) * porPagina
  // D2 da 63ª: a página inteira e, à parte, se há uma linha depois da última lida. Pedir uma a mais
  // (`porPagina + 1`) não servia no CSV: o PostgREST devolve no máximo 1.000, e a 1.001ª nunca chegava.
  const registros = (await ler(consulta().order('id', { ascending: false }).range(inicio, inicio + porPagina - 1), 'ler a auditoria') ?? []) as RegistroDaAuditoria[]
  const temMais = await haMaisDepoisDe(consulta, registros, porPagina)

  return {
    ...vazia,
    ...(unidade
      ? await soAsGravacoesDaUnidade(ctx, consulta, registros, unidade)
      : { registros, nomes: await nomesDaAuditoria(ctx, registros) }),
    temMais,
  }
}

/** O máximo de linhas que o PostgREST devolve numa resposta (corta o resto calado). */
const MAXIMO_DO_POSTGREST = 1000

/**
 * Se há linha mais antiga que a última lida (a ordem é pelo id, do maior ao menor). A página que veio
 * mais curta que o pedido (e que o corte do PostgREST) é a última: não pergunta.
 */
async function haMaisDepoisDe(consulta: () => Consulta, lidas: readonly RegistroDaAuditoria[], porPagina: number): Promise<boolean> {
  const ultima = lidas[lidas.length - 1]
  if (!ultima || lidas.length < Math.min(porPagina, MAXIMO_DO_POSTGREST)) return false
  const depois = await ler(consulta().lt('id', ultima.id).order('id', { ascending: false }).limit(1), 'ver se há mais auditoria') ?? []
  return depois.length > 0
}

/**
 * O filtro por unidade é pela unidade da GRAVAÇÃO (A28 da 17ª simulação): a
 * linha da tela leva a unidade do fato, e o filtro por registro trazia, na
 * Savassi, a sessão do pacote da Savassi usada na conclusão da Pampulha. As
 * gravações lidas pela unidade se completam (as linhas da mesma transação, na
 * abrangência de quem lê) e ficam só as que são da unidade pedida. A página
 * pode mostrar menos gravações; o cursor segue o da leitura pela unidade.
 */
async function soAsGravacoesDaUnidade(
  ctx: TenantContext, consulta: (semUnidade?: boolean) => Consulta,
  registros: readonly RegistroDaAuditoria[], unidade: string,
): Promise<{ registros: RegistroDaAuditoria[]; nomes: NomesDaAuditoria }> {
  // D1 da 62ª: os instantes em lotes (a lista vai na URL), e cada lote inteiro (o PostgREST corta em 1000).
  const instantes = [...new Set(registros.map(r => r.criado_em))]
  const outras: RegistroDaAuditoria[] = []
  for (let i = 0; i < instantes.length; i += LOTE_DE_IDS) {
    const lote = instantes.slice(i, i + LOTE_DE_IDS)
    outras.push(...await lerTodas<RegistroDaAuditoria>((de, ate) => consulta(true).in('criado_em', lote)
      .order('id', { ascending: false }).range(de, ate), 'completar as gravações da unidade'))
  }
  const porId = new Map<number, RegistroDaAuditoria>()
  for (const r of [...registros, ...outras]) porId.set(r.id, r)
  const inteiras = [...porId.values()].sort((a, b) => b.id - a.id)
  const nomes = await nomesDaAuditoria(ctx, inteiras)
  return { registros: gravacoesDaUnidade(inteiras, nomes, unidade), nomes }
}

/**
 * A tela lê por GRAVAÇÃO (A27 da 15ª simulação): a página não corta uma
 * gravação ao meio — a do fim da página vem inteira (as linhas da mesma
 * transação, o mesmo `criado_em`), e a próxima página começa antes da menor
 * linha lida (`?antes=<id>`, um cursor, e não um número de página, que se
 * deslocaria com a gravação estendida). O CSV segue por página, uma linha
 * por registro.
 */
async function lerPorGravacao(
  ctx: TenantContext, vazia: PaginaDaAuditoria,
  consulta: () => Consulta,
  antes: string | undefined, porPagina: number,
): Promise<PaginaDaAuditoria> {
  const cursor = antes && /^\d+$/.test(antes) ? antes : null
  const primeira = cursor ? consulta().lt('id', cursor) : consulta()
  // D2 da 63ª: o "tem mais" à parte, como na leitura por página (a uma a mais passaria do corte de 1.000).
  let registros = (await ler(primeira.order('id', { ascending: false }).limit(porPagina), 'ler a auditoria') ?? []) as RegistroDaAuditoria[]
  let temMais = await haMaisDepoisDe(consulta, registros, porPagina)
  if (temMais && registros.length) {
    const lidas = registros.length
    registros = await comAImportacaoInteira(consulta, registros)
    const ultima = registros[registros.length - 1]!
    // Revisão da 62ª: o resto inteiro, paginado (uma importação grande passa de 1.000 linhas numa gravação).
    const resto = await lerTodas<RegistroDaAuditoria>((de, ate) => consulta().eq('criado_em', ultima.criado_em).lt('id', ultima.id)
      .order('id', { ascending: false }).range(de, ate), 'ler o resto da gravação')
    if (resto.length || registros.length > lidas) {
      registros = [...registros, ...resto]
      const menor = registros[registros.length - 1]!.id
      const depois = await ler(consulta().lt('id', menor).limit(1), 'ver se há mais auditoria') ?? []
      temMais = depois.length > 0
    }
  }
  return {
    ...vazia,
    registros,
    nomes:   await nomesDaAuditoria(ctx, registros),
    temMais,
    proximo: temMais && registros.length ? String(registros[registros.length - 1]!.id) : null,
    antes:   cursor,
  }
}

/**
 * As fichas de uma importação são um grupo só na tela (o Heitor, 17/12, fora
 * da lista), e uma importação grande passa da página. A importação que a página
 * começou vem inteira: todas as linhas desde a primeira dela, inclusive as de
 * outras gravações no meio (o cursor da próxima página vai para antes da
 * menor, e elas não podem ficar para trás).
 */
async function comAImportacaoInteira(consulta: () => Consulta, registros: RegistroDaAuditoria[]): Promise<RegistroDaAuditoria[]> {
  const ultima = registros[registros.length - 1]!
  const vias = [...new Set(registros.map(r => r.via).filter((v): v is string => !!importacaoDaVia(v)))]
  let desde: number | null = null
  for (const via of vias) {
    const [primeira] = (await ler(consulta().eq('via', via).lt('id', ultima.id).order('id', { ascending: true }).limit(1),
      'achar o começo da importação') ?? []) as RegistroDaAuditoria[]
    if (primeira && (desde === null || primeira.id < desde)) desde = primeira.id
  }
  if (desde === null) return registros
  const ate = desde
  const resto = await lerTodas<RegistroDaAuditoria>((de, fim) => consulta().lt('id', ultima.id).gte('id', ate)
    .order('id', { ascending: false }).range(de, fim), 'completar a importação da página')
  return [...registros, ...resto]
}

/** Os nomes que as frases usam, lidos agora (só os da página). */
async function nomesDaAuditoria(ctx: TenantContext, registros: readonly RegistroDaAuditoria[]): Promise<NomesDaAuditoria> {
  const admin = createAdminClient()
  // D7 (AD-05): também a ficha de quem agiu, quando foi a cliente ("Alzira, pelo app").
  const clientes = [...new Set(registros.flatMap(r => [r.client_id, r.ator_cliente_id]).filter((v): v is string => !!v))]
  // O produto do movimento e o cargo da permissão (A27/A28 da 15ª): a frase diz o nome, não "um produto".
  const doRegistro = (r: RegistroDaAuditoria, chave: string) => {
    const v = r.depois?.[chave] ?? r.antes?.[chave]
    return typeof v === 'string' && UUID.test(v) ? v : null
  }
  // A34 da 19ª: quem passou a atender o agendamento remarcado ou repassado ("Repassou … a Dr. Caio").
  const membros = [...new Set([
    ...registros.filter(r => r.tabela === 'users' && r.registro_id && UUID.test(r.registro_id)).map(r => r.registro_id!),
    ...registros.filter(r => r.tabela === 'appointments').map(r => doRegistro(r, 'professional_id')).filter((v): v is string => !!v),
    // A16: de quem é o bloqueio da agenda ("Bloqueou a agenda de Dra. Paula …").
    ...registros.filter(r => r.tabela === 'agenda_bloqueios').map(r => doRegistro(r, 'professional_id')).filter((v): v is string => !!v),
    // A9 da 31ª: de quem é a regra de comissão ("a comissão de Limpeza de pele para Marcela").
    ...registros.filter(r => r.tabela === 'commission_rules').map(r => doRegistro(r, 'professional_id')).filter((v): v is string => !!v),
    // A5 da 36ª: a quem foi a oportunidade repassada ("Repassou a oportunidade de X a Fulano").
    ...registros.filter(r => r.tabela === 'leads').map(r => doRegistro(r, 'owner_id')).filter((v): v is string => !!v),
    // A15 da 39ª: quem entrou ou saiu de "Quem realiza" do procedimento ("Tirou Damião de quem realiza X").
    ...registros.filter(r => r.tabela === 'procedure_professionals').map(r => doRegistro(r, 'user_id')).filter((v): v is string => !!v),
  ])]
  // A16: a sala do bloqueio; A17: o cargo do membro editado (o de → para e o "Promoveu").
  // A6 da 62ª: e a sala marcada ou tirada do procedimento ("Marcou a sala Sala 2 em Marabá para Peeling").
  const salas = [...new Set(registros.filter(r => r.tabela === 'agenda_bloqueios' || r.tabela === 'procedure_rooms')
    .map(r => doRegistro(r, 'room_id')).filter((v): v is string => !!v))]
  const cargosDeMembro = [...new Set(registros.filter(r => r.tabela === 'users')
    .flatMap(r => [r.antes?.role_id, r.depois?.role_id]).filter((v): v is string => typeof v === 'string' && UUID.test(v)))]
  // A5 da 63ª: e o produto do insumo posto ou tirado do procedimento ("Pôs o insumo X (1 ml) em Y").
  // A7 da 68ª: e o do estoque mínimo mudado na unidade ("Mudou o estoque mínimo de X em Y").
  // AD-18: e o do item da comanda, também o que já saiu dela.
  const produtos = [...new Set(registros.filter(r => r.tabela === 'comanda_itens' || r.tabela === 'stock_movements' || r.tabela === 'procedure_products'
    || r.tabela === 'minimos_do_estoque')
    .map(r => doRegistro(r, 'product_id')).filter((v): v is string => !!v))]
  // A7 da 21ª: a aba de relatório também diz de qual cargo é (a auditoria não guarda o `role_id` dela).
  const cargosDaPermissao = new Map<string, string>()
  for (const tabela of ['role_permissions', 'role_report_tabs'] as const) {
    const linhas = registros.filter(r => r.tabela === tabela && r.registro_id && UUID.test(r.registro_id))
    for (const r of linhas) { const cargo = doRegistro(r, 'role_id'); if (cargo) cargosDaPermissao.set(r.registro_id!, cargo) }
    const semCargo = linhas.filter(r => !cargosDaPermissao.has(r.registro_id!)).map(r => r.registro_id!)
    if (!semCargo.length) continue
    const lidas = await lerEmLotes(semCargo, lote => admin.from(tabela).select('id, role_id').eq('tenant_id', ctx.tenantId!).in('id', lote),
      'ler o cargo das permissões')
    for (const p of lidas) cargosDaPermissao.set(p.id as string, p.role_id as string)
  }
  const cargos = [...new Set(cargosDaPermissao.values())]
  // D7 da 16ª: o pacote vendido e o lançamento baixado ("Recebeu a parcela 1/4 (R$ 200,00)").
  const pacotes = [...new Set(registros.filter(r => r.tabela === 'client_packages').map(r => doRegistro(r, 'package_id')).filter((v): v is string => !!v))]
  // A38 da 22ª: o lançamento CRIADO também (as vezes do crédito e as parcelas do crediário).
  const lancamentos = [...new Set(registros.filter(r => r.tabela === 'financial_transactions' && (r.operacao === 'editou' || r.operacao === 'criou')
    && r.registro_id && UUID.test(r.registro_id)).map(r => r.registro_id!))]
  // A21 da 32ª: o valor da parcela da operadora (o "Marcar como recebida" grava só as datas).
  const recebiveis = [...new Set(registros.filter(r => r.tabela === 'recebiveis_do_cartao' && r.registro_id && UUID.test(r.registro_id))
    .map(r => r.registro_id!))]
  // Toda lista de ids em lotes (`lerEmLotes`): o CSV pode trazer muitos, e a lista vai na URL (D1 da 62ª).
  const [pk, ft, rc] = await Promise.all([
    lerEmLotes(pacotes, lote => admin.from('service_packages').select('id, name').eq('tenant_id', ctx.tenantId!).in('id', lote), 'ler os nomes dos pacotes'),
    lerEmLotes(lancamentos, lote => admin.from('financial_transactions')
      .select('id, type, amount, payment_method, parcela_numero, parcela_total, appointment_id, cartao_vezes, description, category, estorno_motivo, branches!inner(tenant_id)')
      .eq('branches.tenant_id', ctx.tenantId!).in('id', lote), 'ler os lançamentos da auditoria'),
    lerEmLotes(recebiveis, lote => admin.from('recebiveis_do_cartao').select('id, valor, estornado')
      .eq('tenant_id', ctx.tenantId!).in('id', lote), 'ler as parcelas da operadora da auditoria'),
  ])
  const recebiveisLidos = Object.fromEntries((rc as { id: string; valor: number | string | null; estornado: number | string | null }[])
    .map(x => [x.id, { valor: valorDaParcelaNaAuditoria(x) }]))
  const lancamentosLidos = Object.fromEntries(((ft ?? []) as {
    id: string; type: string | null; amount: number | string | null; payment_method: string | null
    parcela_numero: number | null; parcela_total: number | null; appointment_id: string | null; cartao_vezes: number | null
    description: string | null; category: string | null; estorno_motivo: string | null
  }[]).map(l => [l.id, {
    tipo: l.type, valor: l.amount === null ? null : Number(l.amount), forma: l.payment_method,
    parcela: l.parcela_numero, de: l.parcela_total, agendamento: !!l.appointment_id, vezes: l.cartao_vezes,
    // A6 da 30ª: a despesa paga diz qual (a descrição de quem a lançou, ou a categoria).
    nome: l.description?.trim() || null, // AD-13: o da conta remarcada, receita ou despesa
    descricao: l.type === 'EXPENSE' ? l.description?.trim() || null : null, categoria: l.type === 'EXPENSE' ? l.category : null,
    // A21 da 32ª (AD-08): o motivo do estorno, lido agora.
    motivoDoEstorno: l.estorno_motivo?.trim() || null,
  }]))
  const [extras, da20, anexosEDevolucoes, sl, cm, clinicos, autorizacoes, assinaturas, dosLinks] = await Promise.all([
    nomesDa17(ctx, registros), nomesDa20(ctx, registros), nomesDosAnexosEDevolucoes(ctx, registros),
    lerEmLotes(salas, lote => admin.from('rooms').select('id, name, branch_id, branches!inner(tenant_id)').eq('branches.tenant_id', ctx.tenantId!).in('id', lote),
      'ler as salas da auditoria'),
    lerEmLotes(cargosDeMembro, lote => admin.from('tenant_roles').select('id, label, key, is_system').eq('tenant_id', ctx.tenantId!).in('id', lote),
      'ler os cargos dos membros da auditoria'),
    // D13 da 30ª (AD-25): a unidade do registro clínico gravado sozinho (só ids).
    unidadesDosRegistrosClinicos(ctx, registros),
    // A9 da 33ª (AD-08, AD-21): de quem é a conta da autorização do suporte (`contasDasAutorizacoes`).
    contasDasAutorizacoes(ctx, registros),
    // D10 (AD-20, DA-11): quem assinou cada documento assinado, pela evidência.
    assinaturasDosDocumentos(ctx, registros),
    // A1 da 49ª (AD-13, AD-25): o documento, a cliente e a unidade de cada link de assinatura.
    documentosDosLinks(ctx, registros),
  ])
  const cargosDosMembros = Object.fromEntries(((cm ?? []) as { id: string; label: string | null; key: string | null; is_system: boolean | null }[])
    .filter(x => x.label).map(x => [x.id, { nome: x.label!, adminDaRede: x.key === 'NETWORK_ADMIN' && x.is_system === true }]))
  // A1 da 49ª: também a cliente do documento de cada link.
  const todasAsClientes = [...new Set([...clientes, ...Object.values(dosLinks.documentosDosLinks ?? {})
    .map(d => d.cliente).filter((v): v is string => !!v)])]
  const [c, m, u, p, cg] = await Promise.all([
    // D1 da 62ª: as clientes de uma página do CSV eram ~1.000 ids num `.in` só (500 no "Baixar CSV").
    lerEmLotes(todasAsClientes, lote => admin.from('clients').select('id, name').eq('tenant_id', ctx.tenantId!).in('id', lote), 'ler os nomes das clientes'),
    lerEmLotes(membros, lote => admin.from('users').select('id, name').eq('tenant_id', ctx.tenantId!).in('id', lote), 'ler os nomes da equipe'),
    // As unidades da rede são poucas (o caso comum é uma).
    ler(admin.from('branches').select('id, name, fuso').eq('tenant_id', ctx.tenantId!), 'ler as unidades'),
    lerEmLotes(produtos, lote => admin.from('products').select('id, name, unit, consumption_unit, units_per_package').eq('tenant_id', ctx.tenantId!).in('id', lote),
      'ler os nomes dos produtos'),
    lerEmLotes(cargos, lote => admin.from('tenant_roles').select('id, name:label').eq('tenant_id', ctx.tenantId!).in('id', lote), 'ler os nomes dos cargos'),
  ])
  const mapa = (xs: { id: unknown; name: unknown }[] | null) =>
    Object.fromEntries((xs ?? []).map(x => [x.id as string, (x.name as string | null) ?? '']))
  const nomeDoCargo = mapa(cg as { id: unknown; name: unknown }[] | null)
  const cargosPorPermissao = Object.fromEntries([...cargosDaPermissao.entries()]
    .filter(([, cargo]) => nomeDoCargo[cargo]).map(([permissao, cargo]) => [permissao, nomeDoCargo[cargo]!]))
  // A33 da 21ª: a medida em que o movimento se grava (lib/estoque/unidade-de-consumo).
  const medidasDosProdutos = Object.fromEntries(((p ?? []) as Partial<UnidadesDoProduto & { id: string }>[])
    .map(x => [x.id as string, x.unit ? unidadeDoInsumo({ unit: x.unit, consumption_unit: x.consumption_unit ?? null, units_per_package: x.units_per_package ?? null }) : ''])
    .filter(([, medida]) => medida))
  // A10 da 24ª: a embalagem e o rendimento dela — o custo corrigido do lote se diz por embalagem.
  const embalagensDosProdutos = Object.fromEntries(((p ?? []) as Partial<UnidadesDoProduto & { id: string }>[])
    .filter(x => x.unit)
    .map(x => [x.id as string, {
      unidade: x.unit as string,
      fator: x.consumption_unit && Number(x.units_per_package) > 0 ? Number(x.units_per_package) : 1,
    }]))
  return {
    clientes: mapa(c), membros: mapa(m), unidades: mapa(u), embalagensDosProdutos,
    // D2 da 23ª: o fuso de cada unidade, para a hora do agendamento citado.
    fusos: Object.fromEntries(((u ?? []) as { id: string; fuso: string | null }[]).map(b => [b.id, fusoValido(b.fuso)])),
    // D6 da 26ª: a linha sem unidade sai no fuso da rede (`fusoDaRede` = o recorte sem unidade: o comum das ativas).
    fusoDaRede: await fusoDoRecorte(ctx.tenantId, null),
    produtos: mapa(p), medidasDosProdutos, cargos: cargosPorPermissao,
    pacotes: mapa(pk as { id: unknown; name: unknown }[] | null), lancamentos: lancamentosLidos, recebiveis: recebiveisLidos,
    salas: mapa(sl as { id: unknown; name: unknown }[] | null), cargosDosMembros,
    unidadesDasSalas: Object.fromEntries((sl as { id: string; branch_id: string | null }[])
      .filter(s => s.branch_id).map(s => [s.id, s.branch_id!])),
    ...extras,
    ...da20,
    ...anexosEDevolucoes,
    ...clinicos,
    ...autorizacoes,
    ...assinaturas,
    ...dosLinks,
  }
}

/**
 * A34–A36 da 20ª simulação: o que as frases novas dizem e a gravação não
 * guarda, lido agora pela rede da sessão — o motivo do documento fechado,
 * qual sessão de qual pacote, o pacote cancelado, o arquivo e o placar da
 * importação, o custo da entrada de estoque e o procedimento agendado.
 */
async function nomesDa20(ctx: TenantContext, registros: readonly RegistroDaAuditoria[]): Promise<Partial<NomesDaAuditoria>> {
  const admin = createAdminClient()
  const tenant = ctx.tenantId!
  const ids = (filtro: (r: RegistroDaAuditoria) => boolean) =>
    [...new Set(registros.filter(r => filtro(r) && r.registro_id && UUID.test(r.registro_id)).map(r => r.registro_id!))]
  const documentos = ids(r => r.tabela === 'issued_documents' && r.operacao === 'editou' && r.colunas.includes('status'))
  // A21 da 34ª: também a sessão ligada ao agendamento ("Agendou a sessão 1 do pacote X").
  const sessoes = ids(r => r.tabela === 'package_sessions' && r.operacao === 'editou' && (r.colunas.includes('status') || r.colunas.includes('appointment_id')))
  const pacotes = ids(r => r.tabela === 'client_packages' && r.operacao === 'editou' && r.colunas.includes('cancelado_em'))
  // D10 da 37ª (AD-13, PA-24): o pacote criado é trazido ou vendido — o gatilho não guarda o `de_fora`.
  const pacotesCriados = ids(r => r.tabela === 'client_packages' && r.operacao === 'criou')
  // A5 e A10 da 35ª (AD-08): o plano e a sessão do pré-pago cancelados — o motivo e qual sessão, lidos agora.
  const planosCancelados = ids(r => r.tabela === 'treatment_plans' && r.operacao === 'editou' && r.colunas.includes('cancelado_em'))
  const sessoesDoPrePago = ids(r => r.tabela === 'procedure_sale_units' && r.operacao === 'editou' && r.colunas.includes('cancelled_at'))
  // D8 da 38ª (AD-13, AD-16): a venda de produto cancelada — o motivo, lido agora.
  const vendasDeProdutoCanceladas = ids(r => r.tabela === 'product_sales' && r.operacao === 'editou' && r.colunas.includes('estornada_em'))
  // A importação também pela via (o grupo das fichas dela diz o arquivo; o Heitor, 17/12, fora da lista).
  const importacoes = [...new Set([...ids(r => r.tabela === 'importacoes'),
    ...registros.map(r => importacaoDaVia(r.via)).filter((v): v is string => !!v)])]
  const entradas = ids(r => r.tabela === 'stock_movements' && r.operacao === 'criou' && r.depois?.type === 'PURCHASE')
  const procedimentos = [...new Set([
    ...registros.filter(r => r.tabela === 'appointments' && r.operacao === 'criou').map(r => r.depois?.procedure_id),
    // A9 da 31ª: o procedimento da regra de comissão (a apagada o tem no `antes`).
    ...registros.filter(r => r.tabela === 'commission_rules').map(r => r.depois?.procedure_id ?? r.antes?.procedure_id),
    // A15 da 39ª: o procedimento de "Quem realiza" (o tirado o tem no `antes`).
    ...registros.filter(r => r.tabela === 'procedure_professionals').map(r => r.depois?.procedure_id ?? r.antes?.procedure_id),
    // A6 da 62ª: o procedimento da sala marcada ou tirada.
    ...registros.filter(r => r.tabela === 'procedure_rooms').map(r => r.depois?.procedure_id ?? r.antes?.procedure_id),
    // A5 da 63ª: o procedimento do insumo posto, tirado ou mudado.
    ...registros.filter(r => r.tabela === 'procedure_products').map(r => r.depois?.procedure_id ?? r.antes?.procedure_id),
  ].filter((v): v is string => typeof v === 'string' && UUID.test(v)))]
  // D12 da 35ª (AD-13): o agendamento que a sessão do pacote ligou ou desligou — a unidade é a dele.
  // D3 da 71ª: a sessão do plano também (o gatilho guarda o id desde 20270119100001).
  const agendamentosDasSessoes = [...new Set(registros
    .filter(r => ['package_sessions', 'treatment_plan_sessions'].includes(r.tabela) && r.operacao === 'editou' && r.colunas.includes('appointment_id'))
    .flatMap(r => [r.depois?.appointment_id, r.antes?.appointment_id])
    .filter((v): v is string => typeof v === 'string' && UUID.test(v)))]
  // D1 da 62ª: cada lista de ids em lotes (`lerEmLotes`; a lista vazia não consulta).
  const [dc, ss, pk, im, en, pr, ag, pc, su, cf, vp] = await Promise.all([
    lerEmLotes(documentos, lote => admin.from('issued_documents').select('id, closed_reason').eq('tenant_id', tenant).in('id', lote), 'ler os motivos dos documentos'),
    lerEmLotes(sessoes, lote => admin.from('package_sessions').select('id, session_number, client_packages!inner(branches!inner(tenant_id), service_packages(name))')
      .eq('client_packages.branches.tenant_id', tenant).in('id', lote), 'ler as sessões dos pacotes'),
    lerEmLotes(pacotes, lote => admin.from('client_packages').select('id, cancelamento_motivo, service_packages(name), branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler os pacotes cancelados'),
    lerEmLotes(importacoes, lote => admin.from('importacoes').select('id, nome_arquivo, destino, total, novas, completadas, com_erro, recusas_por_motivo')
      .eq('tenant_id', tenant).in('id', lote), 'ler as importações da auditoria'),
    lerEmLotes(entradas, lote => admin.from('stock_movements').select('id, quantity, unit_cost, branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler o custo das entradas'),
    lerEmLotes(procedimentos, lote => admin.from('procedures').select('id, name').eq('tenant_id', tenant).in('id', lote), 'ler os procedimentos agendados'),
    lerEmLotes(agendamentosDasSessoes, lote => admin.from('appointments').select('id, branch_id, branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler a unidade dos agendamentos das sessões de pacote'),
    lerEmLotes(planosCancelados, lote => admin.from('treatment_plans').select('id, cancelamento_motivo, branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler o motivo dos planos cancelados'),
    lerEmLotes(sessoesDoPrePago, lote => admin.from('procedure_sale_units').select('id, numero, cancel_reason, procedure_sales!inner(tenant_id, procedures(name))')
      .eq('procedure_sales.tenant_id', tenant).in('id', lote), 'ler as sessões canceladas do pré-pago'),
    lerEmLotes(pacotesCriados, lote => admin.from('client_packages').select('id, de_fora, branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler os pacotes trazidos'),
    lerEmLotes(vendasDeProdutoCanceladas, lote => admin.from('product_sales').select('id, estorno_motivo')
      .eq('tenant_id', tenant).in('id', lote), 'ler o motivo das vendas de produto canceladas'),
  ]) as Record<string, unknown>[][]
  const str = (v: unknown) => (typeof v === 'string' ? v : null)
  const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  const nomeDe = (x: unknown) => str((x as { name?: unknown } | null)?.name)

  return {
    // O motivo pode ser texto livre (o "Dispensar"): curto na frase.
    motivosDoDocumento: Object.fromEntries((dc ?? []).map(d => [d.id as string, (str(d.closed_reason)?.trim() ?? '').slice(0, 120)]).filter(([, m]) => m)),
    sessoesDoPacote: Object.fromEntries((ss ?? []).map(x => {
      const pacote = nomeDe((x.client_packages as { service_packages?: unknown } | null)?.service_packages)
      const n = num(x.session_number)
      return [x.id as string, `a sessão${n !== null ? ` ${n}` : ''} do pacote${pacote ? ` ${pacote}` : ''}`]
    })),
    pacotesDaCliente: Object.fromEntries((pk ?? []).map(x => [x.id as string, nomeDe(x.service_packages) ?? '']).filter(([, n]) => n)),
    importacoes: Object.fromEntries((im ?? []).map(i => [i.id as string, {
      arquivo: str(i.nome_arquivo) ?? '', destino: str(i.destino) ?? '', total: num(i.total) ?? 0,
      novas: num(i.novas) ?? 0, completadas: num(i.completadas) ?? 0, comErro: num(i.com_erro) ?? 0,
      // R93: a contagem por motivo, quando a importação a gravou (a de antes não tem).
      ...(i.recusas_por_motivo && Object.keys(i.recusas_por_motivo).length ? { recusasPorMotivo: i.recusas_por_motivo as Record<string, number> } : {}),
    }])),
    // A entrada inteira: a quantidade (na unidade de consumo) vezes o custo de cada uma.
    custosDasEntradas: Object.fromEntries((en ?? []).flatMap(m => {
      const q = num(m.quantity); const c = num(m.unit_cost)
      return q !== null && c !== null && c > 0 ? [[m.id as string, Math.round(Math.abs(q) * c * 100) / 100]] : []
    })),
    procedimentos: Object.fromEntries((pr ?? []).map(x => [x.id as string, str(x.name) ?? '']).filter(([, n]) => n)),
    unidadesDosAgendamentos: Object.fromEntries((ag ?? []).map(x => [x.id as string, str(x.branch_id) ?? '']).filter(([, b]) => b)),
    pacotesDeFora: Object.fromEntries((cf ?? []).filter(x => x.de_fora === true).map(x => [x.id as string, true])),
    // O motivo é texto livre: curto na frase, como o do documento.
    motivosDaVendaCancelada: Object.fromEntries([
      ...(pk ?? []).map(x => [x.id as string, str(x.cancelamento_motivo)] as const),
      ...(pc ?? []).map(x => [x.id as string, str(x.cancelamento_motivo)] as const),
      ...(su ?? []).map(x => [x.id as string, str(x.cancel_reason)] as const),
      ...(vp ?? []).map(x => [x.id as string, str(x.estorno_motivo)] as const),
    ].map(([k, m]) => [k, (m?.trim() ?? '').slice(0, 120)]).filter(([, m]) => m)),
    sessoesDoPrePago: Object.fromEntries((su ?? []).map(x => {
      const procedimento = nomeDe((x.procedure_sales as { procedures?: unknown } | null)?.procedures)
      const n = num(x.numero)
      return [x.id as string, `a sessão${n !== null ? ` ${n}` : ''} do pré-pago${procedimento ? ` de ${procedimento}` : ''}`]
    })),
  }
}

/**
 * A26/A27 da 17ª simulação: o que a gravação não guarda e a frase diz, lido
 * agora — o nome da oportunidade e do contato (a auditoria grava `{}` neles,
 * por minimização: o nome se lê como o da cliente), a etapa quando está no
 * registro, o produto do item da comanda, de quem é a comissão paga, a cliente
 * dos pontos e o "Fechar de novo". Tudo pela rede da sessão.
 */
async function nomesDa17(ctx: TenantContext, registros: readonly RegistroDaAuditoria[]): Promise<Partial<NomesDaAuditoria>> {
  const admin = createAdminClient()
  const tenant = ctx.tenantId!
  const ids = (tabela: string) => [...new Set(registros.filter(r => r.tabela === tabela && r.registro_id && UUID.test(r.registro_id)).map(r => r.registro_id!))]
  const leads = ids('leads')
  const contatos = ids('contacts')
  const itens = ids('comanda_itens')
  const pagamentos = ids('commission_payouts')
  const pontos = ids('loyalty_transactions')
  const fechamentos = ids('fechamentos_do_dia')
  // A31 da 18ª: o motivo do cancelamento; A33: de qual é a comissão.
  const cancelados = [...new Set(registros.filter(r => r.tabela === 'appointments' && r.operacao === 'editou'
    && r.depois?.status === 'CANCELLED' && r.registro_id && UUID.test(r.registro_id)).map(r => r.registro_id!))]
  const comissoes = ids('commissions')
  const etapas = [...new Set(registros.filter(r => r.tabela === 'leads').flatMap(r => [r.antes, r.depois])
    .flatMap(x => [x?.crm_stage_id, x?.stage_id]).filter((v): v is string => typeof v === 'string' && UUID.test(v)))]
  // D1 da 62ª: cada lista de ids em lotes (`lerEmLotes`; a lista vazia não consulta).
  const [ld, ct, et, it, po, lt, fe, ca, co] = await Promise.all([
    lerEmLotes(leads, lote => admin.from('leads').select('id, name, contato_id').eq('tenant_id', tenant).in('id', lote), 'ler as oportunidades da auditoria'),
    lerEmLotes(contatos, lote => admin.from('contacts').select('id, name').eq('tenant_id', tenant).in('id', lote), 'ler os contatos da auditoria'),
    lerEmLotes(etapas, lote => admin.from('crm_stages').select('id, name').eq('tenant_id', tenant).in('id', lote), 'ler as etapas da auditoria'),
    lerEmLotes(itens, lote => admin.from('comanda_itens').select('id, product_id').eq('tenant_id', tenant).in('id', lote), 'ler os itens da comanda da auditoria'),
    lerEmLotes(pagamentos, lote => admin.from('commission_payouts').select('id, professional_id').eq('tenant_id', tenant).in('id', lote), 'ler os pagamentos de comissão da auditoria'),
    lerEmLotes(pontos, lote => admin.from('loyalty_transactions').select('id, loyalty_account_id, kind, description').in('id', lote), 'ler os lançamentos de pontos da auditoria'),
    lerEmLotes(fechamentos, lote => admin.from('fechamentos_do_dia').select('id, branch_id, dia, fechado_em, contado_dinheiro, conferido').eq('tenant_id', tenant).in('id', lote),
      'ler os fechamentos da auditoria'),
    lerEmLotes(cancelados, lote => admin.from('appointments').select('id, cancellation_reason, branches!inner(tenant_id)').eq('branches.tenant_id', tenant).in('id', lote),
      'ler os motivos do cancelamento'),
    lerEmLotes(comissoes, lote => admin.from('commissions').select('id, appointment_id, transaction_id, branches!inner(tenant_id)').eq('branches.tenant_id', tenant).in('id', lote),
      'ler as comissões da auditoria'),
  ]) as Record<string, unknown>[][]
  const str = (v: unknown) => (typeof v === 'string' ? v : null)

  // O nome da oportunidade é o dela; sem ele, o do contato dela.
  const contatosDosLeads = (ld ?? []).map(l => str(l.contato_id)).filter((v): v is string => !!v && !contatos.includes(v))
  const contas = [...new Set((lt ?? []).map(l => str(l.loyalty_account_id)).filter((v): v is string => !!v))]
  const produtos = [...new Set((it ?? []).map(i => str(i.product_id)).filter((v): v is string => !!v))]
  const profissionais = [...new Set((po ?? []).map(x => str(x.professional_id)).filter((v): v is string => !!v))]
  const [ct2, contasLidas, pr, us] = await Promise.all([
    lerEmLotes(contatosDosLeads, lote => admin.from('contacts').select('id, name').eq('tenant_id', tenant).in('id', lote), 'ler os contatos das oportunidades'),
    lerEmLotes(contas, lote => admin.from('loyalty_accounts').select('id, client_id').in('id', lote), 'ler as contas de pontos da auditoria'),
    lerEmLotes(produtos, lote => admin.from('products').select('id, name').eq('tenant_id', tenant).in('id', lote), 'ler os produtos da comanda'),
    lerEmLotes(profissionais, lote => admin.from('users').select('id, name').eq('tenant_id', tenant).in('id', lote), 'ler quem recebeu a comissão'),
  ]) as Record<string, unknown>[][]
  const clientesDasContas = [...new Set((contasLidas ?? []).map(x => str(x.client_id)).filter((v): v is string => !!v))]
  // A cliente só sai se for desta rede (a conta de pontos não tem rede própria).
  const cl = await lerEmLotes(clientesDasContas, lote => admin.from('clients').select('id, name').eq('tenant_id', tenant).in('id', lote),
    'ler as clientes dos pontos') as Record<string, unknown>[]

  // A33 da 18ª: a comissão pelo atendimento (a cliente e o procedimento) ou pela venda (a cliente do lançamento).
  const agDasComissoes = [...new Set((co ?? []).map(x => str(x.appointment_id)).filter((v): v is string => !!v))]
  const lcDasComissoes = [...new Set((co ?? []).filter(x => !x.appointment_id).map(x => str(x.transaction_id)).filter((v): v is string => !!v))]
  const [agc, lcc] = await Promise.all([
    lerEmLotes(agDasComissoes, lote => admin.from('appointments').select('id, clients(name), procedures(name), branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler os atendimentos das comissões'),
    lerEmLotes(lcDasComissoes, lote => admin.from('financial_transactions').select('id, clients(name), branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenant).in('id', lote), 'ler as vendas das comissões'),
  ]) as Record<string, unknown>[][]
  const nomeDe = (x: unknown) => str((x as { name?: unknown } | null)?.name)
  const atendimentoDa = new Map((agc ?? []).map(a => {
    const cli = nomeDe(a.clients); const proc = nomeDe(a.procedures)
    return [a.id as string, cli ? `do atendimento de ${cli}${proc ? ` (${proc})` : ''}` : proc ? `do atendimento (${proc})` : 'de um atendimento'] as const
  }))
  const vendaDa = new Map((lcc ?? []).map(l => [l.id as string, nomeDe(l.clients) ? `da venda a ${nomeDe(l.clients)}` : 'de uma venda'] as const))
  const comissoesLidas = Object.fromEntries((co ?? []).map(x => [x.id as string,
    (str(x.appointment_id) && atendimentoDa.get(str(x.appointment_id)!)) || (str(x.transaction_id) && vendaDa.get(str(x.transaction_id)!)) || '',
  ]).filter(([, n]) => n))

  const nome = (xs: Record<string, unknown>[] | null | undefined) => new Map((xs ?? []).map(x => [x.id as string, str(x.name) ?? '']))
  const nomeDoContato = new Map([...nome(ct), ...nome(ct2)])
  const nomeDoProduto = nome(pr)
  const nomeDoMembro = nome(us)
  const nomeDaCliente = nome(cl)
  const clienteDaConta = new Map((contasLidas ?? []).map(x => [x.id as string, str(x.client_id)]))

  // O "Fechar de novo": outro fechamento do mesmo dia e unidade, antes deste.
  const fechamentosLidos = (fe ?? []) as { id: string; branch_id: string; dia: string; fechado_em: string; contado_dinheiro?: unknown; conferido?: Record<string, unknown> | null }[]
  // A33 da 19ª: o conferido de cada fechamento ("Fechou de novo o dia … (conferido: …)").
  const conferidosDoFechamento = Object.fromEntries(fechamentosLidos
    .map(f => [f.id, conferidoDoFechamento(f.contado_dinheiro ?? null, f.conferido ?? null)] as const).filter(([, t]) => t))
  const fechamentosDeNovo: Record<string, boolean> = {}
  if (fechamentosLidos.length) {
    // D1 da 62ª: as unidades e os dias de cada lote de fechamentos (as listas vão na URL).
    const fechamentoPorId = new Map(fechamentosLidos.map(f => [f.id, f]))
    const doMesmoDia = await lerEmLotes(fechamentosLidos.map(f => f.id), lote => {
      const doLote = lote.map(id => fechamentoPorId.get(id)!)
      return admin.from('fechamentos_do_dia').select('id, branch_id, dia, fechado_em').eq('tenant_id', tenant)
        .in('branch_id', [...new Set(doLote.map(f => f.branch_id))]).in('dia', [...new Set(doLote.map(f => f.dia))])
    }, 'ler os fechamentos do mesmo dia') as { id: string; branch_id: string; dia: string; fechado_em: string }[]
    for (const f of fechamentosLidos) {
      fechamentosDeNovo[f.id] = doMesmoDia.some(o => o.id !== f.id && o.branch_id === f.branch_id && o.dia === f.dia && o.fechado_em < f.fechado_em)
    }
  }

  return {
    oportunidades: Object.fromEntries((ld ?? []).map(l => [l.id as string, str(l.name)?.trim() || nomeDoContato.get(str(l.contato_id) ?? '') || ''])
      .filter(([, n]) => n)),
    contatos: Object.fromEntries([...nome(ct)].filter(([, n]) => n)),
    etapas: Object.fromEntries([...nome(et)]),
    itensDaComanda: Object.fromEntries((it ?? []).map(i => [i.id as string, nomeDoProduto.get(str(i.product_id) ?? '') ?? '']).filter(([, n]) => n)),
    pagamentosDeComissao: Object.fromEntries((po ?? []).map(x => [x.id as string, nomeDoMembro.get(str(x.professional_id) ?? '') ?? '']).filter(([, n]) => n)),
    clientesDosPontos: Object.fromEntries((lt ?? []).map(l => [l.id as string, nomeDaCliente.get(clienteDaConta.get(str(l.loyalty_account_id) ?? '') ?? '') ?? '']).filter(([, n]) => n)),
    // P4 da 37ª (AD-08): o motivo do ajuste de pontos (texto livre: curto na frase), só o da cliente desta rede.
    motivosDosPontos: Object.fromEntries((lt ?? [])
      .filter(l => str(l.kind) === 'AJUSTE' && nomeDaCliente.get(clienteDaConta.get(str(l.loyalty_account_id) ?? '') ?? ''))
      .map(l => [l.id as string, (str(l.description)?.trim() ?? '').slice(0, 120)]).filter(([, m]) => m)),
    fechamentosDeNovo,
    conferidosDoFechamento,
    // O motivo é texto livre de quem cancelou: curto na frase.
    motivosDoCancelamento: Object.fromEntries((ca ?? []).map(a => [a.id as string, (str(a.cancellation_reason)?.trim() ?? '').slice(0, 120)]).filter(([, m]) => m)),
    comissoes: comissoesLidas,
  }
}

/**
 * As pessoas do filtro "Quem", em ordem de nome. Quem é da rede inteira lê
 * todos os membros. Quem tem unidades lê quem AGIU nelas — as linhas que ela
 * alcança (D7 da 15ª simulação: a lista eram os membros com `branch_id` nas
 * unidades dela, e quem tem "A rede inteira" não aparecia, com as ações dele
 * na tela).
 */
export async function pessoasDaAuditoria(ctx: TenantContext): Promise<{ id: string; name: string }[]> {
  assertAuditoria(ctx)
  const minhas = unidadesDoContexto(ctx)
  const admin = createAdminClient()
  if (minhas !== null) {
    if (minhas.length === 0) return []
    const lidas = await ler(admin.rpc('auditoria_pessoas_das_unidades', { p_tenant: ctx.tenantId!, p_unidades: minhas }),
      'ler quem agiu nas unidades') as { id: string; name: string | null }[] | null
    return (lidas ?? []).map(u => ({ id: u.id, name: u.name ?? '' }))
  }
  const todas = await lerTodas<{ id: string; name: string | null }>((de, ate) =>
    admin.from('users').select('id, name').eq('tenant_id', ctx.tenantId!).order('name').order('id').range(de, ate),
  'ler a equipe da auditoria')
  return todas.map(u => ({ id: u.id, name: u.name ?? '' }))
}

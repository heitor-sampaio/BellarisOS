import 'server-only'
import { z } from 'zod/v4'
import { alcancaUnidade } from '@/lib/auth'
import { getCachedNetworkBranches, filtroDeQuemAtendeNaUnidade } from '@/lib/cached-queries'
import { ler } from '@/lib/db'
import { BUSINESS_TZ } from '@/lib/datetime'
import { contemSemAcento, semAcento } from '@/lib/texto'
import { fusoDaUnidade, fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
export { BUSINESS_TZ }
export { partesDaData, janelaDoDia, instanteDe, hojeNoFuso, horaAgoraNoFuso, quandoLegivel } from '@/lib/copilot/ferramentas/datas'
import { rotaNoPortal } from '@/lib/rotas'
import type { ContextoDaFerramenta } from '@/lib/copilot/ferramentas/tipos'
import { comPrecoDaUnidade } from '@/lib/procedimentos/preco-na-unidade'

/**
 * O que as ferramentas do Copilot dividem: a unidade (sempre dentro da
 * abrangência da pessoa), as datas no fuso da unidade (F62b — `fusoDe`) e os
 * links no portal em que a pessoa está.
 */

export const UUID = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'id inválido')
export const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data no formato AAAA-MM-DD')
export const HORA = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'hora no formato HH:MM')

/**
 * O nome dito na conversa contra o gravado: sem acento e sem caixa, a regra da
 * busca (docs/regras/busca.md). "criolipolise" acha a "Criolipólise" — até
 * 16/12 (CF2) o Copilot dizia que o procedimento não existia.
 */
const igualSemAcento = (a: string, b: string) => semAcento(a).trim() === semAcento(b).trim()
export const casaSemAcento = (nome: string, pedido: string) => contemSemAcento([nome], pedido)

/**
 * O mesmo numa consulta ao banco (o `ilike` distingue o acento): a letra que
 * pode ter acento vira curinga, e quem chama lê TODAS as que casam e confirma
 * com `casaSemAcento` ("ana" vira "_n_": um lote cortado esconderia a Ana).
 */
export function padraoSemAcento(pedido: string): string {
  return `%${semAcento(pedido.replace(/[%_\\]/g, '').trim()).replace(/[aeiouc]/g, '_')}%`
}

/**
 * Um texto do pedido com a recusa em PORTUGUÊS (a do zod, "Too big: expected
 * string to have <=80 characters", ia ao modelo — e à pessoa). O limite é o
 * da tela do mesmo gesto ou do registro; o texto que a tela grava sem limite
 * não leva `max` (o Heitor, 25/11: "Se não for impossível, ainda que
 * improvável, pode ser feito."). `seCurto`/`seLongo`: a frase da tela, quando
 * ela tem uma.
 */
export function texto(a: { min?: number; max?: number; seCurto?: string; seLongo?: string } = {}) {
  let s = z.string()
  if (a.min) s = s.min(a.min, a.seCurto ?? `Pelo menos ${a.min} ${a.min === 1 ? 'caractere' : 'caracteres'}.`)
  if (a.max) s = s.max(a.max, a.seLongo ?? `No máximo ${a.max} caracteres.`)
  return s
}

export interface Unidade { id: string; name: string }

/** As unidades ativas da rede. */
export async function unidadesDaRede(c: ContextoDaFerramenta): Promise<Unidade[]> {
  return (await getCachedNetworkBranches(c.ctx.tenantId!) as Unidade[]) ?? []
}

/**
 * A unidade de que a ferramenta fala, sempre dentro da abrangência da pessoa
 * (o pedido não vence a abrangência). Quem é da rede escolhe por id ou nome;
 * sem escolha, null (= todas), ou a única, quando a rede tem uma só. Quem tem
 * unidades (EQ1a — uma ou várias) escolhe entre AS DELA; sem escolha, fica na
 * unidade em que está (a da página). Pedir uma de fora é recusado com o
 * motivo — não vira a dela calado (princípio 3, CP1).
 */
export async function resolverUnidade(
  c: ContextoDaFerramenta, pedido?: string | null,
  /**
   * `paraLer`: a LEITURA sem unidade no pedido é em todas as unidades da
   * pessoa (D4 da 18ª: a Júlia, de Derby e Casa Forte, na tela de Derby, não
   * achava o agendamento de Casa Forte) — devolve null, e `idsDasUnidades`
   * dá as dela. Sem ele (o agendar e as outras gravações), fica a da tela.
   */
  opcoes: { exigir?: boolean; paraLer?: boolean } = {},
): Promise<{ unidade: Unidade | null } | { erro: string }> {
  const todas = await unidadesDaRede(c)
  if (pedido) {
    const achada = todas.find(u => u.id === pedido) ?? todas.find(u => igualSemAcento(u.name, pedido))
      ?? todas.filter(u => casaSemAcento(u.name, pedido)).at(0)
    const minhas = c.ctx.branchId ? todas.filter(u => alcancaUnidade(c.ctx, u.id)) : todas
    if (!achada) return { erro: `Unidade "${pedido}" não encontrada. Unidades: ${minhas.map(u => u.name).join(', ')}.` }
    if (!alcancaUnidade(c.ctx, achada.id)) {
      return { erro: `Essa unidade está fora do seu alcance. As suas: ${minhas.map(u => u.name).join(', ') || 'nenhuma ativa'}.` }
    }
    return { unidade: achada }
  }
  if (c.ctx.branchId) {
    if (opcoes.paraLer && todas.filter(u => alcancaUnidade(c.ctx, u.id)).length > 1) return { unidade: null }
    const propria = todas.find(u => u.id === c.ctx.branchId)
    return propria ? { unidade: propria } : { erro: 'A sua unidade não está ativa.' }
  }
  if (todas.length === 1) return { unidade: todas[0]! }
  if (opcoes.exigir) return { erro: `Qual unidade? ${todas.map(u => u.name).join(', ')}.` }
  return { unidade: null }
}

/**
 * Os ids das unidades que a consulta alcança: a escolhida, ou todas as da
 * pessoa — as ativas que ela alcança (`ctx.unidades`; a rede inteira, todas).
 */
export async function idsDasUnidades(c: ContextoDaFerramenta, unidade: Unidade | null): Promise<string[]> {
  if (unidade) return [unidade.id]
  const todas = await unidadesDaRede(c)
  if (c.ctx.branchId) {
    const minhas = todas.filter(u => alcancaUnidade(c.ctx, u.id)).map(u => u.id)
    return minhas.length ? minhas : [c.ctx.branchId]
  }
  return todas.map(u => u.id)
}

/** Onde a leitura procurou, em texto: "Derby, Casa Forte" (D4 da 18ª — o "não encontrei" diz onde). */
export async function ondeProcurou(c: ContextoDaFerramenta, ids: readonly string[]): Promise<string> {
  const todas = await unidadesDaRede(c)
  const nomes = ids.map(id => todas.find(u => u.id === id)?.name).filter((n): n is string => !!n)
  if (!c.ctx.branchId && nomes.length === todas.length && nomes.length > 1) return `todas as unidades (${nomes.join(', ')})`
  return nomes.join(', ')
}

/**
 * O relógio do portal em que a pessoa está (F62b) — o mesmo do FusoProvider
 * da tela: a unidade fixa dela; no portal de uma unidade, o dela; no da rede,
 * o fuso comum (`fusoDaRede`: com fusos diferentes, Brasília).
 */
export async function fusoDoPortal(c: ContextoDaFerramenta): Promise<string> {
  const tenant = c.ctx.tenantId
  if (c.ctx.branchId) return fusoDaUnidade(tenant, c.ctx.branchId)
  if (c.slugDoPortal) {
    const u = (await getCachedNetworkBranches(tenant!) as (Unidade & { slug?: string })[] ?? []).find(b => b.slug === c.slugDoPortal)
    if (u) return fusoDaUnidade(tenant, u.id)
  }
  return fusoDaRede(tenant)
}

/** O fuso de que a ferramenta fala: o da unidade (a escolhida, a do registro); sem ela, o do portal. */
export async function fusoDe(c: ContextoDaFerramenta, unidadeId?: string | null): Promise<string> {
  return unidadeId ? fusoDaUnidade(c.ctx.tenantId, unidadeId) : fusoDoPortal(c)
}

/** O fuso de cada unidade da lista — o "quando" de cada linha é o da unidade dela. */
export async function fusosPorUnidade(c: ContextoDaFerramenta, ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))]
  return new Map(await Promise.all(unicos.map(async id => [id, await fusoDaUnidade(c.ctx.tenantId, id)] as const)))
}

export function dinheiro(v: number | null | undefined): string {
  return (Number(v ?? 0)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Um endereço no portal em que a pessoa está (`lib/rotas`). */
export function rota(c: ContextoDaFerramenta, sufixo: string): string {
  return rotaNoPortal(c.pagina, c.slugDoPortal, sufixo)
}

/** Nome por id, num lote (profissionais, procedimentos, unidades, clientes). */
export async function nomesPorId(c: ContextoDaFerramenta, tabela: 'users' | 'procedures' | 'clients' | 'branches' | 'rooms', ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))]
  if (!unicos.length) return new Map()
  const linhas = await ler(c.admin.from(tabela).select('id, name').in('id', unicos), `ler os nomes (${tabela})`) as { id: string; name: string }[] | null
  return new Map((linhas ?? []).map(l => [l.id, l.name]))
}

/** O texto curto do status do agendamento. */
export const STATUS_DO_AGENDAMENTO: Record<string, string> = {
  SCHEDULED: 'agendado', CONFIRMED: 'confirmado', ARRIVED: 'check-in', IN_PROGRESS: 'em atendimento',
  COMPLETED: 'concluído', CANCELLED: 'cancelado', NO_SHOW: 'faltou',
}

/** A situação como cabe depois de "Este agendamento está…" (o rótulo da lista diria "está check-in"). */
export const SITUACAO_NA_FRASE: Record<string, string> = {
  SCHEDULED: 'agendado', CONFIRMED: 'confirmado', ARRIVED: 'com o check-in feito', IN_PROGRESS: 'em atendimento',
  COMPLETED: 'concluído', CANCELLED: 'cancelado', NO_SHOW: 'marcado como falta',
}

/** A origem do agendamento como a tela a diz (Relatórios → Agenda), para o Copilot não repetir o código (A20 da 30ª). */
export const ORIGEM_DO_AGENDAMENTO: Record<string, string> = {
  INTERNAL: 'pela equipe', ONLINE: 'online', CLIENT_APP: 'app da cliente', COMMERCIAL: 'comercial',
}

/**
 * Acha o profissional pelo id ou pelo nome, entre quem atende (`provides_services`)
 * na rede — e, quando a unidade é dada, quem a tem marcada no "Atende" (decisão
 * 2 do Heitor sobre a 8ª simulação: `filtroDeQuemAtendeNaUnidade`).
 */
export async function resolverProfissional(
  c: ContextoDaFerramenta, pedido: string, unidadeId?: string | null,
): Promise<{ id: string; name: string; branch_id: string | null } | { erro: string }> {
  let q = c.admin.from('users').select('id, name, branch_id')
    .eq('tenant_id', c.ctx.tenantId!).eq('is_active', true).eq('provides_services', true)
  if (unidadeId) q = q.or(filtroDeQuemAtendeNaUnidade(unidadeId))
  const todos = (await ler(q.limit(200), 'ler os profissionais') as { id: string; name: string; branch_id: string | null }[] | null) ?? []
  const exatos = todos.filter(u => u.id === pedido || igualSemAcento(u.name, pedido))
  const parecidos = exatos.length ? exatos : todos.filter(u => casaSemAcento(u.name, pedido))
  if (parecidos.length === 1) return parecidos[0]!
  if (!parecidos.length) return { erro: `Profissional "${pedido}" não encontrado. Quem atende: ${todos.map(u => u.name).slice(0, 20).join(', ') || 'ninguém cadastrado'}.` }
  return { erro: `Mais de um profissional com "${pedido}": ${parecidos.map(u => u.name).join(', ')}. Qual?` }
}

/**
 * A31 da 21ª: quem tem o ACESSO DESATIVADO, pelo nome (só para LER os
 * agendamentos que seguem com essa pessoa — gravar continua só com quem atende).
 * Um só, ou nada.
 */
export async function membroDesativado(c: ContextoDaFerramenta, pedido: string): Promise<{ id: string; name: string } | null> {
  const todos = (await ler(c.admin.from('users').select('id, name')
    .eq('tenant_id', c.ctx.tenantId!).eq('is_active', false).limit(300), 'ler quem foi desativado') as { id: string; name: string }[] | null) ?? []
  const exatos = todos.filter(u => u.id === pedido || igualSemAcento(u.name, pedido))
  const parecidos = exatos.length ? exatos : todos.filter(u => casaSemAcento(u.name, pedido))
  return parecidos.length === 1 ? parecidos[0]! : null
}

/** Nome e situação de cada membro, num lote — o "(acesso desativado)" da lista (A31 da 21ª). */
export async function membrosPorId(c: ContextoDaFerramenta, ids: (string | null | undefined)[]): Promise<Map<string, { name: string; ativo: boolean }>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))]
  if (!unicos.length) return new Map()
  const linhas = await ler(c.admin.from('users').select('id, name, is_active').in('id', unicos), 'ler os nomes (users)') as { id: string; name: string; is_active: boolean | null }[] | null
  return new Map((linhas ?? []).map(l => [l.id, { name: l.name, ativo: l.is_active !== false }]))
}

/**
 * Acha um membro ATIVO da equipe da rede pelo id ou pelo nome — o responsável
 * da oportunidade (a lista do modal: qualquer membro ativo, atenda ou não).
 */
export async function resolverMembro(
  c: ContextoDaFerramenta, pedido: string,
): Promise<{ id: string; name: string } | { erro: string }> {
  const todos = (await ler(c.admin.from('users').select('id, name')
    .eq('tenant_id', c.ctx.tenantId!).eq('is_active', true).limit(300), 'ler a equipe') as { id: string; name: string }[] | null) ?? []
  const exatos = todos.filter(u => u.id === pedido || igualSemAcento(u.name, pedido))
  const parecidos = exatos.length ? exatos : todos.filter(u => casaSemAcento(u.name, pedido))
  if (parecidos.length === 1) return parecidos[0]!
  if (!parecidos.length) return { erro: `Ninguém ativo na equipe com "${pedido}".` }
  return { erro: `Mais de uma pessoa com "${pedido}": ${parecidos.slice(0, 10).map(u => u.name).join(', ')}. Qual?` }
}

/**
 * Os procedimentos ativos que a unidade OFERECE: os dela, os da rede sem
 * disponibilidade cadastrada, e os da rede com a unidade na disponibilidade
 * (`procedure_branch_availability` — a regra do quadro e da busca universal).
 */
export async function procedimentosDaUnidade(c: ContextoDaFerramenta, unidadeId?: string | null, busca?: string) {
  let q = c.admin.from('procedures').select('id, name, category, duration_min, price, branch_id, procedure_branch_availability(branch_id)')
    .eq('tenant_id', c.ctx.tenantId!).eq('is_active', true).order('name').limit(300)
  if (unidadeId) q = q.or(`branch_id.is.null,branch_id.eq.${unidadeId}`)
  if (busca) q = q.ilike('name', padraoSemAcento(busca))
  const todos = ((await ler(q, 'ler os procedimentos') as {
    id: string; name: string; category: string | null; duration_min: number; price: number; branch_id: string | null
    procedure_branch_availability: { branch_id: string }[] | null
  }[] | null) ?? []).filter(p => !busca || casaSemAcento(p.name, busca))
  const oferecidos = todos.filter(p => {
    if (!unidadeId) return true
    const av = p.procedure_branch_availability ?? []
    return !av.length || av.some(a => a.branch_id === unidadeId)
  })
  // O preço DA UNIDADE, quando ela tem um (D2 da 9ª): o que o cartão diz é o que o núcleo grava.
  return comPrecoDaUnidade(c.admin, unidadeId, oferecidos)
}

/** Acha o procedimento ativo pelo id ou pelo nome (entre os que a unidade oferece). */
export async function resolverProcedimento(
  c: ContextoDaFerramenta, pedido: string, unidadeId?: string | null,
): Promise<{ id: string; name: string; duration_min: number; price: number } | { erro: string }> {
  const todos = await procedimentosDaUnidade(c, unidadeId)
  const exatos = todos.filter(x => x.id === pedido || igualSemAcento(x.name, pedido))
  const parecidos = exatos.length ? exatos : todos.filter(x => casaSemAcento(x.name, pedido))
  if (parecidos.length === 1) return parecidos[0]!
  if (!parecidos.length) return { erro: `Procedimento "${pedido}" não encontrado.` }
  return { erro: `Mais de um procedimento com "${pedido}": ${parecidos.slice(0, 10).map(x => x.name).join(', ')}. Qual?` }
}

/**
 * Acha a sala ATIVA da unidade pelo id ou pelo nome (A1 da 27ª; princípio 3:
 * "agende na Sala 1" ia para a observação, e o agendamento ficava sem sala).
 * O nome exato (sem caixa nem acento) vence o parecido: "Sala 1" não é a
 * "Sala 10". Se ela serve ao procedimento, confere `conferirPecasDoAgendamento`.
 */
export async function resolverSala(
  c: ContextoDaFerramenta, pedido: string, unidadeId: string,
): Promise<{ id: string; name: string } | { erro: string }> {
  const salas = ((await ler(c.admin.from('rooms').select('id, name')
    .eq('branch_id', unidadeId).eq('is_active', true).order('name'), 'ler as salas da unidade')) ?? []) as { id: string; name: string }[]
  const exatos = salas.filter(s => s.id === pedido || igualSemAcento(s.name, pedido))
  const parecidos = exatos.length ? exatos : salas.filter(s => casaSemAcento(s.name, pedido))
  if (parecidos.length === 1) return { id: parecidos[0]!.id, name: parecidos[0]!.name }
  if (!salas.length) return { erro: 'Esta unidade não tem sala cadastrada.' }
  if (!parecidos.length) return { erro: `Sala "${pedido}" não encontrada nesta unidade. As salas daqui: ${salas.map(s => s.name).join(', ')}.` }
  return { erro: `Mais de uma sala com "${pedido}": ${parecidos.map(s => s.name).join(', ')}. Qual?` }
}

/** Acha o cliente ativo pelo id, ou pelo nome/telefone (tem de ser um só). */
export async function resolverCliente(
  c: ContextoDaFerramenta, pedido: string,
  /** Para GRAVAR: cliente inativo (ou anonimizado pela LGPD) não se agenda nem se edita. */
  opcoes: { apenasAtivos?: boolean } = {},
): Promise<{ id: string; name: string; phone: string | null } | { erro: string }> {
  const id = UUID.safeParse(pedido)
  if (id.success) {
    let q = c.admin.from('clients').select('id, name, phone').eq('id', pedido).eq('tenant_id', c.ctx.tenantId!)
    if (opcoes.apenasAtivos) q = q.eq('is_active', true)
    const um = await ler(q.maybeSingle(), 'ler o cliente') as { id: string; name: string; phone: string | null } | null
    return um ?? { erro: opcoes.apenasAtivos ? 'Cliente não encontrado (ou inativo).' : 'Cliente não encontrado.' }
  }
  const termo = pedido.trim()
  const digitos = termo.replace(/\D/g, '')
  const letras = /\p{L}/u.test(termo)
  // Telefone: por DÍGITOS, no banco (cliente_por_telefone) — o telefone é
  // gravado como foi digitado, com ou sem máscara.
  if (!letras && digitos.length >= 10) {
    const { data: achado, error } = await c.admin.rpc('cliente_por_telefone', { p_tenant: c.ctx.tenantId!, p_digitos: digitos })
    if (error) return { erro: 'Não consegui procurar o cliente agora.' }
    if (!achado) return { erro: `Nenhum cliente com o telefone ${termo}.` }
    return await ler(c.admin.from('clients').select('id, name, phone').eq('id', achado as string).single(), 'ler o cliente') as { id: string; name: string; phone: string | null }
  }
  // O nome pela regra ÚNICA da busca de cliente (D6 da 8ª; C5, F70): sem
  // acento, as palavras em qualquer ordem — "Zelia" acha a "Zélia". Era um
  // `ilike` no nome cru.
  const achados = (await ler(c.admin.rpc('buscar_clientes', { p_tenant: c.ctx.tenantId!, p_termo: termo, p_limite: 6 }),
    'procurar o cliente') as { id: string; name: string; phone: string | null }[] | null) ?? []
  if (achados.length === 1) return achados[0]!
  if (!achados.length) return { erro: `Nenhum cliente com "${termo}".` }
  const exato = achados.filter(a => igualSemAcento(a.name, termo))
  if (exato.length === 1) return exato[0]!
  return { erro: `Mais de um cliente com "${termo}": ${achados.map(a => `${a.name}${a.phone ? ` (${a.phone})` : ''} [id ${a.id}]`).join('; ')}. Qual?` }
}

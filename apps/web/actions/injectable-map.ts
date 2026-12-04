'use server'

import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, alcancaUnidade, alcancaOAgendamento, assertRecurso, can } from '@/lib/auth'
import { registrarAcessoAoProntuario } from '@/lib/prontuario/acessos'
import { mapaAoAlcance, mapaDoTenant, produtosDoMapaDaRede } from '@/lib/injetaveis/alcance'
import { recusaDaMedidaDosPontos } from '@/lib/injetaveis/medida-do-ponto'
import { agendamentoAoAlcance } from '@/lib/appointments/alteracoes'
import { createAdminClient } from '@/lib/supabase/admin'
import { emitirEventoClinico } from '@/lib/events/clinico'
import { EVENTOS } from '@estetica-os/types'
import { injectableTotals, emptyInjectableMap, type InjectableMapValue } from '@/lib/anamnesis'
import { ler, lerTodas, mensagemDoErro } from '@/lib/db'
import { textoDoPlanejamentoVazio, perguntaDoPlanejamentoVazio } from '@/lib/atendimento/retrato-dos-injetaveis'
import { fichaDaConclusao } from '@/lib/atendimento/ficha-da-conclusao'
import { pontosDeOutroAtendimento, pontosDaAplicacao, aplicadoAoRegistrar } from '@/lib/injetaveis/aplicacao-do-atendimento'

/**
 * Planejamento de injetáveis.
 *
 * Começou como um campo dentro da ficha de UM atendimento: no atendimento
 * seguinte recomeçava do zero. Virou um mapa vivo por cliente. Desde 2026-09-18
 * é um **planejamento com nome**, no mesmo desenho do plano de tratamento:
 *
 *   • tem nome próprio e é achado por ele;
 *   • o cliente é OPCIONAL — dá para planejar avulso (avaliação por foto,
 *     orçamento no balcão) e ligar depois;
 *   • um cliente pode ter vários ao longo do tempo.
 *
 * E as APLICAÇÕES, que são outra coisa: cópia congelada do que foi aplicado num
 * atendimento, documento de prontuário, nunca reescrita. Por isso registrar
 * aplicação exige cliente, mesmo que planejar não exija.
 *
 * Quem grava (criar, salvar, renomear, ligar a cliente, registrar a aplicação)
 * é quem realiza o atendimento: o Atendimento em Gerenciar (o Heitor,
 * 2026-11-23: "o mapa de injetaveis é pra quem realiza atendimento"). Ver os
 * planejamentos e as aplicações é do Prontuário em Ver — o mapa é clínico.
 */

export interface AplicacaoInjetavel {
  id:             string
  appointmentId:  string | null
  /** O planejamento de onde veio (D14 da 9ª: uma aplicação por mapa por atendimento). */
  mapId:          string | null
  appliedAt:      string
  profissional:   string | null
  notes:          string | null
  mapa:           InjectableMapValue
  totais:         { product: string; unit: string; planned: number; applied: number }[]
}

/** Um planejamento aberto para edição. */
export interface PlanejamentoInjetavel {
  id:          string
  nome:        string
  clientId:    string | null
  clientName:  string | null
  unidade:     string | null
  mapa:        InjectableMapValue
  aplicacoes:  AplicacaoInjetavel[]
}

/** Uma linha da lista de Injetáveis. */
export interface MapaNaLista {
  id:           string
  nome:         string
  clientId:     string | null
  clientName:   string | null
  clientPhone:  string | null
  unidade:      string | null
  pontos:       number
  produtos:     string[]
  atualizadoEm: string | null
  /** Última aplicação registrada — o que separa "planejado" de "aplicado". */
  ultimaAplicacao: string | null
  aplicacoes:      number
  /** D6 da 7ª: tem a aplicação do atendimento aberto (só na lista do atendimento). */
  aplicadoNesteAtendimento?: boolean
}

const SEM_NOME = 'Planejamento sem nome'

/** Confere que o cliente é do tenant de quem chama. */
async function clienteDoTenant(
  admin: ReturnType<typeof createAdminClient>,
  clientId: string,
  tenantId: string,
) {
  const data = await ler(admin
    .from('clients')
    .select('id, tenant_id')
    .eq('id', clientId)
    .maybeSingle(), 'buscar o cliente')
  return data && data.tenant_id === tenantId ? data : null
}

/**
 * Cria um planejamento. Sem cliente é planejamento avulso — é só o nome que o
 * identifica até alguém ligá-lo a uma pessoa.
 */
export async function criarPlanejamentoInjetavel({
  nome, clientId = null, branchId = null,
}: {
  nome:      string
  clientId?: string | null
  branchId?: string | null
}): Promise<{ id?: string; error?: string; reaproveitado?: boolean }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'atendimento', 'MANAGE')
  // E o Prontuário em Ver: quem grava vê as aplicações anteriores (o Heitor, 23/11, "3 - ok").
  assertPermission(ctx, 'medical_records', 'VIEW')
  assertRecurso(ctx, 'injetaveis')
  const admin = createAdminClient()

  const titulo = nome.trim()
  if (!titulo) return { error: 'Dê um nome ao planejamento.' }

  // A unidade vem do navegador: da rede e ao alcance (§11). Até 2026-09-28
  // era gravada como chegava.
  if (branchId) {
    const daRede = await ler(admin.from('branches').select('id')
      .eq('id', branchId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade')
    if (!daRede || !alcancaUnidade(ctx, branchId)) return { error: 'Unidade não encontrada.' }
  }

  // A unidade do planejamento é a de onde ele está sendo feito; feito na rede
  // (sem unidade no endereço), é da rede — nunca a de cadastro da cliente: a
  // ficha é da REDE (H16; auditoria das regras, 18/11). A aplicação leva a
  // unidade do ATENDIMENTO em que acontece.
  const unidadeId = branchId || ctx.branchId || null
  if (clientId) {
    const cliente = await clienteDoTenant(admin, clientId, ctx.tenantId!)
    if (!cliente) return { error: 'Cliente não encontrado.' }

    // A35 da 7ª simulação: cada clique em "Novo planejamento" criava um vazio
    // (4 na ficha da Ana, com 15 s de intervalo). A cliente que já tem um
    // planejamento VAZIO (sem ponto e sem aplicação) recebe ele de volta.
    const vazio = await planejamentoVazioDaCliente(admin, ctx.tenantId!, clientId)
    if (vazio) return { id: vazio, reaproveitado: true }
  }

  const { data, error } = await admin
    .from('injectable_maps')
    .insert({
      tenant_id:  ctx.tenantId!,
      client_id:  clientId,
      branch_id:  unidadeId,
      name:       titulo,
      view:       'front',
      points:     [],
      updated_by: ctx.internalUserId,
    })
    .select('id')
    .single()

  if (error || !data) return { error: `Erro ao criar o planejamento: ${error?.message}` }

  revalidatePath('/admin/injetaveis')
  return { id: data.id as string }
}

/** O planejamento da cliente sem nenhum ponto e sem aplicação (o mais recente), ou nulo (A35). */
async function planejamentoVazioDaCliente(admin: ReturnType<typeof createAdminClient>, tenantId: string, clientId: string): Promise<string | null> {
  const mapas = (await ler(admin.from('injectable_maps').select('id, points')
    .eq('tenant_id', tenantId).eq('client_id', clientId)
    .order('updated_at', { ascending: false }).limit(50), 'buscar os planejamentos da cliente') as { id: string; points: unknown }[] | null) ?? []
  const vazios = mapas.filter(m => !Array.isArray(m.points) || m.points.length === 0).map(m => m.id)
  if (!vazios.length) return null
  const aplicados = new Set(((await ler(admin.from('injectable_applications').select('map_id')
    .in('map_id', vazios), 'buscar as aplicações dos planejamentos') as { map_id: string }[] | null) ?? []).map(a => a.map_id))
  return vazios.find(id => !aplicados.has(id)) ?? null
}

/** Um planejamento com o mapa e as aplicações do cliente dele. */
export async function getPlanejamentoInjetavel(mapId: string): Promise<{
  planejamento?: PlanejamentoInjetavel
  error?: string
}> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'medical_records', 'VIEW')
  const admin = createAdminClient()

  const { data, error } = await admin
    .from('injectable_maps')
    .select('id, tenant_id, branch_id, name, client_id, updated_by, view, points, clients(name), branches(name)')
    .eq('id', mapId)
    .maybeSingle()

  if (error) return { error: `Não foi possível abrir o planejamento: ${error.message}` }
  if (!data || data.tenant_id !== ctx.tenantId || !mapaAoAlcance(ctx, data.branch_id as string | null)) {
    return { error: 'Planejamento não encontrado.' }
  }

  const clientId = (data.client_id as string | null) ?? null
  // O mapa é clínico: quem o abriu fica registrado (CLAUDE.md §14; ATD-P09).
  if (clientId) await registrarAcessoAoProntuario(ctx, clientId, 'injetaveis', data.id as string)

  // As aplicações são do CLIENTE, não do planejamento: quem abre um mapa novo
  // precisa ver o que já foi aplicado antes, senão planeja em cima do escuro.
  const aplicacoes = clientId ? await aplicacoesDoCliente(admin, clientId) : []

  return {
    planejamento: {
      id:         data.id as string,
      nome:       (data.name as string | null) ?? SEM_NOME,
      clientId,
      clientName: (data.clients as { name?: string } | null)?.name ?? null,
      unidade:    (data.branches as { name?: string } | null)?.name ?? null,
      mapa: {
        ...emptyInjectableMap(),
        view:   (data.view as InjectableMapValue['view']) ?? 'front',
        points: (data.points as InjectableMapValue['points']) ?? [],
      },
      aplicacoes,
    },
  }
}

async function aplicacoesDoCliente(
  admin: ReturnType<typeof createAdminClient>,
  clientId: string,
): Promise<AplicacaoInjetavel[]> {
  const data = await ler(admin
    .from('injectable_applications')
    .select('id, appointment_id, map_id, applied_at, notes, view, points, totals, users(name)')
    .eq('client_id', clientId)
    .order('applied_at', { ascending: false }), 'carregar as aplicações')

  type AplicacaoLida = {
    id: string; appointment_id: string | null; map_id: string | null; applied_at: string; notes: string | null
    view: unknown; points: unknown; totals: unknown; users: { name?: string } | null
  }
  return ((data ?? []) as unknown as AplicacaoLida[]).map(a => ({
    id:            a.id as string,
    appointmentId: (a.appointment_id as string | null) ?? null,
    mapId:         a.map_id ?? null,
    appliedAt:     a.applied_at as string,
    profissional:  (a.users as { name?: string } | null)?.name ?? null,
    notes:         (a.notes as string | null) ?? null,
    mapa: {
      ...emptyInjectableMap(),
      view:   (a.view as InjectableMapValue['view']) ?? 'front',
      points: (a.points as InjectableMapValue['points']) ?? [],
    },
    totais: (a.totals as AplicacaoInjetavel['totais']) ?? [],
  }))
}

/** Salva o desenho — o planejamento é reescrito à vontade. */
export async function salvarPlanejamentoInjetavel(
  mapId: string,
  mapa: InjectableMapValue,
  slug: string,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'atendimento', 'MANAGE')
  // E o Prontuário em Ver: quem grava vê as aplicações anteriores (o Heitor, 23/11, "3 - ok").
  assertPermission(ctx, 'medical_records', 'VIEW')
  assertRecurso(ctx, 'injetaveis')
  const admin = createAdminClient()

  const plano = await mapaDoTenant(admin, mapId, ctx)
  if (!plano) return { error: 'Planejamento não encontrado.' }
  const recusa = await recusaDaMedida(admin, ctx.tenantId!, mapa, plano.points)
  if (recusa) return { error: recusa }

  const { error } = await admin
    .from('injectable_maps')
    .update({
      view:       mapa.view ?? 'front',
      points:     mapa.points ?? [],
      updated_by: ctx.internalUserId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', mapId)

  if (error) return { error: error.message }

  revalidarPlanejamento(slug, plano.client_id as string | null)
  return {}
}

export async function renomearPlanejamentoInjetavel(
  mapId: string,
  nome: string,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'atendimento', 'MANAGE')
  // E o Prontuário em Ver: quem grava vê as aplicações anteriores (o Heitor, 23/11, "3 - ok").
  assertPermission(ctx, 'medical_records', 'VIEW')
  assertRecurso(ctx, 'injetaveis')
  const admin = createAdminClient()

  const plano = await mapaDoTenant(admin, mapId, ctx)
  if (!plano) return { error: 'Planejamento não encontrado.' }
  if (!nome.trim()) return { error: 'Dê um nome ao planejamento.' }

  const { error } = await admin
    .from('injectable_maps')
    .update({ name: nome.trim(), updated_at: new Date().toISOString() })
    .eq('id', mapId)

  if (error) return { error: error.message }

  revalidatePath('/admin/injetaveis')
  return {}
}

/** Liga o planejamento avulso a um cliente. */
export async function vincularClienteAoPlanejamento(
  mapId: string,
  clientId: string,
): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'atendimento', 'MANAGE')
  // E o Prontuário em Ver: quem grava vê as aplicações anteriores (o Heitor, 23/11, "3 - ok").
  assertPermission(ctx, 'medical_records', 'VIEW')
  assertRecurso(ctx, 'injetaveis')
  const admin = createAdminClient()

  const plano = await mapaDoTenant(admin, mapId, ctx)
  if (!plano) return { error: 'Planejamento não encontrado.' }

  const cliente = await clienteDoTenant(admin, clientId, ctx.tenantId!)
  if (!cliente) return { error: 'Cliente não encontrado.' }

  const { error } = await admin
    .from('injectable_maps')
    .update({
      client_id:  clientId,
      // A unidade do planejamento fica a dele: a ficha é da REDE e não tem
      // unidade a herdar (auditoria das regras, 18/11).
      updated_at: new Date().toISOString(),
    })
    .eq('id', mapId)

  if (error) return { error: error.message }

  revalidatePath('/admin/injetaveis')
  revalidatePath(`/admin/clients/${clientId}`)
  return {}
}

/**
 * Congela o que foi aplicado num atendimento.
 *
 * O planejamento continua editável depois disso: é a diferença entre planejar a
 * próxima aplicação e registrar a que aconteceu. Exige cliente — aplicação é
 * prontuário, e prontuário é de alguém.
 */
export async function registrarAplicacao(
  mapId: string,
  appointmentId: string | null,
  mapa: InjectableMapValue,
  notes: string | null,
  slug: string,
): Promise<{ error?: string; id?: string; atualizada?: boolean }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'atendimento', 'MANAGE')
  // E o Prontuário em Ver: quem grava vê as aplicações anteriores (o Heitor, 23/11, "3 - ok").
  assertPermission(ctx, 'medical_records', 'VIEW')
  assertRecurso(ctx, 'injetaveis')
  const admin = createAdminClient()

  const plano = await mapaDoTenant(admin, mapId, ctx)
  if (!plano) return { error: 'Planejamento não encontrado.' }

  const clientId = plano.client_id as string | null
  if (!clientId) {
    return { error: 'Ligue o planejamento a um cliente antes de registrar a aplicação.' }
  }
  // A aplicação se REGISTRA só no atendimento (D14, decisão do Heitor de
  // 2026-10-28; ATD-P07): sem ele, nada nasce — o banco também recusa.
  if (!appointmentId) return { error: 'A aplicação se registra no atendimento: abra o atendimento da cliente e registre por ele.' }
  // O atendimento é DESTE cliente e está ao alcance: até 2026-09-28 qualquer
  // id servia, e a aplicação apontava para o atendimento de outra pessoa. O
  // DELA numa unidade em que atende também (decisão 2 da 8ª; ATD-P06).
  const appt = await ler(admin.from('appointments').select('id, branch_id, status, professional_id, branches!inner(tenant_id)')
    .eq('id', appointmentId).eq('client_id', clientId).maybeSingle(), 'buscar o atendimento')
  const rede = (appt?.branches as unknown as { tenant_id: string } | null)?.tenant_id
  if (!appt || rede !== ctx.tenantId || !alcancaOAgendamento(ctx, appt.branch_id as string, appt.professional_id as string | null)) {
    return { error: 'Atendimento não encontrado para este cliente.' }
  }
  const atendimentoAberto = !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(appt.status as string)
  const unidadeDoAtendimento: string | null = appt.branch_id as string
  if ((mapa.points ?? []).length === 0) {
    return { error: 'Marque ao menos um ponto antes de registrar a aplicação.' }
  }
  const recusa = await recusaDaMedida(admin, ctx.tenantId!, mapa, plano.points)
  if (recusa) return { error: recusa }

  // D2 da 37ª (PT-13; Decisão C3, decisão do Claude, 27/11): a aplicação
  // deste atendimento são só os pontos aplicados NELE. O retoque à tarde no
  // mapa da toxina de manhã copiava o mapa inteiro (60 UI, contra 10 do
  // retoque). Os pontos já registrados em outro atendimento deste mapa ficam
  // de fora; sem ponto novo, é o plano inteiro aplicado de novo.
  let deOutro: Set<string>
  try {
    const anteriores = await lerTodas((de, ate) => admin.from('injectable_applications')
      .select('id, appointment_id, points').eq('map_id', mapId).order('id').range(de, ate),
      'buscar as aplicações deste planejamento') as { appointment_id: string | null; points: unknown }[]
    deOutro = pontosDeOutroAtendimento(anteriores.map(a => ({
      appointmentId: a.appointment_id,
      points: Array.isArray(a.points) ? a.points as { id: string }[] : [],
    })), appointmentId)
  } catch (e) {
    return { error: `Erro ao registrar a aplicação: ${mensagemDoErro(e)}` }
  }
  // Um botão só (o Heitor, 27/11: "Um botão só, "Registrar aplicação" (a
  // proposta)"): o registrar copia a dose prevista nos pontos em que ninguém
  // escreveu a aplicada — a conta que o "Confirmar aplicação" fazia na tela.
  const comAplicado = aplicadoAoRegistrar(mapa.points ?? [], appointmentId, deOutro)
  const pontosDeste = pontosDaAplicacao(comAplicado, appointmentId, deOutro)
  const marcados = new Set(pontosDeste.map(p => p.id))
  const mapaComAMarca = comAplicado.map(p => (marcados.has(p.id) ? { ...p, atendimento: appointmentId } : p))

  // UMA aplicação por mapa por atendimento (D14 da 9ª simulação: cada clique
  // gravava outra, e o "Finalizar" somava as duas). Já registrada, atualiza —
  // com o atendimento ainda aberto; fechado, a registrada fica como está.
  const { data: gravada, error } = await admin.rpc('injetavel_registrar_aplicacao', {
    p_mapa:         mapId,
    p_cliente:      clientId,
    p_agendamento:  appointmentId,
    p_profissional: ctx.internalUserId,
    p_view:         mapa.view ?? 'front',
    p_points:       pontosDeste,
    p_totals:       injectableTotals({ ...mapa, points: pontosDeste }),
    p_notes:        notes?.trim() || null,
    p_atualizar:    atendimentoAberto,
  })
  const data = gravada as { id: string; novo: boolean; atualizada: boolean } | null
  if (error || !data) return { error: `Erro ao registrar a aplicação: ${error?.message}` }
  // A35 da 24ª (princípio 3): o ponto registrado continua desenhado. O mapa
  // vivo é o que está na tela — sem isto, a tela relia o planejamento salvo
  // antes (vazio) e dizia "Nenhum ponto nesta ilustração", e o atendimento
  // concluído abria o mapa sem os pontos. Só com a aplicação gravada agora.
  if (data.novo || data.atualizada) {
    const { error: erroDoMapa } = await admin.from('injectable_maps')
      .update({ view: mapa.view ?? 'front', points: mapaComAMarca, updated_by: ctx.internalUserId, updated_at: new Date().toISOString() })
      .eq('id', mapId)
    if (erroDoMapa) return { error: `A aplicação foi registrada, mas o mapa não foi salvo: ${erroDoMapa.message}` }
  }
  if (!data.novo) {
    if (!data.atualizada) return { error: 'Este atendimento já foi encerrado: a aplicação registrada nele fica como está.' }
    revalidarPlanejamento(slug, clientId)
    if (appointmentId) {
      if (slug) revalidatePath(`/${slug}/agenda/${appointmentId}`)
      revalidatePath(`/admin/agenda/${appointmentId}`)
    }
    return { id: data.id, atualizada: true }
  }

  // A aplicação é o fato clínico de retorno: é dela que sai o lembrete de
  // reaplicação, que é a automação mais óbvia sobre toxina. `referencia` leva
  // o nome do planejamento — nada do conteúdo do mapa, que é prontuário.
  await emitirEventoClinico(EVENTOS.INJETAVEL_APLICADO, data.id as string, ctx, {
    clientId,
    agendamentoId: appointmentId,
    referencia:    (plano.name as string) ?? null,
    // A unidade da aplicação é a do ATENDIMENTO em que ela aconteceu
    // (auditoria das regras, 18/11); sem atendimento, a do planejamento.
    branchId:      unidadeDoAtendimento ?? (plano.branch_id as string | null) ?? null,
    chave:         `injetavel.aplicado:${data.id}`,
  })

  revalidarPlanejamento(slug, clientId)
  if (appointmentId) {
    if (slug) revalidatePath(`/${slug}/agenda/${appointmentId}`)
    revalidatePath(`/admin/agenda/${appointmentId}`)
  }

  return { id: data.id as string }
}

/**
 * A medida dos pontos (o Heitor, 27/11: "O consumo é sempre na unidade
 * cadastrada no produto, seja no mapa, seja no atendimento, seja no consumo do
 * estoque."): o ponto novo, ou de produto ou medida trocados, é de um insumo
 * da rede e na medida dele; o gravado antes fica como foi gravado.
 */
async function recusaDaMedida(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, mapa: InjectableMapValue, salvos: unknown,
): Promise<string | null> {
  const pontos = mapa.points ?? []
  if (!pontos.some(p => (p.product ?? '').trim())) return null
  try {
    return recusaDaMedidaDosPontos(pontos, Array.isArray(salvos) ? salvos as InjectableMapValue['points'] : [], await produtosDoMapaDaRede(admin, tenantId))
  } catch (e) {
    return `Não foi possível conferir os produtos do mapa: ${mensagemDoErro(e)}`
  }
}

function revalidarPlanejamento(slug: string, clientId: string | null) {
  if (clientId) {
    if (slug) revalidatePath(`/${slug}/clients/${clientId}`)
    revalidatePath(`/admin/clients/${clientId}`)
  }
  if (slug) revalidatePath(`/${slug}/injetaveis`)
  revalidatePath('/admin/injetaveis')
}

/** Os planejamentos de um cliente — a aba na ficha e o atendimento. */
export async function listarPlanejamentosDoCliente(clientId: string, appointmentId: string | null = null): Promise<{
  mapas: MapaNaLista[]
  error?: string
}> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'medical_records', 'VIEW')
  const admin = createAdminClient()

  if (!(await clienteDoTenant(admin, clientId, ctx.tenantId!))) {
    return { mapas: [], error: 'Cliente não encontrado.' }
  }

  const { data, error } = await admin
    .from('injectable_maps')
    .select('id, name, client_id, branch_id, points, updated_at, clients(name, phone), branches(name)')
    .eq('client_id', clientId)
    .order('updated_at', { ascending: false })

  if (error) return { mapas: [], error: `Não foi possível carregar: ${error.message}` }
  // Só o que abre (ATD-P10): o planejamento de uma unidade fora do alcance não
  // se abre (`mapaAoAlcance`), e a lista não o oferece.
  const queAbrem = ((data ?? []) as unknown as (MapaLido & { branch_id: string | null })[]).filter(l => mapaAoAlcance(ctx, l.branch_id))
  // Os mapas da cliente são clínicos: quem os viu fica registrado (ATD-P09).
  if (queAbrem.length) await registrarAcessoAoProntuario(ctx, clientId, 'injetaveis')

  const aplicacoes = await contarAplicacoes(admin, ctx.tenantId!, [clientId])
  // D6 da 7ª: no atendimento, qual planejamento tem a aplicação DELE — o campo
  // da ficha o liga, e a lista o diz.
  const aplicadosAqui = appointmentId && /^[0-9a-f-]{36}$/i.test(appointmentId)
    ? new Set(((await ler(admin.from('injectable_applications').select('map_id')
        .eq('appointment_id', appointmentId).eq('client_id', clientId), 'buscar as aplicações do atendimento') as { map_id: string | null }[] | null) ?? [])
        .map(a => a.map_id).filter(Boolean) as string[])
    : new Set<string>()
  return { mapas: queAbrem.map(l => ({ ...linhaDaLista(l, aplicacoes), aplicadoNesteAtendimento: aplicadosAqui.has(l.id) })) }
}

/**
 * Todos os planejamentos da rede/unidade.
 *
 * A busca acha pelo NOME (o único jeito enquanto não há cliente) e pelos dados
 * de quem já está ligado. `branchId` nulo = a rede inteira.
 */
export async function listarMapasDeInjetaveis({ branchId }: { branchId: string | null }): Promise<{
  mapas: MapaNaLista[]
  error?: string
}> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'medical_records', 'VIEW')
  const admin = createAdminClient()

  // Planejamento avulso não tem unidade: ele aparece em qualquer recorte, senão
  // sumiria da tela exatamente de quem acabou de criá-lo.
  // Quem tem unidade fixa vê a dela, qualquer que seja o pedido (§11). E o id
  // entra num filtro em texto: só uuid.
  const recorte = ctx.branchId ?? branchId
  if (recorte && !/^[0-9a-f-]{36}$/i.test(recorte)) return { mapas: [], error: 'Unidade inválida.' }

  // Todos, em páginas (2026-10-22): tinha teto de 300, e os mapas editados há
  // mais tempo sumiam da lista.
  let linhas: MapaLido[]
  try {
    linhas = await lerTodas((de, ate) => {
      let q = admin
        .from('injectable_maps')
        .select('id, name, client_id, points, updated_at, clients(name, phone), branches(name)')
        .eq('tenant_id', ctx.tenantId!)
      if (recorte) q = q.or(`branch_id.eq.${recorte},branch_id.is.null`)
      return q.order('updated_at', { ascending: false }).order('id').range(de, ate)
    }, 'carregar os planejamentos') as unknown as MapaLido[]
  } catch (e) {
    return { mapas: [], error: `Não foi possível carregar os planejamentos: ${e instanceof Error ? mensagemDoErro(e) : String(e)}` }
  }
  const ids = linhas.map(l => l.client_id).filter(Boolean) as string[]
  const aplicacoes = await contarAplicacoes(admin, ctx.tenantId!, ids)
  // A lista diz, por cliente, os produtos e as aplicações — é clínica: quem a
  // viu fica registrado em cada cliente dela (CLAUDE.md §14; ATD-P09). A função
  // do banco junta a releitura em 30 min.
  await Promise.all([...new Set(ids)].map(id => registrarAcessoAoProntuario(ctx, id, 'injetaveis')))

  return { mapas: linhas.map(l => linhaDaLista(l, aplicacoes)) }
}

type ResumoAplicacoes = Map<string, { ultima: string; total: number }>

/**
 * A última aplicação e o total de cada cliente, agregados no banco
 * (`aplicacoes_por_cliente`, 2026-10-22). Lia todas as aplicações dos
 * clientes da lista, e o PostgREST cortava em 1000: o total ficava baixo, e
 * quem só tinha aplicação antiga aparecia sem "última aplicação".
 */
async function contarAplicacoes(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string,
  clientIds: string[],
): Promise<ResumoAplicacoes> {
  const porCliente: ResumoAplicacoes = new Map()
  if (clientIds.length === 0) return porCliente

  const data = await ler(admin
    .rpc('aplicacoes_por_cliente', { p_tenant: tenantId, p_clientes: [...new Set(clientIds)] }), 'carregar as aplicações')

  for (const a of (data ?? []) as { client_id: string; ultima: string; total: number }[]) {
    porCliente.set(a.client_id, { ultima: a.ultima, total: a.total })
  }
  return porCliente
}

/** A linha de `injectable_maps` como as duas listagens a pedem. */
type MapaLido = {
  id: string; name: string | null; client_id: string | null; points: unknown; updated_at: string | null
  clients: { name?: string; phone?: string } | null; branches: { name?: string } | null
}

function linhaDaLista(l: MapaLido, aplicacoes: ResumoAplicacoes): MapaNaLista {
  const pontos = (l.points as InjectableMapValue['points']) ?? []
  const produtos = [...new Set(pontos.map(p => p.product?.trim()).filter(Boolean) as string[])]
  const clientId = (l.client_id as string | null) ?? null
  const ap = clientId ? aplicacoes.get(clientId) : undefined

  return {
    id:              l.id as string,
    nome:            (l.name as string | null) ?? SEM_NOME,
    clientId,
    clientName:      (l.clients as { name?: string } | null)?.name ?? null,
    clientPhone:     (l.clients as { phone?: string } | null)?.phone ?? null,
    unidade:         (l.branches as { name?: string } | null)?.name ?? null,
    pontos:          pontos.length,
    produtos,
    atualizadoEm:    (l.updated_at as string | null) ?? null,
    ultimaAplicacao: ap?.ultima ?? null,
    aplicacoes:      ap?.total ?? 0,
  }
}

/**
 * As doses do mapa de injetáveis DESTE atendimento, por produto (A36 da 5ª
 * simulação): o "Finalizar" as compara com a baixa dos insumos. Vale a
 * aplicação registrada no atendimento (a dose aplicada); sem ela, os
 * planejamentos que a tela diz usar (o da ficha), da cliente do atendimento
 * e ao alcance. Só leitura — e é prontuário: pede o módulo.
 */
export async function dosesDoMapaDoAtendimento(appointmentId: string, planejamentoIds: string[] = []): Promise<{
  /** A1 da 33ª: `origem` diz se o total é da aplicação registrada aqui ou do planejamento (`totaisQueSeComparam`). */
  totais: { product: string; unit: string; total: number; origem: 'APLICACAO' | 'PLANEJAMENTO' }[]
}> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'medical_records', 'VIEW')
    const admin = createAdminClient()
    const appt = await agendamentoAoAlcance(admin, ctx, appointmentId)
    if (!appt) return { totais: [] }
    const cliente = (await ler(admin.from('appointments').select('client_id').eq('id', appointmentId).single(),
      'buscar a cliente do atendimento') as { client_id: string | null } | null)?.client_id ?? null

    const aplicacoes = await ler(admin.from('injectable_applications').select('totals')
      .eq('appointment_id', appointmentId), 'buscar as aplicações do atendimento') as { totals: AplicacaoInjetavel['totais'] | null }[] | null
    if (aplicacoes?.length) {
      return { totais: aplicacoes.flatMap(a => (a.totals ?? []).map(t => ({ product: t.product, unit: t.unit, total: Number(t.applied) || Number(t.planned) || 0, origem: 'APLICACAO' as const }))) }
    }

    const totais: { product: string; unit: string; total: number; origem: 'APLICACAO' | 'PLANEJAMENTO' }[] = []
    for (const id of [...new Set(planejamentoIds)].slice(0, 5)) {
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) continue
      const mapa = await mapaDoTenant(admin, id, ctx)
      if (!mapa || !cliente || mapa.client_id !== cliente) continue
      const pts = await ler(admin.from('injectable_maps').select('view, points').eq('id', id).single(),
        'ler o planejamento') as { view: string | null; points: unknown } | null
      const valor = { view: (pts?.view ?? 'rosto_f') as InjectableMapValue['view'], points: Array.isArray(pts?.points) ? pts!.points as InjectableMapValue['points'] : [] }
      for (const t of injectableTotals(valor)) totais.push({ product: t.product, unit: t.unit, total: t.planned, origem: 'PLANEJAMENTO' })
    }
    return { totais }
  } catch (e) {
    console.error('[injetaveis] doses do mapa do atendimento:', mensagemDoErro(e))
    return { totais: [] }
  }
}

/**
 * A8 da 67ª (PT-17, o Heitor, 2026-11-02: "se o planejamento escolhido não
 * tiver nenhum ponto, avisar e confirmar se deseja continuar"; a regra:
 * "pergunta no Finalizar"). A janela do Finalizar pergunta AO ABRIR, com o
 * planejamento GRAVADO (os pontos do servidor, não os do navegador), da
 * cliente do atendimento e ao alcance. O `finishSession` segue recusando sem a
 * resposta. Só leitura, e é prontuário: pede o módulo. Nulo: nada a perguntar.
 *
 * D3 da 68ª: além dos planejamentos que a tela lista, lê a MESMA ficha que a
 * conclusão grava (`fichaDaConclusao`: a da tela, senão a salva). A lista da
 * tela sozinha deixava passar o planejamento que estava na ficha salva, e a
 * janela abria sem a pergunta. A ficha da tela só vale para quem registra o
 * clínico (Prontuário em Gerenciar), como no `finishSession`.
 */
export async function perguntaDoPlanejamentoVazioDaTela(
  appointmentId: string, planejamentoIds: string[] = [], fichaNaTela: unknown = null,
): Promise<string | null> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'medical_records', 'VIEW')
    const admin = createAdminClient()
    const appt = await agendamentoAoAlcance(admin, ctx, appointmentId)
    if (!appt) return null
    const doAtendimento = await ler(admin.from('appointments').select('client_id, procedure_id').eq('id', appointmentId).single(),
      'buscar a cliente do atendimento') as { client_id: string | null; procedure_id: string | null } | null
    const cliente = doAtendimento?.client_id ?? null
    if (!cliente) return null
    for (const id of [...new Set(planejamentoIds)].slice(0, 5)) {
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) continue
      const mapa = await mapaDoTenant(admin, id, ctx)
      if (!mapa || mapa.client_id !== cliente) continue
      const pontos = (mapa as { points: unknown }).points
      if (!Array.isArray(pontos) || pontos.length === 0) return textoDoPlanejamentoVazio((mapa as { name: string | null }).name)
    }
    const daConclusao = await fichaDaConclusao(admin, ctx, {
      id: appointmentId, procedure_id: doAtendimento?.procedure_id ?? null, client_id: cliente,
    }, can(ctx, 'medical_records', 'MANAGE') ? fichaNaTela : null)
    if ('error' in daConclusao || !daConclusao.ficha) return null
    return perguntaDoPlanejamentoVazio(daConclusao.ficha.rows, daConclusao.ficha.answers)
  } catch (e) {
    console.error('[injetaveis] pergunta do planejamento vazio:', mensagemDoErro(e))
    return null
  }
}

import 'server-only'
import { revalidateTag } from 'next/cache'
import type { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { normalizeFormSchema } from '@/lib/anamnesis'
import { avisoDoPreAtendimento } from '@/lib/pre-atendimento/aviso'
import { respostasDaFicha, alergiasDaAnamnese, paraAnamneseGeral, type FichaDePreAtendimento, type OrigemDaAnamnese, type AnamneseGeral } from '@/lib/anamnese-geral'
import { corpoDoAvisoDaFicha, membroVeOProntuario } from '@/lib/pre-atendimento/aviso-da-ficha'
import { obrigatoriasNovasQueFaltam } from '@/lib/atendimento/obrigatorias'
import { ofereceAFichaNoApp, STATUS_QUE_ABREM_A_FICHA } from '@/lib/pre-atendimento/oferta-no-app'
import { notifyUser } from '@/lib/notifications/notify'
import { lerFusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { quandoNoAviso } from '@/lib/appointments/texto-do-aviso'
import { fichaDoPendente } from '@/lib/pre-atendimento/ficha-do-pendente'
import { emitirEventoClinico } from '@/lib/events/clinico'
import { EVENTOS } from '@estetica-os/types'

type Admin = ReturnType<typeof createAdminClient>

/**
 * A ficha da cliente (`getCachedClientProfileData`, tag `client:<id>`, 60 s)
 * expira NA HORA depois de gravar a ficha de saúde: sem isso, a tela mostrava
 * a ficha vazia logo depois de salva (D6 da 29ª; princípio 3; CLAUDE.md §14).
 * Fica fora de `gravarAnamneseGeral` de propósito: na action do APP da
 * cliente, expirar faria a página recarregar e trocar o "Respostas enviadas"
 * por "Nada para responder agora" (actions/pre-atendimento-cliente.ts).
 */
export function expirarAFichaDaCliente(clientId: string): void {
  revalidateTag(`client:${clientId}`, { expire: 0 })
}

/**
 * A ficha de pré-atendimento da rede (forms.tipo = PRE_ATENDIMENTO, uma por
 * rede — nasce com a rede, migration 20261020000002). Sem ela (não deveria
 * acontecer), uma ficha vazia: a tela mostra "sem perguntas" em vez de quebrar.
 */
export async function fichaDePreAtendimento(admin: Admin, tenantId: string): Promise<FichaDePreAtendimento> {
  const f = await ler(admin.from('forms').select('id, name, schema')
    .eq('tenant_id', tenantId).eq('tipo', 'PRE_ATENDIMENTO').maybeSingle(), 'buscar a ficha de saúde') as { id: string; name: string; schema: unknown } | null
  return f ? { formId: f.id, nome: f.name, rows: normalizeFormSchema(f.schema).rows } : { formId: null, nome: 'Ficha de saúde', rows: [] }
}

/**
 * Grava a anamnese geral da cliente no formato da ficha (o caminho ÚNICO: a
 * equipe na sessão, a avaliação, a cliente no app e pelo link).
 *
 * As perguntas são as da ficha ATUAL da rede, guardadas como retrato junto da
 * resposta; as respostas passam por `respostasDaFicha` (só os ids da ficha,
 * só texto). O pré-atendimento PENDENTE da cliente fecha com elas — quem
 * respondeu na clínica não precisa responder de novo no app.
 *
 * Não confere permissão nem a cliente: quem chama já conferiu (é um núcleo).
 */
export async function gravarAnamneseGeral(admin: Admin, o: {
  tenantId: string
  clientId: string
  respostas: unknown
  origem: Exclude<OrigemDaAnamnese, 'LEGADO'>
  porUsuario: string | null
  /**
   * As perguntas que a cliente RESPONDEU (a ficha do pendente, que é a atual
   * da rede: D6 da 54ª, `fichaDoPendente`). Sem ele, a ficha atual da rede (a
   * equipe responde o que vê agora).
   */
  ficha?: FichaDePreAtendimento
  /**
   * O pré-atendimento que a CLIENTE respondeu (o pendente, ou o do link que a
   * equipe preencheu e ela confere, A52). É a chave do fato "Ficha de saúde
   * respondida": uma resposta, um fato (D1 da 57ª).
   */
  preAtendimentoId?: string
}): Promise<AnamneseGeral> {
  const ficha = o.ficha ?? await fichaDePreAtendimento(admin, o.tenantId)
  const respostas = respostasDaFicha(ficha.rows, o.respostas)
  // Sem resposta nenhuma, a ficha NÃO conta como respondida (D2 da simulação
  // de 2026-10-28): o pendente da cliente continua aberto, e ninguém é avisado.
  const temResposta = Object.keys(respostas).length > 0
  // A EQUIPE regravando as MESMAS respostas não troca quem respondeu nem
  // quando: mandar a avaliação regravava a ficha que a cliente respondeu pelo
  // link como "pela equipe" (simulação de um dia de clínica, 2026-10-20). A
  // cliente confirmando ("nada mudou") renova a data — é a validade.
  const atual = o.origem !== 'EQUIPE' ? null : await ler(admin.from('medical_records').select('general_anamnesis')
    .eq('client_id', o.clientId).maybeSingle(), 'buscar a ficha de saúde atual') as { general_anamnesis: AnamneseGeral | null } | null
  const antes = atual?.general_anamnesis
  if (antes?.versao === 2 && mesmasRespostas(antes.respostas, respostas)) {
    if (temResposta) await gravar(admin.from('pre_atendimentos')
      .update({
        status: 'RESPONDIDO', respostas, respondido_em: new Date().toISOString(),
        origem: o.origem, respondido_por: o.porUsuario, updated_at: new Date().toISOString(),
      })
      .eq('client_id', o.clientId).eq('tenant_id', o.tenantId).eq('status', 'PENDENTE'), 'fechar a ficha de saúde')
    return antes
  }
  // O agendamento do pendente que esta resposta fecha: é a profissional dele
  // que recebe o aviso, quando quem responde é a cliente.
  const daCliente = temResposta && (o.origem === 'CLIENTE_APP' || o.origem === 'CLIENTE_LINK')
  const pendenteAntes = daCliente ? await ler(admin.from('pre_atendimentos').select('id, appointment_id')
    .eq('client_id', o.clientId).eq('tenant_id', o.tenantId).eq('status', 'PENDENTE').maybeSingle(),
    'buscar a ficha de saúde pendente') as { id: string; appointment_id: string | null } | null : null
  const anamnese: AnamneseGeral = {
    versao: 2,
    ficha,
    respostas,
    respondidoEm: new Date().toISOString(),
    origem: o.origem,
    respondidoPor: o.porUsuario,
  }
  // A ficha no prontuário e o pendente fechado valem juntos: uma função, uma
  // transação (CLAUDE.md §14; migration 20261220900001).
  await gravar(admin.rpc('pre_atendimento_gravar_ficha_de_saude', {
    p_tenant: o.tenantId, p_client: o.clientId, p_anamnese: anamnese,
    p_fechar: temResposta, p_origem: o.origem, p_por: o.porUsuario,
  }), 'salvar a ficha de saúde')
  if (!temResposta) return anamnese
  if (pendenteAntes?.appointment_id) await avisarAProfissional(admin, pendenteAntes.appointment_id, anamnese)
  if (daCliente) await emitirFichaRespondidaPelaCliente(admin, {
    tenantId: o.tenantId, clientId: o.clientId, nomeDaFicha: ficha.nome,
    preAtendimentoId: o.preAtendimentoId ?? pendenteAntes?.id ?? null,
  })
  return anamnese
}

/**
 * O fato "Ficha de saúde respondida" (`anamnese.respondida`) da resposta da
 * CLIENTE, pelo app ou pelo link (D1 da 57ª; AU-02, GT-04, FI-11): era só o da
 * ficha do atendimento gravada pela equipe, e a automação que começa por ele
 * nunca via a resposta da cliente. Pelo caminho dos outros fatos clínicos
 * (`emitirEventoClinico`): a cliente, o agendamento do pré-atendimento, a
 * unidade dele e o nome da ficha — nada das respostas (GT-04).
 *
 * UMA vez por resposta: a chave é o pré-atendimento respondido, e o banco
 * barra a repetição (`domain_events_chave_idx`). A equipe gravando a ficha de
 * saúde não passa por aqui. Emitir não liga nada: o despacho só roda a
 * automação que a rede ligou (princípio 6). Acessório: falhar aqui não desfaz
 * a resposta (`emitirEventoClinico` não lança).
 */
async function emitirFichaRespondidaPelaCliente(admin: Admin, o: {
  tenantId: string; clientId: string; nomeDaFicha: string; preAtendimentoId: string | null
}): Promise<void> {
  try {
    const pre = o.preAtendimentoId ? await ler(admin.from('pre_atendimentos')
      .select('id, appointment_id, appointments(branch_id)')
      .eq('id', o.preAtendimentoId).eq('client_id', o.clientId).eq('tenant_id', o.tenantId).maybeSingle(),
      'buscar a ficha de saúde respondida') as
      { id: string; appointment_id: string | null; appointments: { branch_id: string | null } | null } | null : null
    const agendamentoId = pre?.appointment_id ?? null
    await emitirEventoClinico(EVENTOS.ANAMNESE_RESPONDIDA, agendamentoId ?? o.clientId, { tenantId: o.tenantId }, {
      clientId:      o.clientId,
      agendamentoId,
      branchId:      pre?.appointments?.branch_id ?? null,
      referencia:    o.nomeDaFicha,
      porCliente:    true,
      ...(pre ? { chave: `${EVENTOS.ANAMNESE_RESPONDIDA}:${pre.id}` } : {}),
    })
  } catch (e) {
    console.error('[pre-atendimento] o fato da ficha respondida:', e)
  }
}

/**
 * A anamnese que a EQUIPE manda junto da conclusão do atendimento (D3 da
 * simulação de 2026-10-28): montada aqui, no formato da ficha ATUAL da rede,
 * e gravada por `concluir_atendimento`, na MESMA transação (que também fecha
 * o pendente da cliente, como `gravarAnamneseGeral`). Nula quando não há o
 * que gravar: nenhuma resposta (não apaga a ficha que existe), ou as mesmas
 * de agora (a ficha que a cliente respondeu não vira "pela equipe" só porque
 * a tela a mostrou).
 */
export async function anamneseDaEquipeParaGravar(admin: Admin, o: {
  tenantId: string
  clientId: string
  respostas: unknown
  porUsuario: string | null
}): Promise<AnamneseGeral | null> {
  const ficha = await fichaDePreAtendimento(admin, o.tenantId)
  const respostas = respostasDaFicha(ficha.rows, o.respostas)
  if (Object.keys(respostas).length === 0) return null
  const atual = await ler(admin.from('medical_records').select('general_anamnesis')
    .eq('client_id', o.clientId).maybeSingle(), 'buscar a ficha de saúde atual') as { general_anamnesis: AnamneseGeral | null } | null
  const antes = atual?.general_anamnesis
  if (antes?.versao === 2 && mesmasRespostas(antes.respostas, respostas)) return null
  return { versao: 2, ficha, respostas, respondidoEm: new Date().toISOString(), origem: 'EQUIPE', respondidoPor: o.porUsuario }
}

/**
 * A cliente respondeu a ficha: a profissional do agendamento é avisada (sino e
 * celular). O aviso diz a alergia, se houver (2026-10-21), só a quem tem o
 * Prontuário em Ver (R60, o Heitor, 30/11). Acessório: falhar aqui não desfaz
 * a resposta.
 */
async function avisarAProfissional(admin: Admin, appointmentId: string, anamnese: AnamneseGeral): Promise<void> {
  try {
    const ag = await ler(admin.from('appointments').select('professional_id, scheduled_at, branch_id, clients(name)')
      .eq('id', appointmentId).maybeSingle(), 'buscar o agendamento da ficha') as
      { professional_id: string | null; scheduled_at: string; branch_id: string | null; clients: { name: string } | null } | null
    if (!ag?.professional_id) return
    // A hora no relógio da unidade do agendamento (F62b) e, fora de Brasília,
    // o nome dele (A2 da 66ª, FU-04): "03/12 às 14:00 (horário de Boa Vista)".
    const quando = quandoNoAviso(ag.scheduled_at, await lerFusoDaUnidade(admin, ag.branch_id))
    const alergia = alergiasDaAnamnese(anamnese)
    const veOProntuario = alergia ? await membroVeOProntuario(admin, ag.professional_id) : false
    await notifyUser(admin, ag.professional_id, {
      type: 'pre_atendimento_respondido',
      title: 'Ficha de saúde respondida',
      body: corpoDoAvisoDaFicha({ nome: ag.clients?.name ?? null, quando, alergia, veOProntuario }),
      data: { appointment_id: appointmentId },
    })
  } catch (e) {
    console.error('[pre-atendimento] avisar a profissional:', e)
  }
}

/** As mesmas respostas, sem olhar a ordem das chaves (e vazio = ausente). */
function mesmasRespostas(a: unknown, b: unknown): boolean {
  const limpo = (v: unknown) => Object.entries((v ?? {}) as Record<string, unknown>)
    .filter(([, x]) => x !== null && x !== undefined && x !== '' && !(Array.isArray(x) && x.length === 0))
    .sort(([k1], [k2]) => k1.localeCompare(k2))
  return JSON.stringify(limpo(a)) === JSON.stringify(limpo(b))
}

export interface PreAtendimentoPendente {
  id: string
  tenantId: string
  modo: 'COMPLETO' | 'CONFIRMAR'
  ficha: FichaDePreAtendimento
}

/** O pré-atendimento PENDENTE de uma ficha de cliente (no máximo um — índice único), ou null. */
export async function preAtendimentoPendente(admin: Admin, clientId: string): Promise<PreAtendimentoPendente | null> {
  const p = await ler(admin.from('pre_atendimentos').select('id, tenant_id, modo, ficha')
    .eq('client_id', clientId).eq('status', 'PENDENTE').maybeSingle(), 'buscar a ficha de saúde pendente') as
    { id: string; tenant_id: string; modo: 'COMPLETO' | 'CONFIRMAR'; ficha: { formId?: string; nome?: string; rows?: unknown } } | null
  if (!p) return null
  // D6 da 54ª (FI-07): as perguntas são as da ficha ATUAL da rede (`fichaDoPendente`).
  const retrato = { formId: p.ficha?.formId ?? null, nome: p.ficha?.nome ?? 'Ficha de saúde', rows: normalizeFormSchema({ rows: p.ficha?.rows }).rows }
  return {
    id: p.id, tenantId: p.tenant_id, modo: p.modo,
    ficha: fichaDoPendente(retrato, await fichaDePreAtendimento(admin, p.tenant_id)),
  }
}

/**
 * O pré-atendimento de um LINK que a equipe já respondeu (A52 da 7ª simulação):
 * a cliente confere pelo link. Só o RESPONDIDO pela equipe, desta cliente.
 */
export async function preAtendimentoDoLink(admin: Admin, preId: string, clientId: string): Promise<PreAtendimentoPendente | null> {
  const p = await ler(admin.from('pre_atendimentos').select('id, tenant_id, modo, ficha')
    .eq('id', preId).eq('client_id', clientId).eq('status', 'RESPONDIDO').eq('origem', 'EQUIPE').maybeSingle(),
    'buscar a ficha de saúde do link') as
    { id: string; tenant_id: string; modo: 'COMPLETO' | 'CONFIRMAR'; ficha: { formId?: string; nome?: string; rows?: unknown } } | null
  if (!p) return null
  // D6 da 54ª (FI-07): as perguntas são as da ficha ATUAL da rede (`fichaDoPendente`).
  const retrato = { formId: p.ficha?.formId ?? null, nome: p.ficha?.nome ?? 'Ficha de saúde', rows: normalizeFormSchema({ rows: p.ficha?.rows }).rows }
  return {
    id: p.id, tenantId: p.tenant_id, modo: p.modo,
    ficha: fichaDoPendente(retrato, await fichaDePreAtendimento(admin, p.tenant_id)),
  }
}

/**
 * Avisa a cliente do pré-atendimento que ESTE agendamento deixou pendente
 * (o gatilho cria um só por cliente: se já havia outro pendente, este
 * agendamento não criou nada e não há o que avisar de novo). Para chamar
 * dentro do `after()` dos avisos de agendamento, com o notificador de lá.
 */
export async function avisarDoPreAtendimento(
  admin: Admin,
  avisarCliente: (admin: Admin, clientId: string, p: ReturnType<typeof avisoDoPreAtendimento>) => Promise<void>,
  appointmentId: string,
): Promise<void> {
  const p = await ler(admin.from('pre_atendimentos').select('client_id, modo, appointments(branches(slug))')
    .eq('appointment_id', appointmentId).eq('status', 'PENDENTE').maybeSingle(), 'buscar a ficha de saúde do agendamento') as
    { client_id: string; modo: 'COMPLETO' | 'CONFIRMAR'; appointments: { branches: { slug: string } | null } | null } | null
  const slug = p?.appointments?.branches?.slug
  if (!p || !slug) return
  await avisarCliente(admin, p.client_id, avisoDoPreAtendimento(slug, p.modo))
}

/**
 * O que o Início do app precisa para oferecer a ficha (15ª A33 = 16ª A11,
 * `ofereceAFichaNoApp`): a rede tem a ficha ativa, a validade dela e a ÚLTIMA
 * resposta com conteúdo — a mesma conta de `pre_atendimento_abrir_manual`
 * (a anamnese do prontuário e os pré-atendimentos respondidos; a gravada
 * vazia não conta). E se as respostas gravadas cobrem as obrigatórias da
 * ficha ATUAL (D7 da 35ª, FI-07: a conta do Finalizar, `obrigatoriasNovasQueFaltam`).
 */
export async function dadosDaOfertaNoApp(admin: Admin, tenantId: string, clientId: string): Promise<{
  temFichaAtiva: boolean; ultimaResposta: string | null; validadeMeses: number; faltaObrigatoria: boolean
}> {
  const [ficha, rede, prontuario, respondidos, fichaAtual] = await Promise.all([
    ler(admin.from('forms').select('id').eq('tenant_id', tenantId).eq('tipo', 'PRE_ATENDIMENTO').eq('is_active', true).limit(1),
      'conferir a ficha de saúde da rede') as Promise<{ id: string }[] | null>,
    ler(admin.from('tenants').select('pre_atendimento_validade_meses').eq('id', tenantId).maybeSingle(),
      'ler a validade da ficha de saúde') as Promise<{ pre_atendimento_validade_meses: number | null } | null>,
    ler(admin.from('medical_records').select('general_anamnesis').eq('client_id', clientId).maybeSingle(),
      'ler a última ficha de saúde') as Promise<{ general_anamnesis: Record<string, unknown> | null } | null>,
    ler(admin.from('pre_atendimentos').select('respondido_em, respostas').eq('client_id', clientId).eq('status', 'RESPONDIDO')
      .not('respondido_em', 'is', null).order('respondido_em', { ascending: false }).limit(10),
      'ler as fichas respondidas') as Promise<{ respondido_em: string; respostas: Record<string, unknown> | null }[] | null>,
    fichaDePreAtendimento(admin, tenantId),
  ])
  const g = prontuario?.general_anamnesis ?? null
  const vazia = !!g && String(g.versao) === '2' && Object.keys((g.respostas as Record<string, unknown> | null) ?? {}).length === 0
  const doProntuario = g && !vazia ? ((g.respondidoEm as string | null) || (g.updatedAt as string | null) || null) : null
  const doRespondido = (respondidos ?? []).find(r => Object.keys(r.respostas ?? {}).length > 0)?.respondido_em ?? null
  const datas = [doProntuario, doRespondido].filter((d): d is string => !!d && !Number.isNaN(new Date(d).getTime()))
  const ultimaResposta = datas.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null
  return {
    temFichaAtiva: (ficha ?? []).length > 0,
    ultimaResposta,
    validadeMeses: Number(rede?.pre_atendimento_validade_meses ?? 6),
    faltaObrigatoria: obrigatoriasNovasQueFaltam(fichaAtual.rows, paraAnamneseGeral(g, fichaAtual)).length > 0,
  }
}

/**
 * O agendamento por onde a ficha de saúde se abre no app (D6 da 48ª): o
 * próximo DELA, agendado ou confirmado, com o horário por vir
 * (`STATUS_QUE_ABREM_A_FICHA`, a regra que `abrirMinhaFichaDeSaude` confere).
 * O Início e a página da ficha escolhem por aqui — não pelo agendamento do
 * cartão do Início, que inclui o "Na clínica". Devolve o id, ou null.
 */
export async function agendamentoDaFichaDeSaude(admin: Admin, clientId: string): Promise<string | null> {
  const proximo = await ler(admin.from('appointments').select('id').eq('client_id', clientId)
    .in('status', [...STATUS_QUE_ABREM_A_FICHA])
    .gt('scheduled_at', new Date().toISOString()).order('scheduled_at').order('id').limit(1),
    'buscar o agendamento da ficha de saúde') as { id: string }[] | null
  return proximo?.[0]?.id ?? null
}

/**
 * A16 da 35ª (FI-09): a página "Responda a sua ficha", aberta pelo endereço,
 * oferece a ficha como o cartão do Início — o agendamento futuro DELA (o que
 * `abrirMinhaFichaDeSaude` aceita) e a mesma oferta (`ofereceAFichaNoApp`).
 * O pendente segue nascendo no clique dela. Devolve o agendamento, ou null.
 */
export async function ofertaDaFichaDaCliente(admin: Admin, clientId: string): Promise<string | null> {
  const [cliente, ag] = await Promise.all([
    ler(admin.from('clients').select('tenant_id').eq('id', clientId).maybeSingle(), 'buscar a ficha da cliente') as Promise<{ tenant_id: string | null } | null>,
    agendamentoDaFichaDeSaude(admin, clientId),
  ])
  if (!cliente?.tenant_id || !ag) return null
  return ofereceAFichaNoApp({ pendente: false, proximoAgendamentoId: ag, ...(await dadosDaOfertaNoApp(admin, cliente.tenant_id, clientId)) })
}

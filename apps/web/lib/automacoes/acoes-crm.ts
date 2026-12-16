import { createAdminClient } from '@/lib/supabase/admin'
import { registrarEventoLead } from '@/lib/lead-events'
import { emitirEventoDeLead, eventoDoDesfecho, etapaDeCrm } from '@/lib/events/lead'
import { emitirEventoDeCliente } from '@/lib/events/cliente'
import { EVENTOS } from '@estetica-os/types'
import type { OrigemDeEvento, AtorDoEvento } from '@estetica-os/types'
import type { ContextoDaExecucao } from './contexto'
import { ler } from '@/lib/db'
import { trocarResponsavelCore } from '@/lib/crm/responsavel'
import { camposDaPerda } from '@/lib/crm/motivos-perda'
import { pessoaDe, somarTagNaPessoa } from '@/lib/tags/da-pessoa'

/**
 * As ações que mexem no CRM.
 *
 * Todas fazem a MESMA coisa que a tela faz, pelos mesmos caminhos: mover uma
 * etapa também grava a linha do tempo do card e emite os eventos, como
 * `updateLeadStage` faz. Uma ação que só trocasse a coluna no banco deixaria o
 * histórico do card mentindo sobre como ele chegou ali.
 *
 * ⚠️ **Todo evento emitido daqui leva `origem: 'automacao'` e a profundidade
 * adiante.** É o que segura o anel: sem isso, mover de etapa dispara
 * `lead.etapa_mudou`, que dispara a automação de novo, que move de etapa.
 */

export interface AtorDaAutomacao {
  tenantId:     string
  automacaoId:  string
  nome:         string
  profundidade: number
}

/** O ator, para a corrente de eventos: a automação, não uma pessoa. */
function ctxDaAutomacao(ator: AtorDaAutomacao) {
  return {
    tenantId:       ator.tenantId,
    internalUserId: null,
    userName:       `Automação · ${ator.nome}`,
  }
}

const extras = (ator: AtorDaAutomacao): {
  origem: OrigemDeEvento
  profundidade: number
  ator: AtorDoEvento
} => ({
  origem:       'automacao',
  profundidade: ator.profundidade + 1,
  ator:         { id: null, nome: `Automação · ${ator.nome}`, tipo: 'sistema' },
})

function leadDo(contexto: ContextoDaExecucao): string | null {
  return (contexto.lead as { id?: string } | null)?.id ?? null
}

function clienteDo(contexto: ContextoDaExecucao): string | null {
  return (contexto.cliente as { id?: string } | null)?.id ?? null
}

/** Move a oportunidade de etapa — com linha do tempo e eventos, como a tela. */
export async function moverDeEtapa(
  ator: AtorDaAutomacao,
  contexto: ContextoDaExecucao,
  etapaId: string,
): Promise<Record<string, unknown>> {
  const leadId = leadDo(contexto)
  if (!leadId) return { movido: false, motivo: 'Este fluxo não tem oportunidade no contexto.' }

  const admin = createAdminClient()

  // Antes do update: é a única chance de saber de onde o card saiu.
  const antes = await ler(admin
    .from('leads').select('crm_stage_id').eq('id', leadId).eq('tenant_id', ator.tenantId).maybeSingle(), 'buscar a oportunidade')
  const etapaAnterior = (antes?.crm_stage_id as string | null) ?? null

  if (etapaAnterior === etapaId) {
    return { movido: false, motivo: 'A oportunidade já estava nesta etapa.' }
  }

  // A etapa de destino tem de ser da MESMA rede: um id de outra clínica moveria
  // o card para um funil que ninguém desta vê.
  const destino = await etapaDeCrm(ator.tenantId, etapaId)
  if (!destino.nome) return { movido: false, motivo: 'Etapa não encontrada nesta rede.' }

  // A perda leva a data (e "Sem motivo": a automação não pergunta), e quem sai da
  // etapa perdida fica sem as duas — senão ela não entra no relatório (OP-26).
  const perda = await camposDaPerda(admin, ator.tenantId, { desfechoDestino: destino.desfecho, exigirMotivo: false })
  if ('error' in perda) return { movido: false, motivo: perda.error }

  const { error } = await admin
    .from('leads').update({ crm_stage_id: etapaId, ...perda.patch })
    .eq('id', leadId).eq('tenant_id', ator.tenantId)

  if (error) throw new Error(`Não consegui mover a oportunidade: ${error.message}`)

  const ctx = ctxDaAutomacao(ator)
  const de  = await etapaDeCrm(ator.tenantId, etapaAnterior)

  await registrarEventoLead({
    tenantId:    ator.tenantId,
    leadId,
    type:        'STAGE_CHANGED',
    fromStageId: etapaAnterior,
    toStageId:   etapaId,
    actorName:   `Automação · ${ator.nome}`,
  })

  await emitirEventoDeLead(EVENTOS.LEAD_ETAPA_MUDOU, leadId, ctx, {
    deEtapaNome: de.nome, ...extras(ator),
  })

  // Chegar numa etapa de desfecho emite TAMBÉM o ganho ou o perdido — são
  // eventos próprios, não `etapa_mudou` com um campo.
  const evento = eventoDoDesfecho(destino.desfecho)
  if (evento) await emitirEventoDeLead(evento, leadId, ctx, { deEtapaNome: de.nome, ...extras(ator) })

  return { movido: true, de: de.nome, para: destino.nome }
}

/**
 * Marca ganho ou perdido.
 *
 * Não grava um campo: move para a etapa de desfecho do funil em que o card
 * está, que é como o sistema representa isso. Funil sem etapa de ganho é
 * configuração faltando, e a ação diz isso em vez de inventar uma.
 */
export async function marcarDesfecho(
  ator: AtorDaAutomacao,
  contexto: ContextoDaExecucao,
  desfecho: 'ganho' | 'perdido',
): Promise<Record<string, unknown>> {
  const leadId = leadDo(contexto)
  if (!leadId) return { marcado: false, motivo: 'Este fluxo não tem oportunidade no contexto.' }

  const admin = createAdminClient()

  const lead = await ler(admin
    .from('leads').select('crm_stage_id').eq('id', leadId).eq('tenant_id', ator.tenantId).maybeSingle(), 'buscar a oportunidade')

  const atual = await ler(admin
    .from('crm_stages').select('funnel_id').eq('id', lead?.crm_stage_id ?? '').maybeSingle(), 'buscar a etapa')

  if (!atual) return { marcado: false, motivo: 'A oportunidade não está em nenhum funil.' }

  // O node guarda o desfecho em português; a etapa, no código do banco
  // (`OPEN`/`WON`/`LOST`, pelo CHECK de `crm_stages`). Comparar um com o outro
  // direto nunca achava etapa: até 2026-09-27 "marcar como ganho" terminava
  // SEMPRE em "este funil não tem etapa de ganho", sem erro nenhum.
  const etapas = await ler(admin
    .from('crm_stages').select('id, name, outcome')
    .eq('funnel_id', atual.funnel_id)
    .eq('outcome', desfecho === 'ganho' ? 'WON' : 'LOST')
    .limit(1), 'carregar as etapas')

  const destino = etapas?.[0]
  if (!destino) {
    return { marcado: false, motivo: `Este funil não tem etapa de "${desfecho}".` }
  }

  const r = await moverDeEtapa(ator, contexto, destino.id as string)
  return { ...r, desfecho }
}

/**
 * "Adicionar tag" (T4 do Bloco Tags, 2026-11-14): a ação que a rede montou é o
 * único caminho do sistema que grava tag sem uma pessoa marcando. A tag é da
 * PESSOA (o Heitor, 18/11: "a tag é da pessoa e pode ter mais de uma tag"):
 * grava na ficha do fluxo (a cliente, ou a da oportunidade); sem ficha, no
 * contato da oportunidade — e o banco leva à ficha quando ela vier.
 */
export async function adicionarTagAoCliente(
  ator: AtorDaAutomacao,
  contexto: ContextoDaExecucao,
  tag: string,
): Promise<Record<string, unknown>> {
  const lead = contexto.lead as { clienteId?: string | null; contatoId?: string | null } | null
  const clienteId = clienteDo(contexto) ?? lead?.clienteId ?? null
  const pessoa = await pessoaDe(ator.tenantId, { clientId: clienteId, contatoId: lead?.contatoId ?? null })
  if (!pessoa) return { alterado: false, motivo: 'Este fluxo não tem cliente nem oportunidade no contexto.' }

  const limpa = tag.trim()
  if (!limpa) throw new Error('Nenhuma tag escolhida.')

  const r = await somarTagNaPessoa(ator.tenantId, pessoa, limpa)
  if (!r.existe) return { alterado: false, motivo: pessoa.tabela === 'clients' ? 'Cliente não encontrado.' : 'Pessoa não encontrada.' }
  // Nada a fazer é um FATO, não um erro: adicionar uma tag que já está lá não
  // deveria pintar o passo de vermelho nem emitir "dados alterados".
  if (!r.alterado) return { alterado: false, motivo: 'A pessoa já tinha esta tag.' }

  if (pessoa.tabela === 'clients') {
    await emitirEventoDeCliente(EVENTOS.CLIENTE_DADOS_ALTERADOS, pessoa.id, ctxDaAutomacao(ator), {
      alterou: ['tags'],
      ...extras(ator),
    })
  }

  return { alterado: true, tag: limpa }
}

/**
 * "Remover tag" (auditoria das regras, 2026-11-18: a ação voltou, "simplificar
 * não é reduzir funcionalidade"): tira do cliente a tag que a rede escolheu no
 * fluxo que ela montou. Sem a tag, nada a fazer (não é erro).
 */
export async function removerTagDoCliente(
  ator: AtorDaAutomacao,
  contexto: ContextoDaExecucao,
  tag: string,
): Promise<Record<string, unknown>> {
  const clienteId = clienteDo(contexto)
  if (!clienteId) return { alterado: false, motivo: 'Este fluxo não tem cliente no contexto.' }

  const limpa = tag.trim()
  if (!limpa) throw new Error('Nenhuma tag escolhida.')

  const admin = createAdminClient()
  const cliente = await ler(admin
    .from('clients').select('tags').eq('id', clienteId).eq('tenant_id', ator.tenantId).maybeSingle(), 'buscar o cliente')

  if (!cliente) return { alterado: false, motivo: 'Cliente não encontrado.' }

  const atuais = (cliente.tags as string[] | null) ?? []
  if (!atuais.includes(limpa)) return { alterado: false, motivo: 'O cliente não tinha esta tag.' }

  const { error } = await admin
    .from('clients').update({ tags: atuais.filter(t => t !== limpa) }).eq('id', clienteId).eq('tenant_id', ator.tenantId)

  if (error) throw new Error(`Não consegui alterar as tags: ${error.message}`)

  await emitirEventoDeCliente(EVENTOS.CLIENTE_DADOS_ALTERADOS, clienteId, ctxDaAutomacao(ator), {
    alterou: ['tags'],
    ...extras(ator),
  })

  return { alterado: true, tag: limpa }
}

/** Define (ou tira) o responsável pela oportunidade. */
export async function definirResponsavel(
  ator: AtorDaAutomacao,
  contexto: ContextoDaExecucao,
  usuarioId: string | null,
): Promise<Record<string, unknown>> {
  const leadId = leadDo(contexto)
  if (!leadId) return { atribuido: false, motivo: 'Este fluxo não tem oportunidade no contexto.' }

  // O núcleo da tela: confere a rede E se a pessoa está ativa, e a linha do
  // tempo diz DE quem PARA quem (até 2026-10-09 o "de" era sempre vazio).
  const r = await trocarResponsavelCore(createAdminClient(), ator.tenantId, leadId, usuarioId, {
    actorName: `Automação · ${ator.nome}`,
  })
  if (!r.trocado) {
    return r.motivo ? { atribuido: false, motivo: r.motivo } : { atribuido: true, responsavel: 'sem mudança' }
  }
  return { atribuido: true, responsavel: r.para ?? 'ninguém' }
}

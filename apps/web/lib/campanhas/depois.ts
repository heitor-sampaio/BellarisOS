import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { enviarNaConversa } from '@/lib/inbox/enviar'
import { efeitoDaFalha, ESPERA_DO_EXCESSO_MS, falhaEhDaCliente, FALHAS_SEGUIDAS_QUE_PAUSAM } from './falhas'
import { lerPalavra } from './palavras'
import { gravarPreferencia, lerPreferencia } from './preferencia'
import { pausarPorFalhas, pausarSozinha, type MotivoDaEspera } from './rodada'

/**
 * O que chega depois do envio: a resposta da cliente e a falha que a Meta avisa
 * mais tarde. Nenhum dos dois pode derrubar o webhook: a mensagem dela se grava
 * de qualquer jeito.
 */
export interface RespostaDeCampanha { palavra: 'sair' | 'aceitar' | null; telefone: string | null; clientId: string | null }
const NADA: RespostaDeCampanha = { palavra: null, telefone: null, clientId: null }

/** Marca a campanha respondida e lê a palavra. Só vale palavra de quem recebeu campanha naquela conversa. */
export async function tratarRespostaDeCampanha(m: { tenantId: string; conversationId: string; texto: string; em: string }): Promise<RespostaDeCampanha> {
  try {
    const de = await ler(createAdminClient().rpc('campanha_resposta', { p_tenant: m.tenantId, p_conversa: m.conversationId, p_em: m.em }), 'marcar a resposta à campanha') as
      { telefone: string; client_id: string } | null
    return de ? { palavra: lerPalavra(m.texto), telefone: de.telefone, clientId: de.client_id } : NADA
  } catch (e) {
    console.error('[campanha] resposta:', (e as Error).message)
    return NADA
  }
}

/** Grava o que ela pediu e confirma, uma vez só: quem insiste não recebe outra confirmação. */
export async function atenderPalavra(tenantId: string, conversationId: string, r: RespostaDeCampanha): Promise<void> {
  if (!r.palavra || !r.telefone) return
  try {
    const sair = r.palavra === 'sair'
    const saiuAntes = (await lerPreferencia(tenantId, r.telefone))?.situacao === 'SAIU'
    const mudou = await gravarPreferencia({ tenantId, telefone: r.telefone, situacao: sair ? 'SAIU' : 'ACEITOU', origem: 'resposta', clientId: r.clientId })
    if (!mudou) return
    await enviarNaConversa(tenantId, conversationId,
      sair ? 'Pronto, você não recebe mais as nossas campanhas por aqui.' : `Pronto, você ${saiuAntes ? 'volta a receber' : 'vai receber'} as nossas campanhas por aqui.`,
      { id: null, nome: 'Campanhas' }, { campanha: { destinatarioId: null } })
  } catch (e) {
    console.error('[campanha] atender a palavra:', (e as Error).message)
  }
}

/** A mensagem dada como enviada falhou: sai das enviadas, com o mesmo efeito da falha na hora. */
export async function tratarStatusDaCampanha(tenantId: string, externalId: string): Promise<void> {
  await aplicarFalhaTardia(tenantId, { externalId }, false)
}

/** `naConclusao`: quem enviou descobriu, ao concluir, que a falha já tinha chegado. */
export async function aplicarFalhaTardia(tenantId: string, de: { externalId: string } | { destinatarioId: string }, naConclusao: boolean): Promise<void> {
  try {
    const admin = createAdminClient()
    const [coluna, valor] = 'externalId' in de ? ['external_id', de.externalId] : ['campanha_destinatario_id', de.destinatarioId]
    const m = await ler(admin.from('messages').select('id, campanha_destinatario_id, erro_codigo, erro_texto, provider')
      .eq('tenant_id', tenantId).eq(coluna!, valor!).eq('status', 'failed').not('campanha_destinatario_id', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    'buscar a mensagem da campanha') as { id: string; campanha_destinatario_id: string; erro_codigo: number | null; erro_texto: string | null; provider: string | null } | null
    if (!m) return
    const efeito = efeitoDaFalha(m.erro_codigo, m.erro_texto ?? '', m.provider === 'official')
    const texto = m.erro_texto ?? 'A mensagem não foi entregue.'
    const r = await ler(admin.rpc('campanha_falhou_depois', {
      p_destinatario: m.campanha_destinatario_id,
      p_situacao: efeito === 'saiu' ? 'PULADA' : efeito === 'cliente' ? 'FALHOU' : 'FILA',
      p_motivo: efeito === 'saiu' ? 'saiu' : texto, p_erro: m.erro_codigo, p_conta: !falhaEhDaCliente(m.erro_codigo), p_mensagem: m.id, p_na_conclusao: naConclusao,
    }), 'corrigir o envio da campanha') as { rodada_id: string; viva: boolean; seguidas: number } | null
    if (!r) return
    if (efeito === 'saiu') {
      const d = await ler(admin.from('campanha_destinatarios').select('telefone, client_id').eq('id', m.campanha_destinatario_id).single(), 'ler a cliente da campanha') as { telefone: string; client_id: string }
      await gravarPreferencia({ tenantId, telefone: d.telefone, situacao: 'SAIU', origem: 'meta', clientId: d.client_id })
    }
    if (r.viva && efeito === 'pausar') await pausarSozinha(r.rodada_id, texto)
    else if (r.viva && efeito === 'esperar') {
      const ate = new Date(Date.now() + ESPERA_DO_EXCESSO_MS).toISOString(), motivo: MotivoDaEspera = 'velocidade'
      await gravar(admin.from('campanha_rodadas').update({ espera_ate: ate, espera_motivo: motivo }).eq('id', r.rodada_id)
        .in('situacao', ['NA_FILA', 'ENVIANDO']).or(`espera_ate.is.null,espera_ate.lt.${ate}`), 'marcar a espera')
    }
    else if (r.viva && r.seguidas >= FALHAS_SEGUIDAS_QUE_PAUSAM) await pausarPorFalhas(r.rodada_id, m.campanha_destinatario_id, texto)
  } catch (e) {
    console.error('[campanha] falha tardia:', (e as Error).message)
  }
}

/** Parou ou retomou o marketing pelo próprio WhatsApp (`user_preferences` da Meta). */
export async function tratarPreferenciasDaMeta(tenantId: string, lista: { telefone: string; parar: boolean }[]): Promise<void> {
  for (const p of lista) {
    await gravarPreferencia({ tenantId, telefone: p.telefone, situacao: p.parar ? 'SAIU' : null, origem: 'meta' })
      .catch(e => console.error('[campanha] preferência da Meta:', (e as Error).message))
  }
}

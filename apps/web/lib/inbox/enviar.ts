import { createAdminClient } from '@/lib/supabase/admin'
import { resolverCanal, type EscolhaDeCaixa } from '@/lib/channels/factory'
import { estadoDaJanela } from '@/lib/channels/window'
import { avisoDeCaixaDiferente } from '@/lib/whatsapp/escolha'
import type { ChannelKind } from '@/lib/channels/types'
import { gravar, ler, mensagemDoErro, tentar } from '@/lib/db'
import { falhaDoEnvio, envioIncerto } from '@/lib/inbox/falhas'
import { classificarArquivo, guardarUpload, urlDaMidia, validarArquivo } from '@/lib/inbox/media'
import { numeroRemovidoDaConversa, recusaDoNumeroRemovido } from '@/lib/inbox/numero-removido'
import { ESCOLHA_A_IMAGEM, idDaImagemNaMeta } from '@/lib/templates/imagem-no-envio'
import { extrairVariaveis, montarParametrosEnvio, textoDoEnvio } from '@/lib/templates/core'

/**
 * Quando o contato falou pela última vez NESTA caixa.
 *
 * A janela de 24h é do par (contato, caixa), não da conversa: se o usuário
 * responde pelo número dele e o cliente nunca falou com aquele número, não há
 * janela nenhuma — por mais recente que seja a mensagem na outra caixa.
 *
 * Devolve `null` quando não existe conversa daquele contato naquela caixa, que
 * é a resposta certa: janela fechada.
 */
export async function ultimoInboundNaCaixa(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string, channel: ChannelKind, numeroId: string, externalId: string,
): Promise<string | null> {
  const linha = await ler(admin
    .from('conversations')
    .select('last_inbound_at')
    .eq('tenant_id', tenantId)
    .eq('channel', channel)
    .eq('whatsapp_number_id', numeroId)
    .eq('contact_external_id', externalId)
    .maybeSingle(), 'buscar a janela na caixa de saída')

  return (linha?.last_inbound_at as string | null) ?? null
}

/** O nome que a rede deu à caixa. Só para o aviso ficar legível. */
async function rotuloDaCaixa(
  admin: ReturnType<typeof createAdminClient>, numeroId: string,
): Promise<string> {
  const linha = await ler(admin
    .from('whatsapp_numbers').select('label').eq('id', numeroId).maybeSingle(),
    'buscar o rótulo da caixa')
  return (linha?.label as string | null) ?? 'outro número'
}

/**
 * O envio de uma mensagem numa conversa — o núcleo, sem tela e sem usuário.
 *
 * Saiu de `actions/inbox.ts` porque agora há **dois** remetentes: a pessoa no
 * inbox e o motor de automações. A action continua existindo e passou a chamar
 * daqui; uma segunda implementação divergiria no primeiro ajuste, e a primeira
 * divergência seria justamente a janela de 24h — a regra que, quando falha,
 * marca como "enviado" o que o cliente nunca recebeu.
 *
 * ⚠️ Mora em `lib/` e não em `actions/`: todo export de um arquivo
 * `'use server'` vira endpoint público, e um enviador exposto assim deixaria
 * qualquer cliente mandar mensagem pela conta da clínica.
 */

export interface Remetente {
  /** `users.id` — o id do MEMBRO, não o do auth. Nulo quando é automação. */
  id:   string | null
  nome: string | null
}

export interface ResultadoDoEnvio {
  ok:         boolean
  mensagemId?: string
  externalId?: string
  error?:     string
  /** Canal que atendeu, para quem precisa registrar. */
  provedor?:  string
  /** A caixa por onde SAIU — pode não ser a da conversa. */
  numeroId?:  string | null
  /**
   * O que o cliente vai estranhar, quando a caixa de saída não é a da conversa.
   * Vazio no caso comum. Quem mostra é a tela; quem decide é `escolha.ts`.
   */
  aviso?:     string | null
  /** Quando o provedor recusou (ou sumiu no meio): o que a campanha lê para decidir a fila. */
  falha?:     { codigo: number | null; texto: string; bruto: string; incerta: boolean }
}

/** A campanha que manda (23/12): a mensagem não conta como resposta da equipe. */
export interface EnvioDeCampanha {
  /** Nulo: a confirmação de quem saiu ou voltou, que não é de nenhum envio. */
  destinatarioId: string | null
}

const daCampanha = (c?: EnvioDeCampanha) => (c ? { de_campanha: true, campanha_destinatario_id: c.destinatarioId } : {})

function falhaDoProvedor(e: unknown): NonNullable<ResultadoDoEnvio['falha']> {
  return { ...falhaDoEnvio(e), bruto: e instanceof Error ? e.message : String(e), incerta: envioIncerto(e) }
}

/**
 * O provedor ACEITOU: nada daqui em diante pode dar a mensagem por falhada, ou
 * alguém a manda de novo a quem já recebeu. Se o id não se grava, fica o status.
 */
async function registrarAceita(admin: ReturnType<typeof createAdminClient>, mensagemId: string, externalId: string, provider: string): Promise<void> {
  const { error } = await admin.from('messages').update({ status: 'sent', external_id: externalId, provider }).eq('id', mensagemId)
  if (!error) return
  console.error('[enviar] registrar a mensagem aceita:', error.message)
  await tentar(admin.from('messages').update({ status: 'sent', provider }).eq('id', mensagemId), 'marcar a mensagem como enviada')
}

export async function enviarNaConversa(
  tenantId: string,
  conversationId: string,
  texto: string,
  remetente: Remetente,
  opcoes?: {
    replyToExternalId?: string | null
    /**
     * Sai pela caixa DA CONVERSA, ignorando o número próprio do remetente.
     *
     * A regra é "o usuário fala pelo número dele" (decisão do Heitor,
     * 2026-09-25), e ela vale por padrão. Isto é a escapatória de um clique que
     * a tela oferece junto com o aviso: sem ela, quem tem número próprio ficaria
     * impedido de responder qualquer conversa que não tenha nascido nele — a
     * decisão viraria uma parede.
     */
    pelaCaixaDaConversa?: boolean
    campanha?: EnvioDeCampanha
  },
): Promise<ResultadoDoEnvio> {
  const admin = createAdminClient()

  const conv = await ler(admin
    .from('conversations')
    .select('id, channel, tenant_id, branch_id, status, contact_phone, contact_external_id, last_inbound_at, whatsapp_number_id')
    .eq('id', conversationId)
    .eq('tenant_id', tenantId)
    .maybeSingle(), 'buscar a conversa')

  if (!conv) return { ok: false, error: 'Conversa não encontrada' }
  if (conv.status === 'closed') return { ok: false, error: 'Conversa encerrada' }

  const channel = conv.channel as ChannelKind
  const caixaDaConversa = conv.whatsapp_number_id as string | null

  // O número da conversa foi REMOVIDO da clínica (r2-cfg-06): ela fica no
  // inbox como estava, mas não se responde por ela — e o motivo é dito.
  const removido = await numeroRemovidoDaConversa(admin, caixaDaConversa)
  if (removido) return { ok: false, error: recusaDoNumeroRemovido(removido) }

  // De onde sai? Um lugar só decide — antes havia um `if` com forma de WhatsApp
  // e um `else` que marcava a mensagem como "enviada" sem enviar nada.
  //
  // `tipo: 'conversa'` NÃO quer dizer "pela caixa da conversa a qualquer
  // custo": quer dizer "esta é a caixa da conversa, e este é quem está
  // falando". Quem tem número próprio vence — decisão do Heitor, e o custo dela
  // está tratado logo abaixo, na janela.
  const escolha: EscolhaDeCaixa = {
    tipo: 'conversa',
    numeroId: caixaDaConversa,
    // `userId: null` desliga a precedência do usuário — é o que a escapatória
    // da tela pede quando quem atende prefere manter a conversa no número que
    // o cliente conhece.
    userId: opcoes?.pelaCaixaDaConversa ? null : remetente.id,
  }
  const canal = await resolverCanal(tenantId, channel, escolha)

  if (!canal && channel !== 'manual') {
    return {
      ok: false,
      error: `Canal ${channel} não está conectado. Configure em Configurações → Integrações.`,
    }
  }

  // ── A janela é da CAIXA QUE VAI ENVIAR, não da conversa ────────────────────
  //
  // Quando o usuário fala pelo número dele e o cliente nunca falou com aquele
  // número, não existe janela — por mais recente que seja a última mensagem na
  // outra caixa. Usar `conv.last_inbound_at` aqui faria o sistema achar que
  // pode mandar texto livre, gravar a mensagem, e só então a Meta recusar com
  // um 400 genérico. É exatamente o "enviado" mentiroso que esta função existe
  // para não produzir.
  const caixaDiferente = !!canal?.numeroId && !!caixaDaConversa
    && canal.numeroId !== caixaDaConversa

  const ultimoInbound = caixaDiferente
    ? await ultimoInboundNaCaixa(
        admin, tenantId, channel, canal!.numeroId!,
        conv.contact_external_id as string,
      )
    : (conv.last_inbound_at as string | null)

  const janela = estadoDaJanela(channel, ultimoInbound, canal?.nome)
  if (!janela.aberta) {
    // A falha precisa dizer POR QUE, senão quem atende tenta de novo.
    return {
      ok: false,
      error: caixaDiferente
        ? `Janela fechada no seu número (${canal!.rotulo}): este contato nunca falou `
          + `com ele. Envie um template ou responda pelo número da conversa.`
        : (janela.motivo ?? 'Janela de resposta fechada.'),
    }
  }

  // O rótulo da caixa da conversa é buscado AQUI, antes do envio, e não junto
  // com o aviso lá embaixo. Aquele trecho roda dentro do `try` que trata a
  // falha do provedor: uma consulta que lança ali marcaria como FALHADA uma
  // mensagem que o cliente já recebeu — e quem atende reenviaria. Aviso é
  // cosmético e não pode decidir o destino do envio.
  const rotuloDaConversa = caixaDiferente && caixaDaConversa
    ? await rotuloDaCaixa(admin, caixaDaConversa)
    : null

  const { data: msg, error } = await admin
    .from('messages')
    .insert({
      conversation_id: conversationId,
      tenant_id:       tenantId,
      direction:       'outbound',
      content:         texto.trim(),
      channel:         conv.channel,
      status:          'sending',
      sent_by_id:      remetente.id,
      sent_by_name:    remetente.nome,
      // A caixa fica na MENSAGEM porque ela pode divergir da conversa.
      whatsapp_number_id: canal?.numeroId ?? null,
      reply_to_external_id: opcoes?.replyToExternalId ?? null,
      ...daCampanha(opcoes?.campanha),
    })
    .select('id')
    .single()

  if (error || !msg) return { ok: false, error: error?.message ?? 'Erro ao gravar a mensagem.' }
  const mensagemId = msg.id as string

  if (!canal) {
    // `manual`: nota interna, não tem para onde enviar. Fica registrada.
    await gravar(admin.from('messages').update({ status: 'sent' }).eq('id', mensagemId), 'marcar a mensagem como enviada')
    return { ok: true, mensagemId }
  }

  // O destinatário é o id do contato NO CANAL: telefone no WhatsApp, PSID ou
  // IGSID nos canais da Meta. Telefone primeiro quando existe: a chave da
  // conversa pode ser um @lid, que funciona, mas o número é o identificador
  // estável dos dois lados.
  const destino = (conv.contact_phone as string | null) ?? (conv.contact_external_id as string | null)
  if (!destino) {
    await gravar(admin.from('messages').update({ status: 'failed' }).eq('id', mensagemId), 'marcar a mensagem como falhada')
    return { ok: false, error: 'Esta conversa não tem um destinatário identificado.', mensagemId }
  }

  try {
    const { externalId } = await canal.provider.send(destino, texto.trim(), {
      replyToExternalId: opcoes?.replyToExternalId ?? undefined,
    })
    await registrarAceita(admin, mensagemId, externalId, canal.nome)

    // A conversa ADQUIRE a caixa no primeiro envio bem-sucedido — e só se ainda
    // não tiver uma. É assim que a conversa nascida em `createConversationForLead`
    // (que nasce sem caixa) passa a ter a sua, no mesmo instante e pelo mesmo
    // motivo que `provider` já era gravado.
    //
    // ⚠️ NUNCA sobrescreve. Se a conversa já tem caixa e o usuário respondeu
    // pela dele, a conversa continua sendo da caixa original: é por ela que o
    // cliente conhece este atendimento, e é nela que a resposta dele vai cair.
    //
    // `tentar` e não `gravar`, de propósito: isto roda DEPOIS de a mensagem ter
    // saído de verdade. Um `gravar` que lança aqui cairia no `catch` abaixo e
    // marcaria como FALHADA uma mensagem que o cliente já recebeu — e quem
    // atende reenviaria. O carimbo é recuperável (o próximo envio bem-sucedido
    // o faz); dar a mensagem por perdida, não.
    if (!caixaDaConversa && canal.numeroId) {
      await tentar(admin
        .from('conversations')
        .update({ whatsapp_number_id: canal.numeroId, provider: canal.nome })
        .eq('id', conversationId)
        .is('whatsapp_number_id', null), 'carimbar a caixa na conversa')
    }

    // O aviso volta junto com o sucesso — não para pedir permissão (a tela já
    // avisou antes de digitar), mas para quem chamou por fora do inbox poder
    // registrar que a mensagem saiu por outra caixa. Puro: nada de consulta
    // aqui dentro, pelo motivo explicado em `rotuloDaConversa`.
    const aviso = caixaDiferente && rotuloDaConversa
      ? avisoDeCaixaDiferente(
          { id: canal.numeroId!, label: canal.rotulo ?? 'seu número' },
          { id: caixaDaConversa!, label: rotuloDaConversa },
        )
      : null

    return {
      ok: true, mensagemId, externalId,
      provedor: canal.nome, numeroId: canal.numeroId, aviso,
    }
  } catch (e) {
    // A falha fica visível na conversa em vez de virar um "enviado" mentiroso.
    console.error('[enviarNaConversa]', e)
    // O motivo fica na mensagem: a bolha diz por que não saiu, também depois.
    const falha = falhaDoProvedor(e)
    await gravar(admin.from('messages')
      .update({ status: 'failed', erro_codigo: falha.codigo, erro_texto: falha.texto })
      .eq('id', mensagemId), 'marcar a mensagem como falhada')
    return { ok: false, error: (e as Error).message, mensagemId, falha }
  }
}

/**
 * O envio de um MODELO aprovado (template) numa conversa — o núcleo, sem tela
 * e sem usuário, como `enviarNaConversa`. Dois remetentes: a pessoa no inbox
 * (`sendTemplateMessage`) e a automação, que abre a conversa pelo número
 * padrão (AX-06, R10 — o Heitor, 26/11, na página de perguntas: "Está no
 * escopo: construir (com os modelos aprovados pela Meta na automação)") ou
 * fala fora das 24 h.
 *
 * Não passa pela janela de 24 h de propósito: é ela que o modelo contorna. O
 * que vale é o modelo estar APROVADO e ser da conta (WABA) do número que envia.
 */
export async function enviarModeloNaConversa(
  tenantId: string,
  conversationId: string,
  templateId: string,
  valores: Record<string, string>,
  remetente: Remetente,
  opcoes: {
    /**
     * `users.id` de quem envia, para a precedência "o usuário fala pelo número
     * dele". Nulo (a automação): sai pela caixa da conversa.
     */
    userId: string | null
    campanha?: EnvioDeCampanha
    /** A imagem do cabeçalho, no nosso bucket. Sem ela, a do template. */
    imagem?: string | null
  },
): Promise<ResultadoDoEnvio> {
  const admin = createAdminClient()

  const conv = await ler(admin
    .from('conversations')
    .select('id, channel, status, contact_phone, contact_external_id, whatsapp_number_id')
    .eq('id', conversationId)
    .eq('tenant_id', tenantId)
    .maybeSingle(), 'buscar a conversa') as {
      id: string; channel: string; status: string
      contact_phone: string | null; contact_external_id: string | null; whatsapp_number_id: string | null
    } | null

  if (!conv) return { ok: false, error: 'Conversa não encontrada' }
  if (conv.status === 'closed') return { ok: false, error: 'Conversa encerrada' }
  // O número da conversa foi removido (r2-cfg-06): não se responde por ela.
  const removido = await numeroRemovidoDaConversa(admin, conv.whatsapp_number_id)
  if (removido) return { ok: false, error: recusaDoNumeroRemovido(removido) }

  const t = await ler(admin
    .from('message_templates')
    .select('id, name, language, status, header_text, body_text, footer_text, waba_id, nao_suportado, header_formato, header_imagem_path')
    .eq('id', templateId)
    .eq('tenant_id', tenantId)
    .maybeSingle(), 'buscar o template') as {
      id: string; name: string; language: string; status: string
      header_text: string | null; body_text: string; footer_text: string | null
      waba_id: string | null; nao_suportado: string | null
      header_formato: string; header_imagem_path: string | null
    } | null

  if (!t) return { ok: false, error: 'Template não encontrado.' }
  if (t.status !== 'APPROVED') {
    return { ok: false, error: 'Este template ainda não foi aprovado pela Meta.' }
  }
  if (t.nao_suportado) return { ok: false, error: t.nao_suportado }
  const imagem = t.header_formato === 'IMAGE' ? opcoes.imagem ?? t.header_imagem_path : null
  if (t.header_formato === 'IMAGE' && !imagem) return { ok: false, error: ESCOLHA_A_IMAGEM }

  // Variável em branco vira um buraco visível na mensagem do cliente
  // ("Olá, , seu horário"). Melhor barrar aqui.
  const faltando = extrairVariaveis(t.header_text, t.body_text)
    .filter(v => !valores[v]?.trim())
  if (faltando.length > 0) {
    return { ok: false, error: `Preencha: ${faltando.map(v => `{{${v}}}`).join(', ')}` }
  }
  // Sobrou chave depois de preencher (um `{{1}}` posicional, que o sistema não
  // reconhece como variável): o cliente receberia as chaves literais. Recusa.
  if (/\{\{[^}]*\}\}/.test(textoDoEnvio(t, valores))) {
    return { ok: false, error: 'Este template tem variáveis num formato que o sistema não preenche.' }
  }

  // Mesma caixa que a lista de templates usou para decidir o que oferecer —
  // senão a tela mostra o catálogo de uma WABA e o envio tenta por outra.
  const canal = await resolverCanal(tenantId, 'whatsapp', {
    tipo: 'conversa', numeroId: conv.whatsapp_number_id, userId: opcoes.userId,
  })
  if (!canal?.provider.sendTemplate) {
    return { ok: false, error: 'Templates exigem o WhatsApp Oficial conectado.' }
  }

  // O template tem de ser da WABA que vai enviar: um `templateId` de outra
  // conta de negócio daria 404 na Meta com a mensagem já gravada aqui.
  const { getNumero } = await import('@/lib/whatsapp/factory')
  const numeroDeSaida = canal.numeroId ? await getNumero(canal.numeroId) : null
  if (!numeroDeSaida?.wabaId || t.waba_id !== numeroDeSaida.wabaId) {
    return {
      ok: false,
      error: `Este template não existe na conta do número ${canal.rotulo ?? 'de saída'}.`,
    }
  }

  const destino = conv.contact_phone ?? conv.contact_external_id
  if (!destino) return { ok: false, error: 'Esta conversa não tem um destinatário identificado.' }

  // O histórico guarda o texto JÁ preenchido: é o que o cliente leu. O vínculo
  // com o template fica em `template_id`, para auditar o que foi disparado (e
  // para o "Tentar de novo" refazer os valores — R11).
  const { data: msgRow, error: erroInsert } = await admin
    .from('messages')
    .insert({
      conversation_id: conversationId,
      tenant_id:       tenantId,
      direction:       'outbound',
      content:         textoDoEnvio(t, valores),
      channel:         'whatsapp',
      status:          'sending',
      sent_by_id:      remetente.id,
      sent_by_name:    remetente.nome,
      template_id:     t.id,
      ...(imagem ? { media_type: 'image', media_path: imagem } : {}),
      // A caixa que ENVIA, na mensagem (§9.8.0).
      whatsapp_number_id: canal.numeroId ?? null,
      ...daCampanha(opcoes.campanha),
    })
    .select('id')
    .single()

  if (erroInsert || !msgRow) return { ok: false, error: erroInsert?.message ?? 'Erro ao gravar a mensagem.' }
  const mensagemId = (msgRow as { id: string }).id

  try {
    const { externalId } = await canal.provider.sendTemplate(destino, {
      name:       t.name,
      language:   t.language,
      components: montarParametrosEnvio(t, valores, imagem ? await idDaImagemNaMeta(canal, imagem) : null),
    })
    await registrarAceita(admin, mensagemId, externalId, canal.nome)

    // A conversa sem caixa adquire a de saída no primeiro envio que deu certo —
    // a regra de `enviarNaConversa`. `tentar`: a mensagem JÁ saiu.
    if (!conv.whatsapp_number_id && canal.numeroId) {
      await tentar(admin
        .from('conversations')
        .update({ whatsapp_number_id: canal.numeroId, provider: canal.nome })
        .eq('id', conversationId)
        .is('whatsapp_number_id', null), 'carimbar a caixa na conversa')
    }
    return { ok: true, mensagemId, externalId, provedor: canal.nome, numeroId: canal.numeroId }
  } catch (sendErr) {
    console.error('[enviarModeloNaConversa]', sendErr)
    // O motivo fica na mensagem (a bolha o mostra) — o 131042, sem forma de
    // pagamento na Meta, é o que mais chega aqui.
    const falha = falhaDoProvedor(sendErr)
    await gravar(admin.from('messages')
      .update({ status: 'failed', erro_codigo: falha.codigo, erro_texto: falha.texto })
      .eq('id', mensagemId), 'marcar a mensagem como falhada')
    return { ok: false, error: falha.texto, mensagemId, falha }
  }
}

/** O arquivo a mandar. `path` = já está no bucket (a imagem da campanha); sem ele, é guardado aqui. */
export interface MidiaParaEnviar {
  bytes:    ArrayBuffer
  mimeType: string
  filename: string
  legenda:  string
  path?:    string
}

/**
 * O envio de um ARQUIVO numa conversa: o núcleo de `sendMediaMessage`, com as
 * mesmas travas de `enviarNaConversa`. Saiu da action em 23/12, quando a
 * campanha passou a mandar imagem.
 *
 * O arquivo sobe para o NOSSO bucket antes de ir para o provedor: o histórico
 * tem o anexo mesmo quando o envio falha.
 */
export async function enviarMidiaNaConversa(
  tenantId: string, conversationId: string, midia: MidiaParaEnviar, remetente: Remetente,
  opcoes: {
    /** `users.id` de quem envia, pela precedência "o usuário fala pelo número dele". Nulo: a caixa da conversa. */
    userId: string | null
    campanha?: EnvioDeCampanha
  },
): Promise<ResultadoDoEnvio> {
  const admin = createAdminClient()
  const { data: conv, error: erroConv } = await admin
    .from('conversations')
    .select('id, channel, status, contact_phone, contact_external_id, last_inbound_at, whatsapp_number_id')
    .eq('id', conversationId).eq('tenant_id', tenantId)
    .maybeSingle<{
      id: string; channel: string; status: string; contact_phone: string | null
      contact_external_id: string | null; last_inbound_at: string | null; whatsapp_number_id: string | null
    }>()
  if (erroConv) return { ok: false, error: erroConv.message }
  if (!conv) return { ok: false, error: 'Conversa não encontrada' }
  if (conv.status === 'closed') return { ok: false, error: 'Conversa encerrada' }

  const channel = conv.channel as ChannelKind
  const kind = classificarArquivo(midia.mimeType)
  const problema = validarArquivo(kind, midia.mimeType, midia.bytes.byteLength)
  if (problema) return { ok: false, error: problema }

  const caixaDaConversa = conv.whatsapp_number_id
  // O número da conversa foi removido (r2-cfg-06): não se responde por ela.
  const removido = await numeroRemovidoDaConversa(admin, caixaDaConversa)
  if (removido) return { ok: false, error: recusaDoNumeroRemovido(removido) }

  const canal = await resolverCanal(tenantId, channel, { tipo: 'conversa', numeroId: caixaDaConversa, userId: opcoes.userId })
  if (!canal && channel !== 'manual') {
    return { ok: false, error: `Canal ${channel} não está conectado. Configure em Configurações → Integrações.` }
  }
  if (canal && !canal.provider.sendMedia) {
    return { ok: false, error: 'Este canal não aceita anexo pela integração atual.' }
  }

  // Anexo obedece à janela de 24h igual a texto, e a janela é da CAIXA QUE VAI
  // ENVIAR: respondendo pelo número do usuário, a conversa pode estar dentro
  // da janela e a caixa dele fora.
  const caixaDiferente = !!canal?.numeroId && !!caixaDaConversa && canal.numeroId !== caixaDaConversa
  const ultimoInbound = caixaDiferente
    ? await ultimoInboundNaCaixa(admin, tenantId, channel, canal!.numeroId!, conv.contact_external_id as string)
    : conv.last_inbound_at
  const janela = estadoDaJanela(channel, ultimoInbound, canal?.nome)
  if (!janela.aberta) {
    return {
      ok: false,
      error: caixaDiferente
        ? `Janela fechada no seu número (${canal!.rotulo}): este contato nunca falou `
          + `com ele. Responda pelo número da conversa para enviar este arquivo.`
        : (janela.motivo ?? 'Janela de resposta fechada.'),
    }
  }

  let guardado: { path: string; url: string }
  try {
    if (midia.path) {
      const url = await urlDaMidia(midia.path)
      if (!url) return { ok: false, error: 'Falha ao gerar o link do arquivo.' }
      guardado = { path: midia.path, url }
    } else {
      guardado = await guardarUpload(tenantId, conversationId, midia.bytes, midia.mimeType, midia.filename)
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? mensagemDoErro(e) : 'Falha ao guardar o arquivo.' }
  }

  const { data: msg, error } = await admin.from('messages').insert({
    conversation_id: conversationId,
    tenant_id:       tenantId,
    direction:       'outbound',
    // Sem legenda, o nome do arquivo é o que a lista de conversas mostra:
    // melhor que uma prévia em branco.
    content:         midia.legenda || midia.filename || `[${kind}]`,
    channel,
    status:          'sending',
    sent_by_id:      remetente.id,
    sent_by_name:    remetente.nome,
    media_type:      kind,
    media_path:      guardado.path,
    // A caixa que ENVIA, na mensagem (§9.8.0), como no texto e no template.
    whatsapp_number_id: canal?.numeroId ?? null,
    ...daCampanha(opcoes.campanha),
  }).select('id').single<{ id: string }>()
  if (error || !msg) return { ok: false, error: error?.message ?? 'Erro ao gravar a mensagem.' }
  const mensagemId = msg.id

  if (!canal) {
    // `manual`: nota interna com anexo. Fica registrada e pronto.
    await gravar(admin.from('messages').update({ status: 'sent' }).eq('id', mensagemId), 'marcar a mensagem como enviada')
    return { ok: true, mensagemId }
  }

  const falhou = async (falha: NonNullable<ResultadoDoEnvio['falha']>): Promise<ResultadoDoEnvio> => {
    await gravar(admin.from('messages')
      .update({ status: 'failed', erro_codigo: falha.codigo, erro_texto: falha.texto })
      .eq('id', mensagemId), 'marcar a mensagem como falhada')
    return { ok: false, error: falha.texto, mensagemId, falha }
  }
  const destino = conv.contact_phone ?? conv.contact_external_id
  if (!destino) {
    const texto = 'Esta conversa não tem um destinatário identificado.'
    return falhou({ codigo: null, texto, bruto: texto, incerta: false })
  }

  try {
    const { externalId } = await canal.provider.sendMedia!(destino, {
      kind, bytes: midia.bytes, url: guardado.url, mimeType: midia.mimeType,
      filename: midia.filename, caption: midia.legenda || undefined,
    })
    await registrarAceita(admin, mensagemId, externalId, canal.nome)
    // A conversa sem caixa adquire a de saída (regra de `enviarNaConversa`);
    // `tentar` porque o arquivo JÁ saiu.
    if (!caixaDaConversa && canal.numeroId) {
      await tentar(admin.from('conversations')
        .update({ whatsapp_number_id: canal.numeroId, provider: canal.nome })
        .eq('id', conversationId).is('whatsapp_number_id', null), 'carimbar a caixa na conversa')
    }
    return { ok: true, mensagemId, externalId, provedor: canal.nome, numeroId: canal.numeroId }
  } catch (e) {
    console.error('[enviarMidiaNaConversa]', e)
    return falhou(falhaDoProvedor(e))
  }
}

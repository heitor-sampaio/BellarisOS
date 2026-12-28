'use server'

import { conferirLimite } from '@estetica-os/nucleo/lib/planos/limites'
import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import type { WhatsAppConfig } from '@/lib/whatsapp/types'
import { integracaoConectada, integracaoDesconectada } from '@/lib/events/integracao'
import { ler, mensagemDoErro } from '@/lib/db'
import { enderecoPublico } from '@/lib/whatsapp/endereco-publico'
import { mascararSegredos, mesclarSegredos } from '@/lib/integracoes/sem-segredo'
import { cifrarSegredos, decifrarSegredos } from '@/lib/integracoes/cofre'
import { conectarPeloCadastro, inscreverContaNosWebhooks } from '@/lib/whatsapp/cadastro-incorporado'
import type { ModoOficial } from '@/lib/whatsapp/modo-oficial'
import { acompanharCatalogos } from '@/lib/templates/catalogo'
import { rotuloDaConexao, validarNomeDaConexao } from '@/lib/whatsapp/rotulo'
import { nomeDoNumeroNaMeta } from '@/lib/whatsapp/nome-na-meta'
import { dispararHistoricoUazapi } from '@/lib/whatsapp/historico-uazapi'
import { getCobrancaDoWhatsapp, getGastoDoWhatsapp, type GastoDoMes } from '@/lib/metrics/whatsapp'
import { conferirSaude, conferirSaudeSemParar, lerSaudeDaRede } from '@/lib/whatsapp/saude'
import { enderecoDoLugar, situacaoDe, type Motivo, type Qualidade, type Situacao } from '@/lib/whatsapp/saude-regras'
import { gravarLimiteDeGasto, lerLimiteDeGasto } from '@/lib/whatsapp/gasto'
import { limiteDoNumero } from '@/lib/whatsapp/limite'
import { parseDinheiro, DINHEIRO_INVALIDO } from '@estetica-os/utils'
import { marcarNumeroComoRemovido } from '@/lib/whatsapp/remover'
import type { CobrancaDoNumero } from '@/lib/whatsapp/cobranca'

export interface IntegrationConfig {
  id:         string
  provider:   string
  config:     Record<string, unknown>
  is_active:  boolean
  updated_at: string
}

/**
 * Salva UMA caixa de WhatsApp.
 *
 * Substituiu `saveWhatsAppConfig(provider, config, isActive)`, que escrevia em
 * `integration_configs` com `onConflict: 'tenant_id,provider'` — ou seja, o
 * segundo número oficial da rede APAGAVA o primeiro.
 *
 * `numeroId` nulo cria uma caixa; preenchido, atualiza aquela linha (conferindo
 * que ela é desta rede, pelo mesmo motivo de `uazapi-connection.ts`).
 */
/**
 * As chaves que a TELA grava em cada provedor — e só elas.
 *
 * O formulário aceitava qualquer chave: quem tinha `settings: MANAGE` gravava
 * um `baseUrl` apontando para onde quisesse, e o servidor fazia a chamada
 * levando o token da caixa (SSRF). Chave fora da lista é descartada.
 */
const CHAVES_DA_CONFIG: Record<WhatsAppConfig['provider'], string[]> = {
  uazapi:   ['token', 'baseUrl'],
  official: ['phoneNumberId', 'accessToken', 'verifyToken', 'appSecret', 'wabaId', 'modo'],
}

export async function salvarNumeroWhatsApp(
  numeroId:  string | null,
  provider:  WhatsAppConfig['provider'],
  config:    Record<string, string>,
  isActive:  boolean,
  // Quem fala pelo número NÃO entra aqui: é `atualizarVinculosDoNumero`, a
  // única escrita em `whatsapp_number_users`.
  extras?:   { rotulo?: string; branchId?: string | null },
): Promise<{ ok: boolean; numeroId?: string; error?: string; avisos?: string[] }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()

  // Estado anterior, para o evento sair só na TRAVESSIA. Este formulário também
  // é usado para corrigir uma credencial com a integração já no ar, e emitir
  // "conectada" a cada salvamento faria a corrente contar uma reconexão que não
  // houve.
  const anterior = numeroId
    ? await ler(admin
        .from('whatsapp_numbers')
        .select('id, is_active, label, config, waba_id')
        .eq('id', numeroId)
        .eq('tenant_id', ctx.tenantId!)
        // O removido não volta por aqui (whatsapp-push.md): conecta-se de novo, numa linha nova.
        .is('removido_em', null)
        .maybeSingle(), 'buscar a caixa de WhatsApp')
    : null

  if (numeroId && !anterior) return { ok: false, error: 'Conexão não encontrada nesta rede.' }
  // Ligar um número (novo, ou que estava desligado) conta para o LIMITE do plano.
  if (isActive && !(anterior?.is_active)) {
    const limite = await conferirLimite(ctx.tenantId!, 'whatsapp')
    if (limite) return { ok: false, error: limite }
  }

  // Só as chaves do provedor, e sem string vazia. O segredo que a tela
  // recebeu mascarado volta como marcador: vale o que está no banco.
  const permitidas = CHAVES_DA_CONFIG[provider] ?? []
  const cleanConfig = mesclarSegredos(Object.fromEntries(
    Object.entries(config).filter(([k, v]) => permitidas.includes(k) && typeof v === 'string' && v.trim() !== '')
  ) as Record<string, string>, (anterior?.config ?? null) as Record<string, unknown> | null)
  if (cleanConfig.baseUrl && !enderecoPublico(cleanConfig.baseUrl)) {
    return { ok: false, error: 'O endereço do servidor precisa ser público e começar com https://.' }
  }

  // A caixa conectada pelo cadastro incorporado tem o token de negócio que a
  // Meta emitiu — e a tela nem o recebe (`listarNumerosWhatsApp`). Gravar o
  // formulário manual por cima apagaria a credencial: o que muda por aqui é só
  // ligar e desligar; para trocar de conta, conecta-se de novo pela Meta.
  const configAnterior = (anterior?.config ?? {}) as Record<string, unknown>
  if (configAnterior.conexao === 'cadastro_incorporado') {
    const { error } = await admin.from('whatsapp_numbers')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', anterior!.id as string)
    if (error) return { ok: false, error: error.message }
    if (isActive !== (anterior?.is_active ?? false)) {
      await (isActive
        ? integracaoConectada(provider, ctx, anterior!.label as string, anterior!.id as string)
        : integracaoDesconectada(provider, ctx, 'pedido', anterior!.label as string, anterior!.id as string))
    }
    // Ligar puxa os templates da conta; desligar tira os da conta que ficou
    // sem número (lib/templates/catalogo.ts).
    const { avisos } = await acompanharCatalogos(ctx.tenantId!,
      isActive && !anterior?.is_active ? [anterior!.waba_id as string | null] : [])
    if (isActive) await conferirSaudeSemParar(anterior!.id as string)
    revalidatePath('/admin/settings')
    revalidatePath('/admin/templates')
    return { ok: true, numeroId: anterior!.id as string, avisos }
  }

  // O nome escolhido; sem ele, o que a conexão já tem; sem nome de verdade, o
  // da conta na Meta (a oficial) — nunca o id técnico (lib/whatsapp/rotulo.ts).
  const nome = {
    escolhido: extras?.rotulo, atual: anterior?.label as string | undefined,
    tecnico: cleanConfig.phoneNumberId, padrao: provider === 'uazapi' ? 'WhatsApp' : 'WhatsApp Oficial',
  }
  let rotulo = rotuloDaConexao(nome)
  if (provider === 'official' && rotulo === nome.padrao) {
    // O segredo mantido pelo marcador vem CIFRADO do banco: a Meta recebe o texto.
    rotulo = rotuloDaConexao({ ...nome, daMeta: await nomeDoNumeroNaMeta(decifrarSegredos(cleanConfig)) })
  }

  // A costura de teste (`graphBase`, a Graph falsa do E2E) nunca vem da tela,
  // mas a config é remontada campo a campo: quem já a tinha no banco continua
  // com ela — senão o próximo envio da caixa de teste iria à Meta de verdade.
  const graphBase = typeof configAnterior.graphBase === 'string' ? configAnterior.graphBase : undefined

  const campos = {
    tenant_id:       ctx.tenantId!,
    provider,
    label:           rotulo,
    // Os segredos vão CIFRADOS ao banco (lib/integracoes/cofre.ts).
    config:          cifrarSegredos({ ...cleanConfig, ...(graphBase ? { graphBase } : {}) }),
    phone_number_id: cleanConfig.phoneNumberId ?? null,
    waba_id:         cleanConfig.wabaId ?? null,
    is_active:       isActive,
    ...(extras?.branchId !== undefined ? { branch_id: extras.branchId } : {}),
    updated_at:      new Date().toISOString(),
  }

  const { data, error } = anterior
    ? await admin.from('whatsapp_numbers').update(campos)
        .eq('id', anterior.id as string).select('id').single()
    : await admin.from('whatsapp_numbers').insert(campos).select('id').single()

  if (error) return { ok: false, error: error.message }
  const id = data!.id as string

  // Aqui havia um `desativarOutroProvedorWhatsApp`: ativar um provedor derrubava
  // o outro, porque duas conexões ativas eram estado inválido quando a rede só
  // podia ter um número. Agora é o normal.

  // Na API oficial, guardar as credenciais com `is_active` É conectar — não há
  // pareamento nem handshake depois disso.
  if (isActive !== (anterior?.is_active ?? false)) {
    await (isActive
      ? integracaoConectada(provider, ctx, rotulo, id)
      : integracaoDesconectada(provider, ctx, 'pedido', rotulo, id))
  }

  // WhatsApp Web com conta própria ligado agora: o histórico do pareamento vem
  // para o inbox, depois da resposta (lib/whatsapp/historico-uazapi.ts).
  if (provider === 'uazapi' && isActive && !anterior?.is_active) {
    await dispararHistoricoUazapi(ctx.tenantId!, id)
  }

  // O catálogo de templates acompanha o número oficial: ligado (ou com a conta
  // trocada), puxa a conta da Meta; desligado, tira os da conta que ficou sem
  // número. Só daqui — na Meta não se apaga nada.
  let avisos: string[] = []
  if (provider === 'official') {
    const contaNova = isActive && (!anterior?.is_active || anterior?.waba_id !== campos.waba_id)
    avisos = (await acompanharCatalogos(ctx.tenantId!, contaNova ? [campos.waba_id] : [])).avisos
    revalidatePath('/admin/templates')
    // A conta nos webhooks (F7c, 2026-11-02): o salvar manual não inscrevia, e
    // o número ficava "conectado" sem mensagem nenhuma chegar. Com o número
    // ligado, a inscrição é feita com o token informado (é o app DONO do
    // token que passa a receber). O que der errado não desfaz o salvar — a
    // credencial é da clínica —, mas vira aviso: sem isso, nada chega.
    if (isActive) avisos = [...avisos, ...await inscricaoDaCredencialManual(cleanConfig, graphBase)]
    if (isActive) await conferirSaudeSemParar(id)
  }

  revalidatePath('/admin/settings')
  return { ok: true, numeroId: id, avisos }
}

/** Os avisos da inscrição da credencial colada à mão nos webhooks (vazio = inscrita). */
async function inscricaoDaCredencialManual(
  config: Record<string, string>, graphBase: string | undefined,
): Promise<string[]> {
  if (!config.wabaId) {
    return ['Sem o WABA ID, o BellarisOS não consegue inscrever a conta nos webhooks: as mensagens só chegam '
      + 'se a inscrição (subscribed_apps) e o webhook estiverem feitos no painel do seu app na Meta.']
  }
  // O token mantido pelo marcador vem CIFRADO do banco: a Meta recebe o texto.
  const token = String(decifrarSegredos(config).accessToken ?? '')
  const erro = await inscreverContaNosWebhooks(config.wabaId, token, graphBase)
  if (!erro) return []
  console.error('[salvarNumeroWhatsApp] subscribed_apps:', erro)
  return [`A Meta não aceitou inscrever a conta ${config.wabaId} nos webhooks do seu app (${erro}). `
    + 'Sem isso, nenhuma mensagem chega ao BellarisOS: confira se o token tem a permissão whatsapp_business_management.']
}

/**
 * As caixas de WhatsApp da rede, para a tela de integrações.
 *
 * `config` vai SEM credencial: o segredo guardado vira o marcador
 * `SEGREDO_GUARDADO` (`lib/integracoes/sem-segredo.ts`), e salvar com ele
 * mantém o do banco (`mesclarSegredos` em `salvarNumeroWhatsApp`). Até
 * 2026-10-03 o token ia inteiro para a tela.
 */
export interface NumeroNaTela {
  id:        string
  provider:  string
  label:     string
  phone:     string | null
  isActive:  boolean
  isDefault: boolean
  managed:   boolean
  branchId:  string | null
  userIds:   string[]
  wabaId:        string | null
  phoneNumberId: string | null
  config:    Record<string, unknown>
  /** O mês na Meta (só número oficial): o que ela cobrou e o pagamento recusado. */
  cobranca?: CobrancaDoNumero | null
  /** A saúde na Meta (só número oficial), pela última leitura gravada. */
  saude?: SaudeNaTela
}

export interface SaudeNaTela {
  situacao:  Situacao
  motivos:   (Motivo & { endereco: string | null })[]
  qualidade: Qualidade | null
  pagamento: boolean | null
  /** Pessoas a cada 24 horas; nulo = a Meta ainda não disse. */
  limite:    { total: number; usadas: number } | null
  lidaEm:    string | null
}

export async function listarNumerosWhatsApp(): Promise<NumeroNaTela[]> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')

  const { getNumerosDaRede } = await import('@/lib/whatsapp/factory')
  const numeros = await getNumerosDaRede(ctx.tenantId!)
  // Só a API oficial é cobrada pela Meta; sem número oficial, nem consulta.
  const oficiais = numeros.filter(n => n.provider === 'official')
  const [cobranca, saude, limites] = oficiais.length
    ? await Promise.all([
        getCobrancaDoWhatsapp(ctx.tenantId!), lerSaudeDaRede(ctx.tenantId!),
        Promise.all(oficiais.map(async n => [n.id, await limiteDoNumero(n.id, { soGuardado: true })] as const)).then(l => new Map(l)),
      ])
    : [new Map<string, CobrancaDoNumero>(), new Map<string, never>(), new Map<string, never>()] as const
  // A situação é recalculada aqui: a recusa de pagamento de agora não espera a próxima leitura.
  const saudeDe = (n: (typeof numeros)[number]): SaudeNaTela => {
    const lida = n.isActive ? saude.get(n.id) : undefined
    const { situacao, motivos } = situacaoDe(lida?.leitura ?? null, cobranca.get(n.id)?.pagamentoRecusadoEm ?? null)
    const limite = limites.get(n.id)
    return {
      situacao, motivos: motivos.map(m => ({ ...m, endereco: enderecoDoLugar(m.lugar, n.wabaId) })),
      qualidade: lida?.leitura?.qualidade ?? null, pagamento: lida?.leitura?.pagamento ?? null,
      limite: limite?.conhecido ? { total: limite.limite, usadas: limite.usadas } : null, lidaEm: lida?.lida_em ?? null,
    }
  }
  return numeros.map(n => ({
    id: n.id, provider: n.provider, label: n.label, phone: n.phone,
    isActive: n.isActive, isDefault: n.isDefault, managed: n.managed,
    branchId: n.branchId, userIds: n.userIds,
    wabaId: n.wabaId, phoneNumberId: n.phoneNumberId,
    config: mascararSegredos(semSegredoDoCadastro(n.config as unknown as Record<string, unknown>)),
    cobranca: n.provider === 'official' ? (cobranca.get(n.id) ?? null) : undefined,
    saude: n.provider === 'official' ? saudeDe(n) : undefined,
  }))
}

/** O gasto da rede com o WhatsApp oficial e o limite de aviso (em reais; nulo = sem limite). */
export async function gastoDoWhatsappNaTela(): Promise<{ mes: GastoDoMes; anterior: GastoDoMes; limite: number | null }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')
  const [gasto, limite] = await Promise.all([getGastoDoWhatsapp(ctx.tenantId!), lerLimiteDeGasto(ctx.tenantId!)])
  return { ...gasto, limite }
}

/** O valor digitado, em reais; vazio tira o limite. Avisa em 80% e em 100%, e nunca segura envio. */
export async function definirLimiteDeGasto(valor: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getTenantContext()
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')
  const texto = String(valor ?? '').trim()
  const reais = texto ? parseDinheiro(texto) : null
  if (reais !== null && !Number.isFinite(reais)) return { ok: false, error: DINHEIRO_INVALIDO }
  if (reais !== null && (reais <= 0 || reais > 10_000_000)) return { ok: false, error: 'O limite precisa ser maior que zero. Para não ter limite, deixe em branco.' }
  await gravarLimiteDeGasto(ctx.tenantId!, reais)
  revalidatePath('/admin/settings')
  return { ok: true }
}

const UM_MINUTO = 60_000
/** Pergunta à Meta agora, no máximo uma vez por minuto em cada número. */
export async function conferirSaudeAgora(numeroId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')
  if (typeof numeroId !== 'string' || !/^[0-9a-f-]{36}$/i.test(numeroId)) return { ok: false, error: 'Conexão não encontrada nesta rede.' }
  const admin = createAdminClient()
  const numero = await ler(admin.from('whatsapp_numbers').select('id').eq('id', numeroId).eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'official').eq('is_active', true).is('removido_em', null).maybeSingle(), 'buscar o número')
  if (!numero) return { ok: false, error: 'Conexão não encontrada nesta rede.' }
  const { error } = await admin.from('whatsapp_saude').upsert({ numero_id: numeroId, tenant_id: ctx.tenantId! }, { onConflict: 'numero_id', ignoreDuplicates: true })
  if (error) return { ok: false, error: error.message }
  const vez = await ler(admin.from('whatsapp_saude').update({ pedida_em: new Date().toISOString() }).eq('numero_id', numeroId)
    .or(`pedida_em.is.null,pedida_em.lt.${new Date(Date.now() - UM_MINUTO).toISOString()}`).select('numero_id'), 'pedir a conferência') as unknown[] | null
  if (!vez?.length) return { ok: false, error: 'Conferido agora há pouco. Espere um minuto.' }
  await conferirSaude(numeroId)
  revalidatePath('/admin/settings')
  return { ok: true }
}

/**
 * A caixa do cadastro incorporado não tem formulário: o token de negócio e o
 * PIN ficam no servidor — nem o marcador vai à tela, porque não há o que
 * reexibir. (As de credencial colada à mão levam o marcador: `NumeroNaTela`.)
 */
function semSegredoDoCadastro(config: Record<string, unknown>): Record<string, unknown> {
  if (config.conexao !== 'cadastro_incorporado') return config
  const resto = { ...config }
  delete resto.accessToken
  delete resto.pin
  return resto
}

/**
 * Conecta um número pelo cadastro incorporado da Meta (Embedded Signup).
 *
 * O navegador manda o que a janela da Meta devolveu: o código (vale 30 s) e os
 * ids da conta e do número. Os ids NÃO são confiados: o servidor troca o código
 * pelo token e confere com ele que o número é daquela conta — ver
 * `lib/whatsapp/cadastro-incorporado.ts`.
 */
export async function conectarWhatsAppPelaMeta(pedido: {
  code:          string
  wabaId:        string
  phoneNumberId: string
  businessId?:   string | null
  modo:          ModoOficial
  /** O nome que a clínica escolheu para o número (sem ele, o da conta na Meta). */
  rotulo?:       string | null
}): Promise<{ ok: true; numeroId: string; avisos: string[] } | { ok: false; error: string }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')
  const modo: ModoOficial = pedido?.modo === 'cloud_api' ? 'cloud_api' : 'coexistencia'

  const r = await conectarPeloCadastro(ctx.tenantId!, { ...pedido, modo })
  if (!r.ok) return r

  await integracaoConectada('official', ctx, r.rotulo, r.numeroId)
  // Conectou: os templates que a conta já tem na Meta vêm junto.
  const catalogo = await acompanharCatalogos(ctx.tenantId!, [pedido.wabaId])
  await conferirSaudeSemParar(r.numeroId)
  revalidatePath('/admin/settings')
  revalidatePath('/admin/templates')
  return { ok: true, numeroId: r.numeroId, avisos: [...r.avisos, ...catalogo.avisos] }
}

/**
 * Define o padrão da rede.
 *
 * Duas escritas que precisam valer juntas, e o banco tem um índice único parcial
 * que RECUSA dois padrões — então tirar o antigo vem primeiro, senão o `update`
 * do novo falha com 23505 e a rede fica sem padrão nenhum.
 */
export async function definirNumeroPadrao(
  numeroId: string,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')
  const admin = createAdminClient()

  const alvo = await ler(admin
    .from('whatsapp_numbers').select('id')
    .eq('id', numeroId).eq('tenant_id', ctx.tenantId!)
    // O removido não vira padrão (whatsapp-push.md).
    .is('removido_em', null)
    .maybeSingle(), 'buscar a caixa de WhatsApp')
  if (!alvo) return { ok: false, error: 'Conexão não encontrada nesta rede.' }

  const { error: erroLimpa } = await admin
    .from('whatsapp_numbers')
    .update({ is_default: false })
    .eq('tenant_id', ctx.tenantId!)
    .eq('is_default', true)
  if (erroLimpa) return { ok: false, error: erroLimpa.message }

  const { error } = await admin
    .from('whatsapp_numbers')
    .update({ is_default: true, updated_at: new Date().toISOString() })
    .eq('id', numeroId)
  if (error) return { ok: false, error: error.message }

  revalidatePath('/admin/settings')
  return { ok: true }
}

export async function testWhatsAppConnection(
  provider: WhatsAppConfig['provider'],
  /**
   * O número DA TELA (F7c, 2026-11-02). Sem ele, testava-se o padrão da rede:
   * o Heitor colava a credencial do número novo, testava, via "Conectado" — e
   * era o número ANTIGO que tinha respondido.
   */
  numeroId?: string | null,
): Promise<{ ok: boolean; detail?: string }> {
  const ctx = await getTenantContext()
  // Testar usa a credencial gravada e diz qual conta respondeu: é parte da
  // configuração das integrações, só da Admin da rede (18/11; IG-02).
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, detail: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const { getNumerosDaRede, resolveProvider } = await import('@/lib/whatsapp/factory')
  const daRede = await getNumerosDaRede(ctx.tenantId!)
  if (numeroId) {
    // Só um número desta rede; ligado ou não — testar a credencial antes de ligar é o uso.
    const numero = daRede.find(n => n.id === numeroId && n.provider === provider)
    if (!numero) return { ok: false, detail: 'Conexão não encontrada nesta rede' }
    return resolveProvider(numero.config).testConnection()
  }
  const candidatos = daRede.filter(n => n.isActive && n.provider === provider)

  if (candidatos.length === 0) {
    return { ok: false, detail: 'Configuração não encontrada ou não ativa' }
  }
  // Com mais de uma caixa do mesmo provedor, testar "a da rede" não quer dizer
  // nada. O padrão é a única resposta defensável aqui; a tela de números (que
  // testa UMA linha) é quem resolve isso de verdade.
  const numero = candidatos.find(n => n.isDefault) ?? candidatos[0]!

  return resolveProvider(numero.config).testConnection()
}

// --- Ads integrations ---------------------------------------------------------

/**
 * As chaves que cada integração de anúncio aceita pela tela — como
 * `CHAVES_DA_CONFIG` nas caixas. Qualquer outra era gravada sem pergunta.
 */
const CHAVES_DO_ADS: Record<'meta_ads' | 'google_ads', string[]> = {
  meta_ads:   ['adAccountId', 'accessToken', 'pixelId'],
  google_ads: ['customerId', 'developerToken', 'clientId', 'clientSecret', 'refreshToken'],
}

export async function saveAdsConfig(
  provider: 'meta_ads' | 'google_ads',
  config: Record<string, string>,
  isActive: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'anuncios')
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()
  const anterior = await ler(admin
    .from('integration_configs').select('config')
    .eq('tenant_id', ctx.tenantId!).eq('provider', provider).maybeSingle(), 'buscar a integração')

  // O segredo mascarado na tela volta como marcador: vale o do banco.
  const permitidas = CHAVES_DO_ADS[provider] ?? []
  const cleanConfig = mesclarSegredos(Object.fromEntries(
    Object.entries(config).filter(([k, v]) => permitidas.includes(k) && typeof v === 'string' && v.trim() !== '')
  ) as Record<string, string>, (anterior?.config ?? null) as Record<string, unknown> | null)

  const { error } = await admin
    .from('integration_configs')
    .upsert({
      tenant_id:  ctx.tenantId!,
      provider,
      config:     cifrarSegredos(cleanConfig),
      is_active:  isActive,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'tenant_id,provider' })

  if (error) return { ok: false, error: error.message }

  revalidatePath('/admin/settings')
  revalidatePath('/admin/marketing')
  return { ok: true }
}

export async function testAdsConnection(
  provider: 'meta_ads' | 'google_ads',
): Promise<{ ok: boolean; detail?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'anuncios')
  // Como o teste do WhatsApp: parte da configuração das integrações (IG-02).
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, detail: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const { getAdsConfig, resolveAdsProvider } = await import('@/lib/ads/factory')
  const config = await getAdsConfig(ctx.tenantId!, provider)

  if (!config) return { ok: false, detail: 'Configuração não encontrada ou não ativa' }
  return resolveAdsProvider(config).testConnection()
}

// --- Meta Ads OAuth -----------------------------------------------------------

export async function confirmMetaAdsSelection(
  adAccountId: string,
  pixelId: string,
  adAccountName?: string,
  pixelName?: string,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'anuncios')
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()

  // `maybeSingle`: rede sem a linha é "reconecte", não erro 500 — com
  // `.single()` o "não achei" virava exceção dentro de `ler`.
  const existing = await ler(admin
    .from('integration_configs')
    .select('config')
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_ads')
    .maybeSingle(), 'buscar a integração')

  if (!existing?.config) return { ok: false, error: 'Reconecte com o Facebook primeiro' }

  const prev = existing.config as Record<string, unknown>

  const { error } = await admin
    .from('integration_configs')
    .update({
      config: cifrarSegredos({
        access_token:    prev.access_token,
        meta_user_name:  prev.meta_user_name ?? '',
        adAccountId,
        adAccountName:   adAccountName ?? '',
        pixelId,
        pixelName:       pixelName ?? '',
        // Costura do E2E (a Graph falsa): some se não estava lá.
        ...(typeof prev.graphBase === 'string' ? { graphBase: prev.graphBase } : {}),
      }),
      is_active:  true,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_ads')

  if (error) return { ok: false, error: error.message }

  // O OAuth sozinho não conecta nada: sem conta de anúncio e pixel escolhidos,
  // a CAPI não tem para onde mandar evento. É ESTE passo que põe no ar.
  await integracaoConectada('meta_ads', ctx, adAccountName || adAccountId)

  revalidatePath('/admin/settings')
  revalidatePath('/admin/marketing')
  return { ok: true }
}

export async function fetchMetaAdAccounts(): Promise<{
  ok: boolean
  adAccounts?: Array<{ id: string; name: string }>
  pixels?: Array<{ id: string; name: string }>
  error?: string
}> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'anuncios')
  // Buscar as contas é o "Alterar conta" da integração, que é da rede toda: só
  // a Admin da rede consulta a Meta com o token da rede (o Heitor, 18/11).
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()
  const data = await ler(admin
    .from('integration_configs')
    .select('config')
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_ads')
    .maybeSingle(), 'buscar a integração')

  const cfg = decifrarSegredos(data?.config as Record<string, unknown> | null)
  const token = cfg.access_token as string | undefined
  if (!token) return { ok: false, error: 'Token não encontrado. Reconecte com o Facebook.' }

  // A Graph falsa do E2E (`graphBase`) — fora das chaves que a tela grava.
  const GRAPH = typeof cfg.graphBase === 'string' ? cfg.graphBase.replace(/\/$/, '') : 'https://graph.facebook.com/v25.0'

  try {
    const [acctRes, pixRes] = await Promise.all([
      fetch(`${GRAPH}/me/adaccounts?fields=id,name,account_status&limit=200&access_token=${token}`),
      fetch(`${GRAPH}/me/adspixels?fields=id,name&limit=200&access_token=${token}`),
    ])

    const acctData = await acctRes.json() as { data?: Array<{ id: string; name: string }>; error?: { message: string } }
    if (acctData.error) return { ok: false, error: acctData.error.message }

    const pixData = await pixRes.json() as { data?: Array<{ id: string; name: string }> }

    const adAccounts = (acctData.data ?? []).map(a => ({ id: a.id.replace('act_', ''), name: a.name }))
    const pixels = new Map<string, string>()
    for (const p of pixData.data ?? []) pixels.set(p.id, p.name)

    // `/me/adspixels` lista o que está pendurado no USUÁRIO. Pixel que pertence
    // ao Business Manager — o caso normal de quem tem agência — não aparece
    // ali, e a clínica terminava conectada SEM pixel, com a API de Conversões
    // calada e nenhuma mensagem dizendo por quê. Perguntar também a cada conta
    // de anúncios cobre esse caso, que é o comum.
    await Promise.all(adAccounts.slice(0, 10).map(async a => {
      try {
        const r = await fetch(`${GRAPH}/act_${a.id}/adspixels?fields=id,name&limit=50&access_token=${token}`)
        const d = await r.json() as { data?: Array<{ id: string; name: string }> }
        for (const p of d.data ?? []) pixels.set(p.id, p.name)
      } catch { /* conta sem permissão de pixel não invalida o resto */ }
    }))

    return {
      ok: true,
      adAccounts,
      pixels: [...pixels].map(([id, name]) => ({ id, name })),
    }
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
}

export async function disconnectMetaAds(): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'anuncios')
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()

  const { error } = await admin
    .from('integration_configs')
    .update({
      config:     {},
      is_active:  false,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_ads')

  if (error) return { ok: false, error: error.message }

  await integracaoDesconectada('meta_ads', ctx, 'pedido')

  revalidatePath('/admin/settings')
  revalidatePath('/admin/marketing')
  return { ok: true }
}

// --- Meta Messaging (Instagram Direct + Messenger) ----------------------------

/** Escolhe a página que vai operar o inbox e ATIVA a integração. */
export async function confirmMetaPageSelection(
  pageId: string,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()
  const existing = await ler(admin
    .from('integration_configs')
    .select('config')
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_messaging')
    .maybeSingle(), 'buscar a integração')

  if (!existing?.config) return { ok: false, error: 'Reconecte com o Facebook primeiro' }

  const prev  = existing.config as Record<string, unknown>
  const pages = (prev.pages ?? []) as Array<{ pageId: string }>
  if (!pages.some(p => p.pageId === pageId)) {
    return { ok: false, error: 'Página não encontrada na conexão atual' }
  }

  const { error } = await admin
    .from('integration_configs')
    .update({
      config:     cifrarSegredos({ ...prev, activePageId: pageId }),
      is_active:  true,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_messaging')

  if (error) return { ok: false, error: error.message }

  // O rótulo é o nome da página, não o id: é assim que ela aparece na tela e
  // numa mensagem de "o Instagram da clínica caiu".
  const pagina = (pages as Array<{ pageId: string; pageName?: string }>)
    .find(p => p.pageId === pageId)
  await integracaoConectada('meta_messaging', ctx, pagina?.pageName ?? pageId)

  revalidatePath('/admin/settings')
  revalidatePath('/admin/inbox')
  return { ok: true }
}

export async function disconnectMetaMessaging(): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')

  const admin = createAdminClient()
  const { error } = await admin
    .from('integration_configs')
    .update({
      config:     {},
      is_active:  false,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', ctx.tenantId!)
    .eq('provider', 'meta_messaging')

  if (error) return { ok: false, error: error.message }

  await integracaoDesconectada('meta_messaging', ctx, 'pedido')

  revalidatePath('/admin/settings')
  revalidatePath('/admin/inbox')
  return { ok: true }
}

/**
 * Rótulo e vínculos de uma caixa.
 *
 * Separado de `salvarNumeroWhatsApp` porque são coisas de naturezas diferentes:
 * lá se mexe em CREDENCIAL, aqui em como a rede organiza a caixa. Juntar faria
 * quem quer só renomear ter de reenviar o token.
 *
 * `branchId` é RÓTULO (decisão do Heitor, 2026-09-25): serve para a tela
 * agrupar e para relatório. Não entra em RLS nem na escolha de por onde sai, e
 * a conversa continua nascendo com `branch_id` nulo.
 *
 * `userIds` é a lista INTEIRA de quem fala pelo número (2026-09-27: um número
 * de atendimento, três SDRs). Quem não está nela sai. Cada pessoa continua
 * tendo no máximo um número — senão "por onde ela responde" viraria desempate.
 * Tudo grava numa transação só (`definir_vinculos_do_numero`): são duas
 * tabelas, e salvar o nome sem as pessoas deixaria a tela dizendo "erro" com
 * metade salva.
 */
export async function atualizarVinculosDoNumero(
  numeroId: string,
  dados: { rotulo: string; branchId: string | null; userIds: string[] },
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')
  const admin = createAdminClient()

  const validado = validarNomeDaConexao(dados.rotulo)
  if ('error' in validado) return { ok: false, error: validado.error }
  const rotulo = validado.nome
  const userIds = [...new Set(dados.userIds)]

  // O removido não ganha nome nem pessoas (whatsapp-push.md); a função do
  // banco também recusa (WPP-03 da varredura de 18/11).
  const numero = await ler(admin
    .from('whatsapp_numbers').select('id')
    .eq('id', numeroId).eq('tenant_id', ctx.tenantId!)
    .is('removido_em', null)
    .maybeSingle(), 'buscar a caixa de WhatsApp')
  if (!numero) return { ok: false, error: 'Conexão não encontrada nesta rede.' }

  // Quem já fala por OUTRO número, dito pelo nome. O índice único recusaria de
  // qualquer jeito (e continua sendo a trava), mas com "duplicate key" a
  // pessoa não saberia quem tirar de onde.
  if (userIds.length) {
    const ocupados = await ler(admin
      .from('whatsapp_number_users')
      .select('users(name), whatsapp_numbers(label)')
      .eq('tenant_id', ctx.tenantId!)
      .in('user_id', userIds)
      .neq('whatsapp_number_id', numeroId), 'conferir quem já fala por outro número')
    const primeiro = (ocupados ?? [])[0] as unknown as
      { users: { name: string } | null; whatsapp_numbers: { label: string } | null } | undefined
    if (primeiro) {
      return {
        ok: false,
        error: `${primeiro.users?.name ?? 'Essa pessoa'} já fala por "${primeiro.whatsapp_numbers?.label ?? 'outro número'}". `
          + 'Cada pessoa responde por um número só — tire-a de lá primeiro.',
      }
    }
  }

  // Número, unidade e pessoas são conferidos contra a rede DENTRO da função
  // (chaves compostas com `tenant_id`): id de outra rede não passa.
  const { error } = await admin.rpc('definir_vinculos_do_numero', {
    p_numero:   numeroId,
    p_tenant:   ctx.tenantId!,
    p_label:    rotulo,
    p_branch:   dados.branchId,
    p_usuarios: userIds,
  })

  if (error) {
    if (error.code === 'P0002') return { ok: false, error: 'Conexão não encontrada nesta rede.' }
    if (error.code === '23505') {
      return { ok: false, error: 'Alguém da lista já fala por outro número. Cada pessoa responde por um número só.' }
    }
    if (error.code === '23503') return { ok: false, error: 'Pessoa ou unidade fora desta rede.' }
    return { ok: false, error: error.message }
  }

  revalidatePath('/admin/settings')
  return { ok: true }
}

/**
 * Remove uma caixa que NÃO é gerenciada por nós.
 *
 * Instância gerenciada sai por `removerConexaoUazapi`, que apaga na uazapi
 * primeiro — apagar a linha aqui deixaria uma instância paga sem dono e sem
 * ninguém que consiga vê-la.
 */
export async function removerNumeroWhatsApp(
  numeroId: string,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  // A integração é da clínica toda (H7): quem tem unidade fixa não muda.
  const recusaDaRede = recusaDaConfigDaRede(ctx)
  if (recusaDaRede) return { ok: false, error: recusaDaRede }
  assertPermission(ctx, 'settings', 'MANAGE')
  const admin = createAdminClient()

  const alvo = await ler(admin
    .from('whatsapp_numbers').select('id, managed, is_default')
    .eq('id', numeroId).eq('tenant_id', ctx.tenantId!).is('removido_em', null)
    .maybeSingle(), 'buscar a caixa de WhatsApp')
  if (!alvo) return { ok: false, error: 'Conexão não encontrada nesta rede.' }

  if (alvo.managed) {
    return {
      ok: false,
      error: 'Esta conexão é gerenciada: use "Remover conexão", que também apaga a instância.',
    }
  }

  // O número sai da clínica e as conversas dele FICAM como estão (r2-cfg-06,
  // o Heitor em 2026-11-03: "mantém as duas conversas no inbox"): a linha é
  // marcada como removida, sem credencial (lib/whatsapp/remover.ts). Nada se
  // junta — era a F7c (02/11), que fundia a conversa do número na "sem
  // número" da mesma pessoa.
  const removeu = await marcarNumeroComoRemovido(ctx.tenantId!, numeroId)
  if (!removeu.ok) return removeu

  // Os templates da conta que ficou sem número saem daqui (na Meta ficam).
  await acompanharCatalogos(ctx.tenantId!)
  revalidatePath('/admin/templates')

  // Ficar sem padrão é estado que a rede precisa resolver, e o sistema avisa em
  // vez de eleger um sozinho — eleger seria o `data[0]` de novo, com outro nome.
  revalidatePath('/admin/settings')
  revalidatePath('/admin/inbox')
  return { ok: true }
}

/** Unidades e pessoas, para os selects de vínculo da caixa. */
export interface OpcoesDeVinculo {
  unidades: { id: string; nome: string }[]
  pessoas:  { id: string; nome: string }[]
}

export async function opcoesDeVinculoDoNumero(): Promise<OpcoesDeVinculo> {
  const ctx = await getTenantContext()
  assertPermission(ctx, 'settings', 'MANAGE')
  const admin = createAdminClient()

  // Uma leitura que falha não pode virar lista vazia: a tela mostraria o número
  // sem ninguém ligado, e salvar gravaria exatamente isso.
  const [branches, users] = await Promise.all([
    ler(admin.from('branches').select('id, name')
      .eq('tenant_id', ctx.tenantId!).eq('is_active', true).order('name'), 'carregar as unidades'),
    ler(admin.from('users').select('id, name')
      .eq('tenant_id', ctx.tenantId!).eq('is_active', true).order('name'), 'carregar a equipe'),
  ])

  return {
    unidades: (branches ?? []).map(b => ({ id: b.id as string, nome: b.name as string })),
    pessoas:  (users    ?? []).map(u => ({ id: u.id as string, nome: u.name as string })),
  }
}

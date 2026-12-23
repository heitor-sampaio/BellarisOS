import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { imagemEhDaRede } from '@/lib/inbox/imagem'
import { ESCOLHA_A_IMAGEM } from '@/lib/templates/imagem-no-envio'
import { lerNumero } from '@/lib/whatsapp/factory'
import { extrairVariaveis } from '@/lib/templates/core'
import { notifyUser } from '@/lib/notifications/notify'
import { adminsDaRede } from '@/lib/equipe/admin-da-rede'
import { recusaDaConfig } from './recusas'
import type { ConfigDoWhatsapp, MensagemDaCampanha, ModeloDaCampanha, SituacaoDaRodada } from './tipos'

/** Um disparo da campanha por WhatsApp: a lista gravada, uma linha por cliente. */
export interface Rodada {
  id: string; tenant_id: string; campanha_id: string; numero_id: string; dia: string
  situacao: SituacaoDaRodada; motivo: string | null; pausada_por_sistema: boolean
  espera_ate: string | null; espera_motivo: MotivoDaEspera | null
  config: ConfigDoWhatsapp; criada_em: string; terminada_em: string | null
}
export type MotivoDaEspera = 'horario' | 'maximo_do_dia' | 'limite_da_meta' | 'velocidade' | 'rede_bloqueada'

const VIVAS: SituacaoDaRodada[] = ['NA_FILA', 'ENVIANDO', 'PAUSADA']

export async function lerRodada(tenantId: string, id: string): Promise<Rodada | null> {
  return await ler(createAdminClient().from('campanha_rodadas').select('*').eq('id', id).eq('tenant_id', tenantId).maybeSingle(), 'ler o envio da campanha') as Rodada | null
}

/** Os envios da campanha, do mais novo ao mais antigo (a de todo ano tem um por ano). */
export async function lerRodadasDaCampanha(tenantId: string, campanhaId: string): Promise<Rodada[]> {
  return (await ler(createAdminClient().from('campanha_rodadas').select('*').eq('campanha_id', campanhaId).eq('tenant_id', tenantId)
    .order('criada_em', { ascending: false }).limit(20), 'ler os envios da campanha') as Rodada[] | null) ?? []
}

/** O envio em andamento (ou pausado) da campanha: enquanto ele existe, ela não se edita nem se arquiva. */
export async function rodadaViva(tenantId: string, campanhaId: string): Promise<{ id: string } | null> {
  return await ler(createAdminClient().from('campanha_rodadas').select('id').eq('campanha_id', campanhaId).eq('tenant_id', tenantId)
    .in('situacao', VIVAS).limit(1).maybeSingle(), 'procurar o envio aberto') as { id: string } | null
}

/** As campanhas da rede com envio aberto agora. */
export async function campanhasComEnvioAberto(tenantId: string): Promise<Set<string>> {
  const linhas = await ler(createAdminClient().from('campanha_rodadas').select('campanha_id').eq('tenant_id', tenantId).in('situacao', VIVAS), 'listar os envios abertos') as { campanha_id: string }[] | null
  return new Set((linhas ?? []).map(l => l.campanha_id))
}

/** Cria a lista de hoje, congelada. Nulo = a campanha já saiu neste dia. */
export async function criarRodada(campanha: { id: string; tenant_id: string; whatsapp: ConfigDoWhatsapp }, dia: string, clientes: string[]): Promise<string | null> {
  const { data, error } = await createAdminClient().rpc('campanha_criar_rodada', {
    p_tenant: campanha.tenant_id, p_campanha: campanha.id, p_dia: dia, p_clientes: clientes, p_config: campanha.whatsapp,
  })
  if (error) throw new Error(`Não consegui montar a lista do WhatsApp: ${error.message}`)
  return data as string | null
}

/**
 * Pausa sem ninguém pedir, com o motivo, e avisa as Admins da rede no sino. A
 * que já não estava andando fica como está.
 */
export async function pausarSozinha(rodadaId: string, motivo: string): Promise<void> {
  const admin = createAdminClient()
  const linhas = await ler(admin.from('campanha_rodadas')
    .update({ situacao: 'PAUSADA', motivo, pausada_por_sistema: true, espera_ate: null, espera_motivo: null })
    .eq('id', rodadaId).in('situacao', ['NA_FILA', 'ENVIANDO'])
    .select('tenant_id, campanha_id, notification_campaigns(name)'), 'pausar o envio') as unknown as
    { tenant_id: string; campanha_id: string; notification_campaigns: { name: string } | null }[] | null
  const r = linhas?.[0]
  if (!r) return
  const quem = await ler(admin.from('users').select('id').eq('is_active', true).in('id', [...await adminsDaRede(admin, r.tenant_id)]), 'listar as Admins da rede') as { id: string }[] | null
  await Promise.allSettled((quem ?? []).map(u => notifyUser(admin, u.id, {
    type: 'campanha.pausada',
    title: 'Envio da campanha pausado',
    body: `${r.notification_campaigns?.name ?? 'Campanha'}: ${motivo}`,
    data: { campanhaId: r.campanha_id, caminho: `/admin/notificacoes/${r.campanha_id}` },
  })))
}

/**
 * Cinco clientes diferentes em seguida: o problema é do número. As que
 * certamente não receberam voltam para a fila.
 */
export async function pausarPorFalhas(rodadaId: string, destinatarioId: string, motivo: string): Promise<void> {
  await pausarSozinha(rodadaId, `Cinco envios seguidos falharam. ${motivo}`)
  await ler(createAdminClient().rpc('campanha_devolver_seguidas', { p_destinatario: destinatarioId }), 'devolver as que falharam à fila')
}

/** Só os campos conhecidos: o que veio a mais do navegador não se grava. */
export function limparConfig(c: ConfigDoWhatsapp): ConfigDoWhatsapp {
  const modelo = (m: ModeloDaCampanha): ModeloDaCampanha => ({
    templateId: String(m.templateId), imagem: m.imagem ? String(m.imagem) : null,
    valores: Object.fromEntries(Object.entries(m.valores ?? {}).map(([k, v]) => [k, String(v)])),
  })
  const m = c.mensagem
  const mensagem: MensagemDaCampanha = m.tipo === 'modelo'
    ? { tipo: 'modelo', modelo: modelo(m.modelo) }
    : { tipo: 'texto', texto: m.texto.trim(), imagem: m.imagem ? String(m.imagem) : null, foraDaJanela: m.foraDaJanela ? modelo(m.foraDaJanela) : null }
  return { numeroId: c.numeroId, mensagem, intervaloMin: c.intervaloMin, intervaloMax: c.intervaloMax,
    horaInicio: c.horaInicio, horaFim: c.horaFim, maxPorDia: c.maxPorDia, quemRecebe: c.quemRecebe }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A pasta das imagens de campanha da rede, no bucket do inbox. */
export const pastaDasImagens = (tenantId: string) => `${tenantId}/campanhas/`
/**
 * A configuração vale com o que a rede tem HOJE? O número dela e ativo, o
 * template que sai por ele e a imagem da pasta dela. Conferida ao gravar, ao
 * disparar e ao continuar.
 */
export async function recusaDoWhatsappNaRede(tenantId: string, c: ConfigDoWhatsapp | null | undefined): Promise<string | null> {
  const forma = recusaDaConfig(c, false)
  if (forma || !c) return forma ?? 'Configure o WhatsApp da campanha.'
  const numero = UUID.test(c.numeroId) ? await lerNumero(c.numeroId) : null
  if (!numero || numero.tenantId !== tenantId || numero.removido) return 'Escolha o número.'
  if (!numero.isActive) return 'Este número está desligado. Escolha outro.'
  const oficial = numero.provider === 'official'
  const daOficial = recusaDaConfig(c, oficial)
  if (daOficial) return daOficial

  const m = c.mensagem
  const imagens = m.tipo === 'texto' ? [m.imagem, m.foraDaJanela?.imagem] : [m.modelo.imagem]
  if (imagens.some(i => i && !imagemEhDaRede(tenantId, 'campanhas', i))) return 'Escolha a imagem de novo.'
  const modelo = m.tipo === 'modelo' ? m.modelo : oficial ? m.foraDaJanela : null
  return modelo ? recusaDoTemplate(tenantId, modelo, oficial ? numero.wabaId : null) : null
}

async function recusaDoTemplate(tenantId: string, modelo: ModeloDaCampanha, waba: string | null): Promise<string | null> {
  const t = UUID.test(modelo.templateId) ? await ler(createAdminClient().from('message_templates')
    .select('status, header_text, body_text, waba_id, nao_suportado, header_formato, header_imagem_path').eq('id', modelo.templateId).eq('tenant_id', tenantId).maybeSingle(), 'buscar o template') as
    { status: string; header_text: string | null; body_text: string; waba_id: string | null; nao_suportado: string | null; header_formato: string; header_imagem_path: string | null } | null : null
  if (!t) return 'Escolha o template.'
  // Na oficial, a Meta só entrega o aprovado da conta deste número; no Web ele sai como texto.
  if (waba !== null) {
    if (t.waba_id !== waba) return 'Este template não é da conta deste número.'
    if (t.status !== 'APPROVED') return 'Este template ainda não foi aprovado pela Meta.'
    if (t.nao_suportado) return t.nao_suportado
  }
  if (t.header_formato === 'IMAGE' && !modelo.imagem && !t.header_imagem_path) return ESCOLHA_A_IMAGEM
  const falta = extrairVariaveis(t.header_text, t.body_text).filter(v => !modelo.valores?.[v]?.trim())
  return falta.length ? `Preencha: ${falta.map(v => `{{${v}}}`).join(', ')}` : null
}

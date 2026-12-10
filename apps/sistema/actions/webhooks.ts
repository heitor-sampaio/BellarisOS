'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { enviarPendentes, postar, urlPermitida } from '@/lib/webhooks/enviar'

/**
 * A aba Webhooks do sistema (desenho de 2026-12-09): cadastrar, editar,
 * apagar, testar e reenviar o envio que falhou. Endpoint público como todo
 * export daqui (§6): só o ADMIN da plataforma grava
 * (`getPlatformContext({ papel: 'ADMIN' })`); o GERENTE vê a tela travada.
 * Tudo vai para `platform_audit_log`.
 */
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ehUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** A carga do "Enviar teste": o formato da Escala, com dados que não são de ninguém. */
const CARGA_DE_TESTE = {
  name: 'Teste do BellarisOS', email: 'teste@bellarisos.com', phone: '11999998888',
  custom_fields: { 'Plano escolhido': 'Teste' },
}

/** O efeito já está gravado: o registro que falha vai para o log, sem erro na tela (a pessoa repetiria). */
async function registrar(ctx: { staffId: string }, kind: 'webhook.criado' | 'webhook.editado' | 'webhook.apagado' | 'webhook.reenviado' | 'webhook.teste',
  alvo: { tenantId?: string; dados: Record<string, unknown> }) {
  try {
    await registrarNaPlataforma(ctx, kind, alvo)
  } catch (e) {
    console.error(`[webhooks] registro ${kind}:`, mensagemDoErro(e))
  }
}

export async function salvarWebhook(d: { id?: string | null; nome: string; url: string; ativo: boolean }): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (d?.id != null && !ehUuid(d.id)) return { ok: false, error: 'Pedido inválido.' }
  const nome = texto(d?.nome, 61)
  if (nome.length < 2 || nome.length > 60) return { ok: false, error: 'Diga o nome do webhook.' }
  // O endereço vai como foi digitado: espaço em volta é recusado, não aparado.
  const url = typeof d?.url === 'string' ? d.url : ''
  if (!urlPermitida(url)) return { ok: false, error: 'O endereço precisa começar com https://.' }
  const ativo = d?.ativo === true
  try {
    const admin = createAdminClient()
    const linha = { nome, url, ativo, updated_at: new Date().toISOString() }
    const salvo = d.id
      ? await gravar(admin.from('platform_webhooks').update(linha).eq('id', d.id).select('id'), 'editar o webhook')
      : await gravar(admin.from('platform_webhooks').insert(linha).select('id'), 'criar o webhook')
    const id = (salvo as { id: string }[] | null)?.[0]?.id
    if (!id) return { ok: false, error: 'Webhook não encontrado.' }
    await registrar(ctx, d.id ? 'webhook.editado' : 'webhook.criado', { dados: { id, nome, url, ativo } })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/webhooks')
  return { ok: true }
}

/** Apaga o webhook; os envios dele ficam (`on delete set null`, com o `webhook_nome`). */
export async function apagarWebhook(id: string): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(id)) return { ok: false, error: 'Pedido inválido.' }
  try {
    const apagado = (await gravar(createAdminClient().from('platform_webhooks').delete().eq('id', id).select('id, nome, url'),
      'apagar o webhook')) as { id: string; nome: string; url: string }[] | null
    const w = apagado?.[0]
    if (!w) return { ok: false, error: 'Webhook não encontrado.' }
    await registrar(ctx, 'webhook.apagado', { dados: { id: w.id, nome: w.nome, url: w.url } })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/webhooks')
  return { ok: true }
}

/**
 * Devolve o envio que falhou à fila, com as tentativas zeradas, e manda já
 * (no `after()`, como o webhook do Asaas). Só o `falhou`; o de webhook apagado
 * não tem para onde ir, e o de webhook desligado ficaria parado na fila.
 */
export async function reenviarEnvio(id: string): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(id)) return { ok: false, error: 'Pedido inválido.' }
  try {
    const admin = createAdminClient()
    const atual = await ler(admin.from('platform_webhook_envios')
      .select('id, webhook_id, webhook_nome, tenant_id, situacao, platform_webhooks(ativo)').eq('id', id)
      .maybeSingle<{ id: string; webhook_id: string | null; webhook_nome: string; tenant_id: string; situacao: string; platform_webhooks: { ativo: boolean } | null }>(), 'conferir o envio')
    if (!atual) return { ok: false, error: 'Envio não encontrado.' }
    if (!atual.webhook_id || !atual.platform_webhooks) return { ok: false, error: 'O webhook deste envio foi apagado.' }
    if (!atual.platform_webhooks.ativo) return { ok: false, error: 'O webhook está desligado.' }
    if (atual.situacao !== 'falhou') return { ok: false, error: 'Só o envio que falhou se reenvia.' }
    const voltou = (await gravar(admin.from('platform_webhook_envios').update({
      situacao: 'pendente', tentativas: 0, proxima_em: new Date().toISOString(), enviando_em: null,
    }).eq('id', id).eq('situacao', 'falhou').select('id'), 'devolver o envio à fila')) as { id: string }[] | null
    if (!voltou?.length) return { ok: false, error: 'Só o envio que falhou se reenvia.' }
    await registrar(ctx, 'webhook.reenviado', { tenantId: atual.tenant_id, dados: { id, webhook: atual.webhook_nome } })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  after(async () => {
    try {
      await enviarPendentes()
    } catch (e) {
      console.error('[webhooks] reenviar:', mensagemDoErro(e))
    }
  })
  revalidatePath('/webhooks')
  return { ok: true }
}

/** Manda a carga de teste ao endereço, fora da fila, e devolve o código que voltou. */
export async function enviarTesteDoWebhook(id: string): Promise<Resultado<{ status: number | null }>> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(id)) return { ok: false, error: 'Pedido inválido.' }
  let w: { id: string; nome: string; url: string } | null
  try {
    w = await ler(createAdminClient().from('platform_webhooks').select('id, nome, url').eq('id', id)
      .maybeSingle<{ id: string; nome: string; url: string }>(), 'conferir o webhook')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  if (!w) return { ok: false, error: 'Webhook não encontrado.' }
  const r = await postar(w.url, CARGA_DE_TESTE)
  await registrar(ctx, 'webhook.teste', { dados: { id: w.id, nome: w.nome, status: r.status, erro: r.ok ? null : r.erro } })
  if (r.ok) return { ok: true, status: r.status }
  return { ok: false, error: r.status == null ? 'O endereço não respondeu.' : `O endereço respondeu ${r.status}.` }
}

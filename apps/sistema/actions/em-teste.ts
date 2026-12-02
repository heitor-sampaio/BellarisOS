'use server'

import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { validarAnotacao } from '@/lib/redes/em-teste'

/**
 * O follow-up de uma rede em teste grátis: a nota e a data do próximo contato
 * (`platform_trial_notes`), que se anota, edita e apaga. Endpoint público como
 * todo export daqui (§6): só o ADMIN da plataforma grava
 * (`getPlatformContext({ papel: 'ADMIN' })`); o GERENTE vê a tela travada.
 * Fica em `platform_audit_log` sem o texto da nota.
 */
type Resultado = { ok: true } | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function anotarAcompanhamento(
  tenantId: string, dados: { nota: string; proximoContato: string | null },
): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (typeof tenantId !== 'string' || !UUID.test(tenantId)) return { ok: false, error: 'Pedido inválido.' }
  const v = validarAnotacao(dados?.nota, dados?.proximoContato)
  if (!v.ok) return v
  try {
    const admin = createAdminClient()
    const rede = await ler(admin.from('tenants').select('id').eq('id', tenantId).maybeSingle(), 'conferir a rede')
    if (!rede) return { ok: false, error: 'Rede não encontrada.' }
    await gravar(admin.from('platform_trial_notes').insert({
      tenant_id: tenantId, staff_id: ctx.staffId, nota: v.nota, proximo_contato: v.proximoContato,
    }), 'gravar a anotação')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  // A anotação já está gravada: o registro que falha vai para o log, sem erro
  // na tela (a pessoa repetiria, e a anotação sairia duas vezes).
  try {
    await registrarNaPlataforma(ctx, 'teste.anotado', { tenantId, dados: { proximo_contato: v.proximoContato } })
  } catch (e) {
    console.error('[anotarAcompanhamento] registro:', (e as Error).message)
  }
  revalidatePath('/em-teste')
  return { ok: true }
}

/** A anotação existe? (o id é de `platform_trial_notes`, de qualquer rede: a plataforma vê todas.) */
async function anotacaoDoId(id: unknown): Promise<{ id: string; tenant_id: string } | null> {
  if (typeof id !== 'string' || !UUID.test(id)) return null
  return ler(createAdminClient().from('platform_trial_notes').select('id, tenant_id').eq('id', id)
    .maybeSingle<{ id: string; tenant_id: string }>(), 'conferir a anotação')
}

async function registrar(ctx: { staffId: string }, kind: 'teste.anotacao_editada' | 'teste.anotacao_apagada',
  tenantId: string, dados: Record<string, unknown>, onde: string) {
  // O efeito já está gravado: o registro que falha vai para o log, sem erro na tela.
  try {
    await registrarNaPlataforma(ctx, kind, { tenantId, dados })
  } catch (e) {
    console.error(`[${onde}] registro:`, (e as Error).message)
  }
}

/** Edita o texto e o próximo contato de uma anotação (o Heitor, 02/12: "Anotações devem poder ser editadas e apagadas"). */
export async function editarAnotacao(
  id: string, dados: { nota: string; proximoContato: string | null },
): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  const v = validarAnotacao(dados?.nota, dados?.proximoContato)
  if (!v.ok) return v
  let tenantId: string
  try {
    const anotacao = await anotacaoDoId(id)
    if (!anotacao) return { ok: false, error: 'Anotação não encontrada.' }
    tenantId = anotacao.tenant_id
    await gravar(createAdminClient().from('platform_trial_notes')
      .update({ nota: v.nota, proximo_contato: v.proximoContato, updated_at: new Date().toISOString() })
      .eq('id', anotacao.id), 'editar a anotação')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  await registrar(ctx, 'teste.anotacao_editada', tenantId, { anotacao_id: id, proximo_contato: v.proximoContato }, 'editarAnotacao')
  revalidatePath('/em-teste')
  return { ok: true }
}

/** Apaga uma anotação de vez (a auditoria guarda que foi apagada, sem o texto). */
export async function apagarAnotacao(id: string): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  let tenantId: string
  try {
    const anotacao = await anotacaoDoId(id)
    if (!anotacao) return { ok: false, error: 'Anotação não encontrada.' }
    tenantId = anotacao.tenant_id
    await gravar(createAdminClient().from('platform_trial_notes').delete().eq('id', anotacao.id), 'apagar a anotação')
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  await registrar(ctx, 'teste.anotacao_apagada', tenantId, { anotacao_id: id }, 'apagarAnotacao')
  revalidatePath('/em-teste')
  return { ok: true }
}

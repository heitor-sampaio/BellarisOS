'use server'

import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { validarAnotacao } from '@/lib/redes/em-teste'

/**
 * O follow-up de uma rede em teste grátis: a nota e a data do próximo contato
 * (`platform_trial_notes`). Endpoint público como todo export daqui (§6): só o
 * ADMIN da plataforma grava (`getPlatformContext({ papel: 'ADMIN' })`); o
 * GERENTE vê a tela travada. Fica em `platform_audit_log` sem o texto da nota
 * (a rede vê o registro em Configurações → Suporte).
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

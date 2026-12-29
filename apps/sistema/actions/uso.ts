'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { TAG_DO_USO } from '@/lib/uso/ler'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Tira a rede da conta do Uso, ou a devolve (só ADMIN). */
export async function marcarRedeInterna(tenantId: string, interna: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (typeof tenantId !== 'string' || !UUID.test(tenantId) || typeof interna !== 'boolean') return { ok: false, error: 'Pedido inválido.' }
  try {
    const tabela = createAdminClient().from('platform_redes_internas')
    if (interna) await gravar(tabela.upsert({ tenant_id: tenantId, staff_id: ctx.staffId }, { onConflict: 'tenant_id' }), 'marcar a rede interna')
    else await gravar(tabela.delete().eq('tenant_id', tenantId), 'desmarcar a rede interna')
    await registrarNaPlataforma(ctx, interna ? 'rede.interna' : 'rede.interna_desfeita', { tenantId })
    revalidateTag(TAG_DO_USO, { expire: 0 })
    revalidatePath(`/redes/${tenantId}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
}

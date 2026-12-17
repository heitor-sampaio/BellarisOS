import 'server-only'
import { revalidatePath } from 'next/cache'
import type { TenantContext } from '@estetica-os/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@/lib/db'
import { getNumero } from '@/lib/whatsapp/factory'
import { desconectarInstancia } from '@/lib/whatsapp/uazapi-admin'
import { integracaoDesconectada } from '@/lib/events/integracao'
import type { UazapiConfig } from '@/lib/whatsapp/types'

/**
 * Tira um número de WhatsApp do ar: o "Desconectar" da conexão uazapi e a
 * escolha do que fica no plano menor (R122-4, o Heitor, 17/12: "Desconecta, e
 * as mensagens para ele param de chegar"). Na uazapi, a instância desconecta
 * (o aparelho sai, e o webhook dela não reativa a caixa); o número da Cloud
 * API só desliga. Nada se apaga: a caixa e as conversas ficam. Quem chama já
 * conferiu a permissão.
 */
export async function desligarNumero(
  ctx: TenantContext, numeroId: string, motivo: 'pedido' | 'plano' = 'pedido',
): Promise<{ error?: string }> {
  const numero = await getNumero(numeroId)
  if (!numero || numero.tenantId !== ctx.tenantId || numero.removido) return { error: 'Número não encontrado nesta rede.' }

  if (numero.provider === 'uazapi') {
    const config = numero.config as UazapiConfig
    if (config.token) {
      try {
        await desconectarInstancia((config.baseUrl ?? process.env.UAZAPI_BASE_URL ?? '').replace(/\/$/, ''), config.token)
      } catch (e) {
        return { error: e instanceof Error ? mensagemDoErro(e) : 'Falha ao desconectar.' }
      }
    }
  }

  await gravar(createAdminClient().from('whatsapp_numbers')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', numero.id).eq('tenant_id', ctx.tenantId!), 'desligar o número')

  await integracaoDesconectada(numero.provider, ctx, motivo, numero.label, numero.id)
  revalidatePath('/admin/settings')
  revalidatePath('/admin/inbox')
  return {}
}

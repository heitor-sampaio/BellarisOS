'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@/lib/db'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { ADICIONAIS } from '@estetica-os/nucleo/lib/planos/recursos'
import { getCachedRede, tagDaRede } from '@estetica-os/nucleo/lib/redes/cache'
import { registrarAutomatico } from '@estetica-os/nucleo/lib/redes/assinatura'
import { pedirAoSistemaLevarValor } from '@/lib/assinatura/levar-valor'
import { pedidoVemDoApp } from '@/lib/app-nativo/pedido-do-app'

/**
 * A CLÍNICA contrata, muda ou tira um adicional do plano (2026-10-07, decisão
 * do Heitor: a clínica e o sistema contratam). Configurações → Assinatura.
 *
 * - Contrata só a Admin da rede (o cargo de sistema; o Heitor, 18/11: "só
 *   pela conta admin" — antes, quem tinha "A rede inteira" com Configurações
 *   em Gerenciar): é a mensalidade da rede inteira. A sessão de suporte não
 *   contrata.
 * - Pelo app (a marca `BellarisOSApp` no user-agent), não: só pela versão para
 *   computador (o Heitor, 2026-12-03).
 * - O preço é sempre o do plano (ou o já contratado): a clínica não dá preço.
 * - A regra inteira (cabe no plano, a quantidade, tirar com números em uso)
 *   mora em `assinatura_adicional_definir`, a mesma do sistema.
 * - O Asaas recebe o total pelo sistema (`pedirAoSistemaLevarValor`); falhou,
 *   o cron de lá leva.
 */
export async function contratarAdicional(chave: string, quantidade: number): Promise<{ ok: true; aviso?: string } | { error: string }> {
  const ctx = await getTenantContext()
  // A mensalidade é da rede toda: só a Admin da rede (o Heitor, 18/11: "só pela conta admin").
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  assertPermission(ctx, 'settings', 'MANAGE')
  const bloqueio = bloqueioDoSuporte(ctx, 'mudar a assinatura')
  if (bloqueio) return { error: bloqueio }
  // Pelo app, não (o Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem
  // mudar plano, apenas pela versão desktop"): a loja exigiria o faturamento dela.
  if (await pedidoVemDoApp()) return { error: 'Só pela versão para computador.' }
  if (!ADICIONAIS.some(a => a.chave === chave) || !Number.isInteger(quantidade)) return { error: 'Pedido inválido.' }

  const tenantId = ctx.tenantId!
  const rede = await getCachedRede(tenantId)
  if (rede?.planStatus === 'canceled') return { error: 'A assinatura está cancelada. Fale com o BellarisOS pela Ajuda.' }

  try {
    const r = await gravar(createAdminClient().rpc('assinatura_adicional_definir', {
      p_tenant: tenantId, p_chave: chave, p_quantidade: quantidade, p_valor_centavos: null,
    }), 'mudar o adicional') as { antes: unknown; depois: unknown; pendente_no_asaas: boolean }
    // O limite e as funcionalidades mudam já na próxima tela.
    revalidateTag(tagDaRede(tenantId), { expire: 0 })
    try {
      await registrarAutomatico('assinatura.adicional', tenantId, {
        chave, origem: 'clinica', ator: { id: ctx.internalUserId, nome: ctx.userName }, antes: r.antes, depois: r.depois,
      })
    } catch (e) { console.error('[contratarAdicional] registro:', mensagemDoErro(e)) }
    // O Asaas não confirmou agora: está gravado, e o cron do sistema leva em até uma hora.
    const levado = r.pendente_no_asaas ? await pedirAoSistemaLevarValor(tenantId) : true
    revalidatePath('/admin/settings')
    return levado ? { ok: true } : { ok: true, aviso: 'Feito. O valor novo chega à cobrança em até uma hora.' }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

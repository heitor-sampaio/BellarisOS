'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { z } from 'zod'
import type { PedidoDaRede, SimulacaoDoPedido } from '@estetica-os/types'
import { getTenantContext, assertPermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, mensagemDoErro } from '@/lib/db'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { ADICIONAIS } from '@estetica-os/nucleo/lib/planos/recursos'
import { getCachedRede, tagDaRede } from '@estetica-os/nucleo/lib/redes/cache'
import { pedirAoSistema, type ResultadoDoPedido } from '@/lib/assinatura/pedir-ao-sistema'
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
 * - Desde 2026-12-09 o pedido vai ao SISTEMA (`pedirAoSistema`), que decide
 *   pelo banco (`assinatura_rede_pedir`), grava, fala com o Asaas e registra.
 *   Tirar adicional de quem já pagou o mês vale no próximo ciclo (o Heitor,
 *   2026-12-09: "Se ela desce de plano, passa a valer no proximo ciclo e até lá
 *   ela continua com o plano que tava").
 * - As actions de baixo (simular, assinar, trocar, cancelar, desfazer) têm as
 *   mesmas quatro travas e o mesmo retorno: `{ ok, faturaUrl?, aviso? }` ou
 *   `{ error }`, nunca lançam dentro do `useActionState`.
 */

type Ctx = Awaited<ReturnType<typeof getTenantContext>>

/**
 * As quatro travas de quem mexe na assinatura, na ordem: só a Admin da rede,
 * Configurações em Gerenciar, fora da sessão de suporte e fora do app. Devolve
 * o texto da recusa (o `assertPermission` lança, como sempre).
 */
async function travasDaAssinatura(ctx: Ctx): Promise<string | null> {
  // A mensalidade é da rede toda: só a Admin da rede (o Heitor, 18/11: "só pela conta admin").
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return daRede
  assertPermission(ctx, 'settings', 'MANAGE')
  const bloqueio = bloqueioDoSuporte(ctx, 'mudar a assinatura')
  if (bloqueio) return bloqueio
  // Pelo app, não (o Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem
  // mudar plano, apenas pela versão desktop"): a loja exigiria o faturamento dela.
  if (await pedidoVemDoApp()) return 'Só pela versão para computador.'
  return null
}

const UUID = z.string().uuid()
/** CPF (11) ou CNPJ (14) em dígitos: o Asaas recusa outro formato. Aceita a máscara, manda os dígitos. */
const DOCUMENTO = z.string().transform(d => d.replace(/\D/g, '')).refine(d => d.length === 11 || d.length === 14)

/** A rede cancelada recusa tudo; o resto é do pedido. */
async function redeAberta(tenantId: string): Promise<string | null> {
  const rede = await getCachedRede(tenantId)
  return rede?.planStatus === 'canceled' ? 'A assinatura está cancelada. Fale com o BellarisOS pela Ajuda.' : null
}

/** Trava, confere a rede e pede ao sistema; depois do ok, expira o cache da rede. */
async function fazerOPedido(pedido: PedidoDaRede): Promise<ResultadoDoPedido> {
  const ctx = await getTenantContext()
  const recusa = await travasDaAssinatura(ctx)
  if (recusa) return { error: recusa }
  const tenantId = ctx.tenantId!
  const cancelada = await redeAberta(tenantId)
  if (cancelada) return { error: cancelada }
  const r = await pedirAoSistema(tenantId, pedido, { id: ctx.internalUserId!, nome: ctx.userName })
  if ('ok' in r) {
    // O limite, as funcionalidades e o plano mudam já na próxima tela.
    revalidateTag(tagDaRede(tenantId), { expire: 0 })
    revalidatePath('/admin/settings')
  }
  return r
}

export async function contratarAdicional(chave: string, quantidade: number): Promise<{ ok: true; faturaUrl?: string; aviso?: string } | { error: string }> {
  const ctx = await getTenantContext()
  const recusa = await travasDaAssinatura(ctx)
  if (recusa) return { error: recusa }
  if (!ADICIONAIS.some(a => a.chave === chave) || !Number.isInteger(quantidade)) return { error: 'Pedido inválido.' }
  return fazerOPedido({ acao: 'adicional', chave, quantidade })
}

/** O que a tela mostra antes de a rede confirmar (só leitura, as mesmas travas). */
export async function simularPedido(pedido: PedidoDaRede): Promise<SimulacaoDoPedido | { error: string }> {
  const ctx = await getTenantContext()
  const recusa = await travasDaAssinatura(ctx)
  if (recusa) return { error: recusa }
  const valido = validarPedido(pedido)
  if (!valido) return { error: 'Pedido inválido.' }
  const tenantId = ctx.tenantId!
  const cancelada = await redeAberta(tenantId)
  if (cancelada) return { error: cancelada }
  try {
    const j = await ler(createAdminClient().rpc('assinatura_rede_simular', { p_tenant: tenantId, p_pedido: paraOBanco(valido) }), 'simular o pedido') as {
      tipo: SimulacaoDoPedido['tipo']; total_atual: number; total_novo: number; proporcional_centavos: number
      vale_em: string | null; perde: string[] | null; recusa: string | null
    }
    return {
      tipo: j.tipo, totalAtual: j.total_atual, totalNovo: j.total_novo, proporcionalCentavos: j.proporcional_centavos,
      valeEm: j.vale_em, perde: j.perde ?? [], recusa: j.recusa,
    }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** O pedido do navegador, conferido (id, documento, motivo, quantidade); nunca leva valor. */
function validarPedido(p: PedidoDaRede): PedidoDaRede | null {
  switch (p?.acao) {
    case 'plano': {
      if (!UUID.safeParse(p.planoId).success) return null
      if (p.documento === undefined || p.documento === '') return { acao: 'plano', planoId: p.planoId }
      const d = DOCUMENTO.safeParse(p.documento)
      return d.success ? { acao: 'plano', planoId: p.planoId, documento: d.data } : null
    }
    case 'adicional':
      return ADICIONAIS.some(a => a.chave === p.chave) && Number.isInteger(p.quantidade) && p.quantidade >= 0 && p.quantidade <= 1000
        ? { acao: 'adicional', chave: p.chave, quantidade: p.quantidade } : null
    case 'cancelar': {
      const motivo = typeof p.motivo === 'string' ? p.motivo.trim() : ''
      return motivo && motivo.length <= 500 ? { acao: 'cancelar', motivo } : null
    }
    case 'desfazer': return { acao: 'desfazer' }
    default: return null
  }
}

function paraOBanco(p: PedidoDaRede): Record<string, unknown> {
  switch (p.acao) {
    case 'plano': return { acao: 'plano', plano_id: p.planoId }
    case 'adicional': return { acao: 'adicional', chave: p.chave, quantidade: p.quantidade }
    case 'cancelar': return { acao: 'cancelar', motivo: p.motivo }
    case 'desfazer': return { acao: 'desfazer' }
  }
}

async function pedir(pedido: PedidoDaRede): Promise<ResultadoDoPedido> {
  const valido = validarPedido(pedido)
  if (!valido) return { error: 'Pedido inválido.' }
  return fazerOPedido(valido)
}

/** A rede assina um plano. O CPF/CNPJ só é pedido a quem ainda não tem um. */
export async function assinarPlano(planoId: string, documento?: string): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'plano', planoId, ...(documento ? { documento } : {}) })
}

/** A rede troca de plano: sobe vale já (com o proporcional), desce vale no próximo ciclo. */
export async function trocarPlano(planoId: string): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'plano', planoId })
}

/** A rede cancela a assinatura: vale no fim do ciclo pago, com o motivo guardado. */
export async function cancelarAssinaturaPelaRede(motivo: string): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'cancelar', motivo })
}

/** A rede desfaz o que ficou agendado (a descida ou o cancelamento). */
export async function desfazerAgendado(): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'desfazer' })
}

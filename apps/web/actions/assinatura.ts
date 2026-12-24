'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { z } from 'zod'
import type { EscolhaDoPlano, PedidoDaRede, SimulacaoDoPedido } from '@estetica-os/types'
import { getTenantContext, assertPermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, mensagemDoErro } from '@/lib/db'
import { CONFIG_DA_REDE, recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { ADICIONAIS } from '@estetica-os/nucleo/lib/planos/recursos'
import { getCachedRede, tagDaRede } from '@estetica-os/nucleo/lib/redes/cache'
import { pedirAoSistema, type ResultadoDoPedido } from '@/lib/assinatura/pedir-ao-sistema'
import { pedidoVemDoApp } from '@/lib/app-nativo/pedido-do-app'
import { lerClaims, marcaDaPlataforma } from '@/lib/plataforma/contexto'
import { getCachedMember } from '@/lib/cached-queries'
import { sessaoDeSuporteAtual } from '@/lib/suporte/requisicao'
import { motivoDoBloqueio } from '@/lib/redes/situacao'
import { ENTRADA_DA_ESCOLHA } from '@/lib/planos/entrada-da-escolha'
import { emailQueFalta } from '@/lib/cadastro/email-a-confirmar'
import { aplicarEscolha } from '@/lib/planos/aplicar-escolha'

/**
 * A REDE mexe na própria assinatura do BellarisOS (Configurações → Assinatura):
 * assina, troca de plano, contrata ou tira um adicional, cancela e desfaz o que
 * agendou (desenho de 2026-12-09; os adicionais desde 2026-10-07, quando o
 * Heitor decidiu que a rede e o sistema contratam).
 *
 * - Só a Admin da rede (o cargo de sistema; o Heitor, 18/11: "só pela conta
 *   admin"): é a mensalidade da rede inteira. A sessão de suporte não mexe.
 * - Pelo app (a marca `BellarisOSApp` no user-agent), não: só pela versão para
 *   computador (o Heitor, 2026-12-03).
 * - O pedido nunca leva valor: vai ao SISTEMA (`pedirAoSistema`), que decide
 *   pelo banco (`assinatura_rede_pedir`), grava, fala com o Asaas e registra.
 *   Tirar adicional ou descer de plano de quem já pagou o mês vale no próximo
 *   ciclo (o Heitor, 2026-12-09: "Se ela desce de plano, passa a valer no
 *   proximo ciclo e até lá ela continua com o plano que tava").
 * - Todas têm as mesmas quatro travas e o mesmo retorno: `{ ok, faturaUrl?,
 *   aviso? }` ou `{ error }`, nunca lançam dentro do `useActionState`.
 * - A rede SUSPENSA não chega à aba (o portão a manda para `/conta-suspensa`):
 *   lá, a Admin da rede sem cobrança ligada assina pelas duas do fim
 *   (`simularNaContaSuspensa`, `assinarNaContaSuspensa`), que conferem a sessão
 *   e o cargo gravado sem passar pelo portão, como a própria página.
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

/**
 * Escolher um plano pede o e-mail confirmado (o Heitor, 2026-12-23: "a gente
 * pede para confirmar o email quando for assinar um plano"). Só falta a quem
 * se cadastrou pelo site e ainda não abriu o link.
 */
async function faltaOEmail(authId: string): Promise<{ error: string; confirmarEmail?: string } | null> {
  try {
    const email = await emailQueFalta(authId)
    return email === null ? null : { error: 'Confirme o seu e-mail para assinar.', confirmarEmail: email }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** Trava, confere a rede e pede ao sistema; depois do ok, expira o cache da rede. */
async function fazerOPedido(pedido: PedidoDaRede): Promise<ResultadoDoPedido> {
  const ctx = await getTenantContext()
  const recusa = await travasDaAssinatura(ctx)
  if (recusa) return { error: recusa }
  const tenantId = ctx.tenantId!
  const cancelada = await redeAberta(tenantId)
  if (cancelada) return { error: cancelada }
  if (pedido.acao === 'plano') {
    const falta = await faltaOEmail(ctx.userId)
    if (falta) return falta
  }
  const ator = { id: ctx.internalUserId!, nome: ctx.userName }
  // A escolha do que fica no plano menor leva quem escolheu (a Auditoria, quando o cron a aplica).
  const comAtor = pedido.acao === 'plano' && pedido.escolha ? { ...pedido, escolha: { ...pedido.escolha, ator } } : pedido
  const r = await pedirAoSistema(tenantId, comAtor, ator)
  if ('ok' in r) {
    // O limite, as funcionalidades e o plano mudam já na próxima tela.
    revalidateTag(tagDaRede(tenantId), { expire: 0 })
    revalidatePath('/admin/settings')
    // A troca que já vale (subir, escolher no teste) desativa agora o que a Admin escolheu;
    // a descida agendada, quando o cron a aplica (R122-2, o Heitor, 17/12: "Quando o plano
    // menor começa a valer, no próximo ciclo").
    if (pedido.acao === 'plano' && pedido.escolha) {
      const feito = await aplicarEscolha(ctx, pedido.escolha)
      if (feito.error) return { ok: true, ...(r.faturaUrl ? { faturaUrl: r.faturaUrl } : {}), aviso: feito.error }
    }
  }
  return r
}

export async function contratarAdicional(chave: string, quantidade: number): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'adicional', chave, quantidade })
}

/** O que a tela mostra antes de a rede confirmar (só leitura, as mesmas travas). */
export async function simularPedido(pedido: PedidoDaRede): Promise<SimulacaoDoPedido | { error: string }> {
  const ctx = await getTenantContext()
  const recusa = await travasDaAssinatura(ctx)
  if (recusa) return { error: recusa }
  const tenantId = ctx.tenantId!
  const cancelada = await redeAberta(tenantId)
  if (cancelada) return { error: cancelada }
  return simular(tenantId, pedido)
}

/**
 * A simulação do banco, em camelCase. O motivo do cancelamento não muda a
 * conta: a tela mostra a data antes de a pessoa escolher o motivo.
 */
async function simular(tenantId: string, pedido: PedidoDaRede): Promise<SimulacaoDoPedido | { error: string }> {
  const valido = pedido?.acao === 'cancelar' ? { acao: 'cancelar' as const, motivo: '' } : validarPedido(pedido)
  if (!valido) return { error: 'Pedido inválido.' }
  try {
    const j = await ler(createAdminClient().rpc('assinatura_rede_simular', { p_tenant: tenantId, p_pedido: paraOBanco(valido) }), 'simular o pedido') as {
      tipo: SimulacaoDoPedido['tipo']; total_atual: number; total_novo: number; proporcional_centavos: number
      vale_em: string | null; perde: string[] | null; recusa: string | null; ciclo_fim?: string | null; dias?: number | null
      excede?: SimulacaoDoPedido['excede'] | null
    }
    return {
      tipo: j.tipo, totalAtual: j.total_atual, totalNovo: j.total_novo, proporcionalCentavos: j.proporcional_centavos,
      valeEm: j.vale_em, perde: j.perde ?? [], recusa: j.recusa, cicloFim: j.ciclo_fim ?? null, dias: j.dias ?? null,
      excede: j.excede ?? {},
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
      // A escolha do que fica no plano menor (R120 e R122, o Heitor, 17/12).
      let escolha: EscolhaDoPlano | undefined
      if (p.escolha !== undefined) {
        const e = ENTRADA_DA_ESCOLHA.safeParse(p.escolha)
        if (!e.success) return null
        escolha = { saem: e.data.saem }
      }
      const comEscolha = escolha ? { escolha } : {}
      if (p.documento === undefined || p.documento === '') return { acao: 'plano', planoId: p.planoId, ...comEscolha }
      const d = DOCUMENTO.safeParse(p.documento)
      return d.success ? { acao: 'plano', planoId: p.planoId, documento: d.data, ...comEscolha } : null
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
    case 'plano': return { acao: 'plano', plano_id: p.planoId, ...(p.escolha ? { escolha: p.escolha } : {}) }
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
export async function trocarPlano(planoId: string, escolha?: EscolhaDoPlano): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'plano', planoId, ...(escolha ? { escolha } : {}) })
}

/** A rede cancela a assinatura: vale no fim do ciclo pago, com o motivo guardado. */
export async function cancelarAssinaturaPelaRede(motivo: string): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'cancelar', motivo })
}

/** A rede desfaz o que ficou agendado (a descida ou o cancelamento). */
export async function desfazerAgendado(): Promise<ResultadoDoPedido> {
  return pedir({ acao: 'desfazer' })
}

/**
 * As travas de quem assina em `/conta-suspensa`, sem o portão (`buildContext`
 * mandaria de volta para lá): a sessão pelos claims, nunca da plataforma; a
 * Admin da rede pelo cargo GRAVADO (`ehAdminDaRede`, como a página); fora do
 * suporte e do app; a rede suspensa e sem cobrança ligada (com ela, o caminho é
 * pagar a fatura). Devolve a rede e quem pede, ou a recusa.
 */
async function travasDaContaSuspensa(): Promise<{ tenantId: string; authId: string; ator: { id: string; nome: string } } | { error: string }> {
  const claims = await lerClaims()
  if (!claims || marcaDaPlataforma(claims)) return { error: 'Sem acesso.' }
  const tenantId = (claims.app_metadata as { tenant_id?: string | null } | undefined)?.tenant_id ?? null
  if (!tenantId) return { error: 'Sem acesso.' }
  const membro = await getCachedMember(claims.sub)
  if (!membro?.isActive || !membro.ehAdminDaRede) return { error: CONFIG_DA_REDE }
  if (await sessaoDeSuporteAtual()) return { error: 'No modo suporte não dá para mudar a assinatura. Isto é feito pela própria rede.' }
  if (await pedidoVemDoApp()) return { error: 'Só pela versão para computador.' }
  const rede = await getCachedRede(tenantId)
  if (!rede || motivoDoBloqueio(rede) !== 'suspensa') return { error: 'Pedido inválido.' }
  const s = await ler(createAdminClient().from('tenant_subscriptions').select('cobranca').eq('tenant_id', tenantId).maybeSingle(),
    'ler a cobrança da rede') as { cobranca: string } | null
  if (s?.cobranca === 'ativa' || s?.cobranca === 'cortesia') return { error: 'Pague a fatura em aberto para voltar.' }
  return { tenantId, authId: claims.sub, ator: { id: membro.id, nome: membro.name } }
}

/** A simulação de assinar, na `/conta-suspensa`. */
export async function simularNaContaSuspensa(planoId: string): Promise<SimulacaoDoPedido | { error: string }> {
  const t = await travasDaContaSuspensa()
  if ('error' in t) return t
  return simular(t.tenantId, { acao: 'plano', planoId })
}

/** A rede suspensa sem cobrança assina um plano, na `/conta-suspensa`. */
export async function assinarNaContaSuspensa(planoId: string, documento?: string): Promise<ResultadoDoPedido> {
  const t = await travasDaContaSuspensa()
  if ('error' in t) return t
  const valido = validarPedido({ acao: 'plano', planoId, ...(documento ? { documento } : {}) })
  if (!valido) return { error: 'Pedido inválido.' }
  const falta = await faltaOEmail(t.authId)
  if (falta) return falta
  // Sem revalidar aqui: o sistema já expira o cache da rede no app, e a página
  // refeita agora tiraria a tabela (e a janela com o "Pagar") da tela.
  return pedirAoSistema(t.tenantId, valido, t.ator)
}

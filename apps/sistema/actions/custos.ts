'use server'

import { revalidatePath } from 'next/cache'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarNaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@estetica-os/nucleo/lib/db'
import { mesDeBrasilia } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { centavosDigitados, nomeDoServico, type Moeda } from '@/lib/custos/montar'

/**
 * Os custos digitados na aba Custos (desenho de 2026-12-26). Endpoint público
 * como todo export daqui (§6): só o ADMIN grava; o GERENTE vê a tela travada.
 * Tudo vai para `platform_audit_log`.
 */
type Resultado = { ok: true } | { ok: false; error: string }
type Custo = { id: string; mes: string; servico: string; centavos: number; moeda: Moeda }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ehUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const ehMoeda = (v: unknown): v is Moeda => v === 'USD' || v === 'BRL'
const VALOR_INVALIDO = 'Diga o valor, por exemplo 10,86.'
const texto = (v: unknown) => (typeof v === 'string' ? v : '')

/** O efeito já está gravado: o registro que falha vai para o log, sem erro na tela (a pessoa repetiria). */
async function registrar(ctx: { staffId: string }, kind: 'custo.lancado' | 'custo.editado' | 'custo.apagado', dados: Record<string, unknown>) {
  try {
    await registrarNaPlataforma(ctx, kind, { dados })
  } catch (e) {
    console.error(`[custos] registro ${kind}:`, mensagemDoErro(e))
  }
}

export async function lancarCusto(d: { mes: string; servico: string; valor: string; moeda: Moeda }): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  const mes = texto(d?.mes)
  if (!/^20\d{2}-(0[1-9]|1[0-2])-01$/.test(mes) || mes > mesDeBrasilia()) return { ok: false, error: 'Escolha um mês até o atual.' }
  const servico = nomeDoServico(texto(d?.servico))
  if (!servico) return { ok: false, error: 'Diga o nome do serviço, de 2 a 60 letras.' }
  const centavos = centavosDigitados(texto(d?.valor))
  if (centavos === null || !ehMoeda(d?.moeda)) return { ok: false, error: VALOR_INVALIDO }
  try {
    const admin = createAdminClient()
    const doMes = (await ler(admin.from('platform_custos').select('servico').eq('mes', mes), 'conferir o mês')) as { servico: string }[] | null
    if (doMes?.some(c => c.servico.toLowerCase() === servico.toLowerCase())) {
      return { ok: false, error: `Já há um valor digitado de ${servico} neste mês. Edite a linha dele.` }
    }
    await gravar(admin.from('platform_custos').insert({ mes, servico, centavos, moeda: d.moeda, staff_id: ctx.staffId }), 'lançar o custo')
    await registrar(ctx, 'custo.lancado', { mes, servico, centavos, moeda: d.moeda })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/custos')
  return { ok: true }
}

export async function editarCusto(d: { id: string; valor: string; moeda: Moeda }): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(d?.id)) return { ok: false, error: 'Pedido inválido.' }
  const centavos = centavosDigitados(texto(d?.valor))
  if (centavos === null || !ehMoeda(d?.moeda)) return { ok: false, error: VALOR_INVALIDO }
  try {
    const salvo = (await gravar(createAdminClient().from('platform_custos')
      .update({ centavos, moeda: d.moeda, staff_id: ctx.staffId, updated_at: new Date().toISOString() })
      .eq('id', d.id).select('id, mes, servico, centavos, moeda'), 'editar o custo')) as Custo[] | null
    const c = salvo?.[0]
    if (!c) return { ok: false, error: 'Custo não encontrado.' }
    await registrar(ctx, 'custo.editado', { mes: c.mes, servico: c.servico, centavos: c.centavos, moeda: c.moeda })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/custos')
  return { ok: true }
}

export async function apagarCusto(id: string): Promise<Resultado> {
  const ctx = await getPlatformContext({ papel: 'ADMIN' })
  if (!ehUuid(id)) return { ok: false, error: 'Pedido inválido.' }
  try {
    const apagado = (await gravar(createAdminClient().from('platform_custos').delete()
      .eq('id', id).select('id, mes, servico, centavos, moeda'), 'apagar o custo')) as Custo[] | null
    const c = apagado?.[0]
    if (!c) return { ok: false, error: 'Custo não encontrado.' }
    await registrar(ctx, 'custo.apagado', { mes: c.mes, servico: c.servico, centavos: c.centavos, moeda: c.moeda })
  } catch (e) {
    return { ok: false, error: mensagemDoErro(e) }
  }
  revalidatePath('/custos')
  return { ok: true }
}

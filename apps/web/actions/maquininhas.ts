'use server'

/**
 * As maquininhas da rede (C75 do levantamento das regras, F67): o cadastro
 * (Configurações → Comissões → Taxas), a taxa do Pix e a leitura de quem
 * recebe no cartão ("Qual maquininha?", o aviso da taxa, "Vezes no cartão").
 *
 * Gravar pede `financial: MANAGE` e o cargo de Admin da rede — as taxas são
 * configuração da rede toda (o Heitor, 18/11: "só pela conta admin"; antes
 * bastava "A rede inteira", H7). O servidor grava pelo cliente de serviço: a
 * sessão não lê nem grava `maquininhas` (sem política).
 *
 * Todo export é endpoint público: cada um confere a permissão e a rede.
 */

import { revalidatePath } from 'next/cache'
import { getTenantContext, assertPermission, assertRecurso } from '@/lib/auth'
import { podeDarBaixa } from '@/lib/financeiro/so-os-meus'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'
import { mexeNaConfigDaRede, recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@/lib/db'
import { veComissaoDeTodos } from '@/lib/comissoes/quem-ve'
import { maquininhasDaRede } from '@/lib/financeiro/vezes-da-rede'
import { EntradaDaMaquininha, ID_DA_MAQUININHA, linhaDaMaquininha, maximoDaMaquininha } from '@/lib/financeiro/maquininhas'
import { recusaDaTaxaDaMaquininha } from '@/lib/financeiro/vezes-do-cartao'
import type { CartaoPorBandeira } from '@/lib/financeiro/bandeiras'

type Resultado = { error?: string; ok?: true; id?: string }

function revalidar() {
  revalidatePath('/admin/settings')
  revalidatePath('/[slug]/settings', 'page')
}

/**
 * A recusa da rede vem antes da trava do módulo (D2 da 68ª, CU-03): quem não
 * é a Admin da rede lê "Esta configuração é só da Admin da rede.", com ou sem
 * o Financeiro; a trava continua depois, para a Admin.
 */
async function travaDaConfig() {
  const ctx = await getTenantContext()
  assertRecurso(ctx, 'comissoes')
  const recusa = recusaDaConfigDaRede(ctx)
  if (recusa) return { ctx, recusa }
  assertPermission(ctx, 'financial', 'MANAGE')
  return { ctx, recusa: null }
}

/** Cria (sem id) ou salva uma maquininha da rede. */
export async function salvarMaquininha(entrada: unknown): Promise<Resultado> {
  try {
    const { ctx, recusa } = await travaDaConfig()
    if (recusa) return { error: recusa }
    const lido = EntradaDaMaquininha.safeParse(entrada)
    if (!lido.success) return { error: lido.error.issues[0]?.message ?? 'Dados inválidos.' }
    const admin = createAdminClient()
    const linha = { ...linhaDaMaquininha(lido.data), updated_at: new Date().toISOString() }
    if (lido.data.id) {
      const salvas = await gravar(admin.from('maquininhas').update(linha)
        .eq('id', lido.data.id).eq('tenant_id', ctx.tenantId!).select('id'), 'salvar a maquininha')
      if (!salvas?.length) return { error: 'Maquininha não encontrada.' }
      revalidar()
      return { ok: true, id: lido.data.id }
    }
    const existentes = await maquininhasDaRede(ctx.tenantId!)
    const ordem = existentes.reduce((m, x) => Math.max(m, x.ordem), 0) + 1
    const nova = await gravar(admin.from('maquininhas').insert({ ...linha, tenant_id: ctx.tenantId!, ordem })
      .select('id').single<{ id: string }>(), 'criar a maquininha')
    revalidar()
    return { ok: true, id: nova?.id }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * Arquiva (ou volta) uma maquininha. Não apaga: as vendas feitas nela
 * continuam com as taxas dela. A última ativa não se arquiva — o cartão
 * precisa de uma.
 */
export async function arquivarMaquininha(id: unknown, arquivar: unknown = true): Promise<Resultado> {
  try {
    const { ctx, recusa } = await travaDaConfig()
    if (recusa) return { error: recusa }
    const lido = ID_DA_MAQUININHA.safeParse(id)
    if (!lido.success) return { error: 'Maquininha não encontrada.' }
    const lista = await maquininhasDaRede(ctx.tenantId!)
    const alvo = lista.find(m => m.id === lido.data)
    if (!alvo) return { error: 'Maquininha não encontrada.' }
    if (arquivar !== false && !alvo.arquivada && lista.filter(m => !m.arquivada).length <= 1) {
      return { error: 'A rede precisa de ao menos uma maquininha ativa para o cartão.' }
    }
    await gravar(createAdminClient().from('maquininhas')
      .update({ arquivada_em: arquivar === false ? null : new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', lido.data).eq('tenant_id', ctx.tenantId!).select('id').single(), 'arquivar a maquininha')
    revalidar()
    return { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** A taxa do Pix (fora das maquininhas; padrão 0%). Vazio é 0%. */
export async function salvarTaxaDoPix(entrada: unknown): Promise<Resultado> {
  try {
    const { ctx, recusa } = await travaDaConfig()
    if (recusa) return { error: recusa }
    const n = entrada === null || entrada === '' || entrada === undefined ? 0 : Number(entrada)
    const recusaDaTaxa = recusaDaTaxaDaMaquininha(n)
    if (recusaDaTaxa) return { error: recusaDaTaxa }
    const linhas = await gravar(createAdminClient().from('tenants')
      .update({ pix_taxa_pct: Math.round(n * 1000) / 1000 }).eq('id', ctx.tenantId!).select('id'), 'salvar a taxa do Pix')
    if (!linhas?.length) return { error: 'Rede não encontrada.' }
    revalidar()
    return { ok: true }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/** Uma maquininha como quem recebe a vê (o "Qual maquininha?" e o aviso da taxa). */
export interface MaquininhaNaVenda {
  id: string
  nome: string
  /** Até quantas vezes ela parcela no crédito. */
  maximo: number
  /** As taxas: com o valor a quem vê o financeiro de todos; 0 a quem só recebe (D7: só "está cadastrada"). */
  taxas: Record<string, number>
  cobraPorBandeira: boolean
  porBandeira: CartaoPorBandeira
}

/**
 * As maquininhas ATIVAS da rede para a venda no cartão, na ordem da tela, e
 * se a tela mostra a taxa e o líquido (A19 da 12ª: só a quem vê o financeiro
 * de todos). D7 (C3 do levantamento): a quem só recebe vai a PRESENÇA de cada
 * taxa (0), nunca o valor nem o prazo. Sem rede, nada.
 *
 * Recebe no cartão quem tem o PDV (`podeReceber`) e quem dá a baixa no
 * Financeiro (FN-06: o PDV ou o Financeiro em Gerenciar) — `podeDarBaixa`, que
 * contém o PDV. D3 da 44ª: só o PDV, e o "Receber" do Financeiro avisava "não há
 * taxa" a quem tinha o Financeiro em Gerenciar, com a taxa gravada (MQ-10).
 */
export async function maquininhasParaAVenda(): Promise<{ lista: MaquininhaNaVenda[]; mostra: boolean; quemCadastra: string[] | null }> {
  const ctx = await getTenantContext()
  if (!ctx.tenantId) return { lista: [], mostra: false, quemCadastra: null }
  const recebe = podeDarBaixa(ctx)
  const mostra = recebe && veComissaoDeTodos(ctx)
  const presenca = (t: Record<string, number>) => Object.fromEntries(Object.keys(t).map(k => [k, mostra ? t[k]! : 0]))
  const lista = (await maquininhasDaRede(ctx.tenantId)).filter(m => !m.arquivada).map(m => ({
    id: m.id,
    nome: m.nome,
    // O Heitor, 25/11: o "Parcelar até" que passa de 12 vale na venda (acima de 12, a configuração avisa).
    maximo: maximoDaMaquininha(m),
    taxas: recebe ? presenca(m.taxas) : {},
    cobraPorBandeira: m.cobraPorBandeira,
    porBandeira: recebe && m.cobraPorBandeira
      ? Object.fromEntries(Object.entries(m.porBandeira).map(([b, r]) => [b, { taxas: presenca(r?.taxas ?? {}) }])) as CartaoPorBandeira
      : {},
  }))
  // A5 da 16ª: a quem não cadastra a taxa, o aviso diz quem cadastra (nulo: ela
  // cadastra). Desde 18/11 é só a Admin da rede ("só pela conta admin").
  const cadastra = mexeNaConfigDaRede(ctx)
  const quemCadastra = cadastra || !recebe ? null : await adminsAtivasDaRede(ctx.tenantId)
  return { lista, mostra, quemCadastra }
}

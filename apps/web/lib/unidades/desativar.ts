import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { getValorEmEstoque } from '@/lib/metrics/unidade'
import { getAReceberEmAberto } from '@/lib/metrics/queries'
import { getTotalDosAtendimentosAReceber } from '@/lib/metrics/a-receber'
import { getAReceberDaOperadora } from '@/lib/metrics/operadora'
import { resumoDasComissoes } from '@/lib/comissoes/leitura'
import { totaisDoResumoDasComissoes } from '@/lib/metrics/comissoes'
import { soDestaUnidade, type OQueFicaNaUnidade } from '@/lib/unidades/o-que-fica'
import { dayKeyTZ } from '@/lib/datetime'
import { fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'

export { resumoDoQueFica, temOQueFicou, caminhosDoQueFica, NADA_FICA, type OQueFicaNaUnidade } from '@/lib/unidades/o-que-fica'

type Admin = ReturnType<typeof createAdminClient>

const ABERTOS = ['SCHEDULED', 'CONFIRMED']

export interface MembroComAUnidade {
  id: string; name: string; auth_id: string | null; role_id: string | null
  branch_id: string | null; outras_unidades: string[] | null; atende_em: string[] | null
}

/**
 * Quem da equipe ATIVA tem a unidade — como a principal ou entre as outras.
 * Quem é "só dela" sai daqui por `soDestaUnidade` (o Heitor, 28/11, à R51).
 */
export async function equipeComAUnidade(admin: Admin, tenantId: string, branchId: string): Promise<MembroComAUnidade[]> {
  return lerTodas<MembroComAUnidade>((de, ate) => admin.from('users')
    .select('id, name, auth_id, role_id, branch_id, outras_unidades, atende_em')
    .eq('tenant_id', tenantId).eq('is_active', true)
    .or(`branch_id.eq.${branchId},outras_unidades.cs.{${branchId}}`)
    .order('name').order('id').range(de, ate), 'carregar a equipe da unidade')
}

/** As unidades ativas da rede (o "outra unidade ativa" de `soDestaUnidade`). */
export async function unidadesAtivasDaRede(admin: Admin, tenantId: string): Promise<Set<string>> {
  const linhas = await ler(admin.from('branches').select('id').eq('tenant_id', tenantId).eq('is_active', true),
    'carregar as unidades ativas da rede') as { id: string }[] | null
  return new Set((linhas ?? []).map(b => b.id))
}

/**
 * O que fica para trás quando uma unidade sai do ar (C67 da F70; H6 = a, o
 * Heitor; D2 e A32 da 14ª, F72): a equipe fixa só nela, os agendamentos
 * futuros, o estoque com saldo, o a receber e a comissão a pagar. Cada número
 * sai da MESMA conta da tela que o mostra (o valor em estoque, o "em aberto" do
 * Financeiro, o "a pagar" das Comissões) — a janela e a tela dizem o mesmo.
 * Também decide se a unidade DESATIVADA continua nas telas de leitura
 * (`unidadesParaLer`, `lib/unidades/da-tela.ts`).
 */
export async function oQueFicaNaUnidade(admin: Admin, tenantId: string, branchId: string): Promise<OQueFicaNaUnidade> {
  const agora = new Date()
  const [[daUnidade, ativas], primeiro, ultimo, contagem, itens, valor, aReceber, semPagamento, comissoes, daOperadora] = await Promise.all([
    Promise.all([equipeComAUnidade(admin, tenantId, branchId), unidadesAtivasDaRede(admin, tenantId)]),
    ler(admin.from('appointments').select('scheduled_at')
      .eq('branch_id', branchId).in('status', ABERTOS).gte('scheduled_at', agora.toISOString())
      .order('scheduled_at').limit(1), 'achar o próximo agendamento da unidade') as Promise<{ scheduled_at: string }[] | null>,
    // D11 da 32ª: e o último — em outro dia, o "Ver os agendamentos" abre a semana.
    ler(admin.from('appointments').select('scheduled_at')
      .eq('branch_id', branchId).in('status', ABERTOS).gte('scheduled_at', agora.toISOString())
      .order('scheduled_at', { ascending: false }).limit(1), 'achar o último agendamento da unidade') as Promise<{ scheduled_at: string }[] | null>,
    admin.from('appointments').select('id', { count: 'exact', head: true })
      .eq('branch_id', branchId).in('status', ABERTOS).gte('scheduled_at', agora.toISOString()),
    admin.from('branch_product_stock').select('product_id', { count: 'exact', head: true })
      .eq('branch_id', branchId).or('current_stock.gt.0,current_rendimento.gt.0'),
    getValorEmEstoque([branchId]),
    getAReceberEmAberto({ tenantId, branchIds: [branchId] }),
    getTotalDosAtendimentosAReceber({ tenantId, unidadeId: branchId }),
    resumoDasComissoes({ tenantId, branchIds: [branchId], inicio: new Date(0), fim: agora, profissionalId: null }),
    // A15 da 30ª (UN-10): os cartões a cair — o "em aberto" da operadora do Financeiro (de qualquer vencimento).
    getAReceberDaOperadora({ tenantId, branchIds: [branchId], from: agora, to: agora }),
  ])
  if (contagem.error) throw new Error(`contar os agendamentos da unidade: ${contagem.error.message}`)
  if (itens.error) throw new Error(`contar o estoque da unidade: ${itens.error.message}`)
  const primeiroEm = primeiro?.[0]?.scheduled_at ?? null
  const ultimoEm = ultimo?.[0]?.scheduled_at ?? null
  const fuso = primeiroEm ? await fusoDaUnidade(tenantId, branchId) : null
  const diaDoPrimeiro = primeiroEm && fuso ? dayKeyTZ(primeiroEm, fuso) : null
  const diaDoUltimo = ultimoEm && fuso ? dayKeyTZ(ultimoEm, fuso) : null
  return {
    fixos: daUnidade.filter(m => soDestaUnidade(m, branchId, ativas)).map(f => ({ id: f.id, nome: f.name })),
    agendamentos: contagem.count ?? 0,
    primeiroAgendamento: primeiroEm,
    diaDoPrimeiro,
    diaDoUltimo,
    estoque: { itens: itens.count ?? 0, valor },
    aReceber: aReceber.total,
    aReceberDaOperadora: daOperadora.total.emAberto,
    atendimentosSemPagamento: semPagamento,
    comissaoAPagar: totaisDoResumoDasComissoes(comissoes).aPagar,
  }
}

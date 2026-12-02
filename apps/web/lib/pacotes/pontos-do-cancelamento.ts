import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { pontosDaDevolucao, textosDaDevolucaoDoConjunto, type PagamentoQueVolta } from '@/lib/fidelidade/pontos-da-devolucao'
import { textoDosPontosDoEstorno } from '@/lib/fidelidade/pontos-do-estorno'
import type { PontosDaDevolucaoNaTela } from '@/lib/produtos/devolucao'

/**
 * A26 da 10ª simulação (2026-11-10): os pontos que os pagamentos do pacote (ou
 * do plano) deram, líquidos do que um estorno já tirou, e o saldo da cliente
 * hoje — a conta é do banco (`fidelidade_pontos_do_conjunto`). A janela do
 * cancelamento os mostra antes: o estorno tira os pontos do que voltar, e o
 * saldo pode ficar negativo (`fidelidade.md`).
 */
export async function pontosDoConjunto(tenantId: string, alvo: { pacote?: string; plano?: string }): Promise<{ ganhos: number; saldo: number }> {
  const linhas = await ler(createAdminClient().rpc('fidelidade_pontos_do_conjunto', {
    p_tenant: tenantId, p_pacote: alvo.pacote ?? null, p_plano: alvo.plano ?? null,
  }), 'ler os pontos do pacote') as { ganhos: number | null; saldo: number | null }[] | null
  const l = (linhas ?? [])[0]
  return { ganhos: Number(l?.ganhos ?? 0), saldo: Number(l?.saldo ?? 0) }
}

/**
 * ES-02 (D4 da 46ª): os pontos que o estorno do cancelamento tira, com o saldo de antes e de depois, por jeito
 * de estornar. Os pagamentos são os que `private.cancelamento_dinheiro` estorna (vivos, pagos, do conjunto); os
 * pontos de cada um, os da conta do estorno inteiro (`fidelidade_pontos_do_estorno`); a ordem e a proporção,
 * `pontosDaDevolucao`. Nulo sem nada a devolver.
 * A `venda` é a do pré-pago (D1 da 61ª): `procedimento_cancelar_unidade_devolvendo` estorna os pagamentos vivos
 * e pagos da venda na mesma ordem, e o pego em parte na mesma proporção.
 */
export async function pontosDaDevolucaoDoConjunto(
  tenantId: string, alvo: { pacote?: string; plano?: string; venda?: string }, devolver: number,
): Promise<PontosDaDevolucaoNaTela | null> {
  if (devolver <= 0) return null
  const admin = createAdminClient()
  type Pagamento = { id: string; amount: number | string; notes: string | null; category: string | null; paid_at: string | null; created_at: string }
  const todos = await lerTodas<Pagamento>((de, ate) => {
    let q = admin.from('financial_transactions')
      .select('id, amount, notes, category, paid_at, created_at, branches!inner(tenant_id)')
      .eq('branches.tenant_id', tenantId).eq('type', 'INCOME').eq('is_paid', true)
    q = alvo.pacote ? q.eq('client_package_id', alvo.pacote)
      : alvo.venda ? q.eq('procedure_sale_id', alvo.venda)
      : q.eq('treatment_plan_id', alvo.plano ?? '')
    return q.order('id').range(de, ate) as unknown as PromiseLike<{ data: Pagamento[] | null; error: null }>
  }, 'ler os pagamentos do cancelamento')
  // Os vivos, como em `cancelamento_dinheiro`: sem o estornado, sem o estorno, com valor.
  const vivos: PagamentoQueVolta[] = todos
    .filter(p => (p.notes ?? '') !== 'Estornada' && (p.category ?? '') !== 'Estorno' && Number(p.amount) > 0)
    .map(p => ({ id: p.id, valor: Number(p.amount), pagoEm: p.paid_at, criadoEm: p.created_at, ganhos: 0, usados: 0 }))
  // Só os que o estorno alcança (o inteiro os lista todos, com o pego em parte).
  const alcancados = pontosDaDevolucao(vivos, devolver, null).INTEIRO.inteiros
  if (!alcancados.length) return null
  type Linha = {
    ligada: boolean; cliente: string | null; ganhos: number; usados: number; saldo: number
    indicadora: string | null; premio_pontos: number; premio_voucher: string | null; premio_voucher_status: string | null; premio_passa: boolean
  }
  const lidos = new Map<string, Linha>()
  await Promise.all(alcancados.map(async id => {
    const l = ((await ler(admin.rpc('fidelidade_pontos_do_estorno', { p_tenant: tenantId, p_transacao: id }),
      'ler os pontos do estorno')) as Linha[] | null ?? [])[0]
    if (l) lidos.set(id, l)
  }))
  const primeira = [...lidos.values()][0]
  if (!primeira) return null
  const cliente = primeira.cliente ?? 'a cliente'
  const saldo = Number(primeira.saldo)
  const vouchers = await ler(admin.from('loyalty_vouchers').select('name, used_transaction_id')
    .eq('tenant_id', tenantId).in('used_transaction_id', alcancados).eq('status', 'USADO'), 'ler os vouchers dos pagamentos')
  // O voucher usado e o prêmio de indicação do pagamento que sai inteiro: as frases do estorno inteiro.
  const doInteiro = (id: string) => {
    const l = lidos.get(id)
    if (!l) return null
    const temPremio = !!l.indicadora && (Number(l.premio_pontos) > 0 || (!!l.premio_voucher && l.premio_voucher_status !== 'CANCELADO'))
    return textoDosPontosDoEstorno({
      ligada: !!l.ligada, cliente, ganhos: 0, usados: 0, saldo,
      premio: temPremio ? {
        indicadora: l.indicadora!, pontos: Number(l.premio_pontos), voucher: l.premio_voucher,
        voucherUsado: l.premio_voucher_status === 'USADO', passaParaOutro: !!l.premio_passa,
      } : null,
      voucherDoPagamento: ((vouchers ?? []).find(v => v.used_transaction_id === id)?.name as string | undefined) ?? null,
    })
  }
  return textosDaDevolucaoDoConjunto({
    ligada: !!primeira.ligada, cliente, saldo, devolver, doInteiro,
    pagamentos: vivos.map(p => ({ ...p, ganhos: Number(lidos.get(p.id)?.ganhos ?? 0), usados: Number(lidos.get(p.id)?.usados ?? 0) })),
  })
}

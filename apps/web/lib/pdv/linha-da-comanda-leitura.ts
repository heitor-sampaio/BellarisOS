import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { linhaDaComanda, valeOVendido, type LinhaDaComanda, type VendaDaLinha } from './linha-da-comanda'
import { pontosDosPagamentos } from '@/lib/financeiro/pago-sem-dinheiro'

type Admin = ReturnType<typeof createAdminClient>

/**
 * O que a linha da comanda diz (D3 e A5 da 21ª simulação): a venda de produto,
 * o pré-pago e o plano da comanda, lidos pela chave dela (`comandas`). A
 * comanda do atendimento, do pacote e do crédito é um. D3 da 61ª: e o que saiu
 * da venda desfeita em parte (as sessões canceladas, o devolvido, o cancelado). A rede é conferida na
 * comanda; as vendas se leem pelo id que ela guarda.
 */
export async function linhaDaComandaDoPdv(admin: Admin, tenantId: string, comandaId: string): Promise<LinhaDaComanda> {
  const c = await ler(admin.from('comandas').select('product_sale_id, procedure_sale_id, treatment_plan_id, client_package_id, credito_vendido_id')
    .eq('id', comandaId).eq('tenant_id', tenantId).maybeSingle(), 'ler a venda da comanda') as
    { product_sale_id: string | null; procedure_sale_id: string | null; treatment_plan_id: string | null; client_package_id: string | null; credito_vendido_id: string | null } | null
  if (!c) return linhaDaComanda(null)
  let venda: VendaDaLinha | null = null
  if (c.product_sale_id) {
    const [v, itens] = await Promise.all([
      ler(admin.from('product_sales').select('quantity, preco_unitario, price, desconto')
        .eq('id', c.product_sale_id).eq('tenant_id', tenantId).maybeSingle(), 'ler a venda de produto da comanda') as
        Promise<{ quantity: number | null; preco_unitario: number | string | null; price: number | string | null; desconto: number | string | null } | null>,
      // D9 da 29ª: e o que voltou de cada um (a devolução de parte, PR-08). O valor_devolvido da
      // venda é a soma do dos itens (`produto_devolver_itens` grava os dois juntos).
      ler(admin.from('product_sale_items').select('id, devolvidas, valor_devolvido, products(name)').eq('sale_id', c.product_sale_id).eq('tenant_id', tenantId)
        .order('sort_order'), 'contar os produtos da venda') as
        Promise<{ id: string; devolvidas: number | null; valor_devolvido: number | string | null; products: { name: string } | null }[] | null>,
    ])
    const devolvidos = (itens ?? []).filter(i => Number(i.devolvidas ?? 0) > 0)
      .map(i => `${Number(i.devolvidas)}× ${i.products?.name ?? 'Produto'}`)
    const valorDevolvido = Math.round((itens ?? []).reduce((s, i) => s + Number(i.valor_devolvido ?? 0) * 100, 0)) / 100
    if (v) venda = {
      tipo: 'PRODUTO', quantidade: Number(v.quantity ?? 1), total: Number(v.price ?? 0), itens: (itens ?? []).length,
      precoUnitario: v.preco_unitario == null ? null : Number(v.preco_unitario),
      desconto: v.desconto == null ? undefined : Number(v.desconto),
      devolvido: { valor: valorDevolvido, itens: devolvidos.length ? devolvidos.join(' + ') : null },
    }
  } else if (c.procedure_sale_id) {
    const [v, canceladas] = await Promise.all([
      ler(admin.from('procedure_sales').select('quantity, preco_unitario_tabela, price, desconto')
        .eq('id', c.procedure_sale_id).eq('tenant_id', tenantId).maybeSingle(), 'ler o pré-pago da comanda') as
        Promise<{ quantity: number | null; preco_unitario_tabela: number | string | null; price: number | string | null; desconto: number | string | null } | null>,
      // D3 da 61ª (PP-03): as sessões canceladas, que saem do que a venda vale (a régua de `pdv_comandas`).
      ler(admin.from('procedure_sale_units').select('preco').eq('sale_id', c.procedure_sale_id).eq('status', 'CANCELADA'),
        'ler as sessões canceladas do pré-pago da comanda') as Promise<{ preco: number | string | null }[] | null>,
    ])
    const n = (canceladas ?? []).length
    if (v) venda = {
      tipo: 'PRE_PAGO', quantidade: Number(v.quantity ?? 1), total: Number(v.price ?? 0),
      precoUnitario: v.preco_unitario_tabela == null ? null : Number(v.preco_unitario_tabela),
      desconto: v.desconto == null ? undefined : Number(v.desconto),
      devolvido: {
        valor: Math.round((canceladas ?? []).reduce((s, u) => s + Number(u.preco ?? 0) * 100, 0)) / 100,
        itens: n ? `${n} ${n === 1 ? 'sessão' : 'sessões'}` : null, rotulo: 'Cancelado',
      },
    }
  } else if (c.client_package_id) {
    // A15 da 24ª: o pacote vendido com desconto (o item cheio e a linha do desconto).
    // D3 da 61ª: e o cancelado, que sai do que o pacote vale.
    const v = await ler(admin.from('client_packages').select('desconto, valor_cancelado')
      .eq('id', c.client_package_id).maybeSingle(), 'ler o pacote da comanda') as
      { desconto: number | string | null; valor_cancelado: number | string | null } | null
    if (v) venda = { tipo: 'PACOTE', desconto: Number(v.desconto ?? 0), devolvido: { valor: Number(v.valor_cancelado ?? 0), itens: null, rotulo: 'Cancelado' } }
  } else if (c.credito_vendido_id) {
    // D3 da 61ª (CI-06): o crédito estornado em parte vale o vendido menos o devolvido.
    const v = await ler(admin.from('creditos_vendidos').select('valor_devolvido')
      .eq('id', c.credito_vendido_id).eq('tenant_id', tenantId).maybeSingle(), 'ler o crédito da comanda') as
      { valor_devolvido: number | string | null } | null
    if (v) venda = { tipo: 'CREDITO', devolvido: { valor: Number(v.valor_devolvido ?? 0), itens: null, rotulo: 'Devolvido' } }
  } else if (c.treatment_plan_id) {
    // D3 da 61ª: o plano cancelado vale o que não se cancelou.
    const plano = await ler(admin.from('treatment_plans').select('valor_cancelado')
      .eq('id', c.treatment_plan_id).maybeSingle(), 'ler o cancelado do plano da comanda') as
      { valor_cancelado: number | string | null } | null
    const sessoes = await ler(admin.from('treatment_plan_sessions')
      .select('sort_order, treatment_plan_session_procedures(sort_order, procedures(name))')
      .eq('plan_id', c.treatment_plan_id).order('sort_order'), 'ler as sessões do plano da comanda') as
      { treatment_plan_session_procedures: { sort_order: number | null; procedures: { name: string } | null }[] | null }[] | null
    venda = {
      tipo: 'PLANO',
      sessoes: (sessoes ?? []).map(s => ({
        procedimentos: [...(s.treatment_plan_session_procedures ?? [])]
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map(p => p.procedures?.name).filter((n): n is string => !!n),
      })),
      devolvido: { valor: Number(plano?.valor_cancelado ?? 0), itens: null, rotulo: 'Cancelado' },
    }
  }
  // D1 da 84ª: a marca de que o valor da comanda é o vendido (o item não soma a fidelidade de novo).
  const linha = valeOVendido(venda) ? { ...linhaDaComanda(venda), valeOVendido: true as const } : linhaDaComanda(venda)
  const fidelidade = await fidelidadeDaVenda(admin, tenantId, c)
  return fidelidade ? { ...linha, fidelidade } : linha
}

/**
 * D1 da 83ª simulação (fidelidade:PD-03, "o preço vendido não muda… o que foi pago com pontos ou voucher aparece à
 * parte"; princípio 3): a comanda do pré-pago pago em parte com o voucher dizia "3 × R$ 180,00 = R$ 510,00", sem a
 * linha do voucher de R$ 30. `pdv_comandas` só traz a fidelidade da comanda do atendimento; a da venda e a do plano
 * saem dos pagamentos vivos dela (a mesma régua de `pdv_comandas`: pago, não estorno, não "Estornada").
 */
async function fidelidadeDaVenda(
  admin: Admin, tenantId: string,
  c: { product_sale_id: string | null; procedure_sale_id: string | null; treatment_plan_id: string | null; client_package_id: string | null; credito_vendido_id: string | null },
): Promise<LinhaDaComanda['fidelidade'] | null> {
  const chave = c.product_sale_id ? ['product_sale_id', c.product_sale_id] as const
    : c.procedure_sale_id ? ['procedure_sale_id', c.procedure_sale_id] as const
    : c.client_package_id ? ['client_package_id', c.client_package_id] as const
    : c.credito_vendido_id ? ['credito_vendido_id', c.credito_vendido_id] as const
    : c.treatment_plan_id ? ['treatment_plan_id', c.treatment_plan_id] as const
    : null
  if (!chave) return null
  const pagos = ((await ler(admin.from('financial_transactions').select('id, loyalty_discount, branches!inner(tenant_id)')
    .eq('branches.tenant_id', tenantId).eq(chave[0], chave[1])
    .eq('type', 'INCOME').eq('is_paid', true).is('estorno_de', null).gt('loyalty_discount', 0)
    .or('notes.is.null,notes.neq.Estornada'), 'ler o que a fidelidade pagou na venda')) ?? []) as
    { id: string; loyalty_discount: number | string | null }[]
  if (!pagos.length) return null
  const ids = pagos.map(p => p.id)
  const valor = Math.round(pagos.reduce((s, p) => s + Number(p.loyalty_discount ?? 0) * 100, 0)) / 100
  const vouchers = ((await ler(admin.from('loyalty_vouchers').select('name')
    .eq('tenant_id', tenantId).in('used_transaction_id', ids).order('name').limit(1), 'ler o voucher da venda')) ?? []) as { name: string }[]
  const pontos = [...(await pontosDosPagamentos(admin, ids)).values()].reduce((s, v) => Math.round((s + v) * 100) / 100, 0)
  return { valor, voucher: vouchers[0]?.name ?? null, pontos }
}

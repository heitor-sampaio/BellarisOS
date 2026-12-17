import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O pré-pago é venda no PRIMEIRO recebimento, como o plano e o pacote (o
 * Heitor, 17/12, R110: "Iguala o pré-pago ao plano"; a regra é a de 18/11:
 * "Uma coisa só foi vendida se foi paga."). O pré-pago vendido "a receber"
 * disparava "a cliente da oportunidade comprou" na venda. Agora: nada enquanto
 * só há a receber; a compra no dia do primeiro pagamento, uma vez; o pré-pago
 * cancelado sem nada pago não vira "cancelou a compra".
 */

test.setTimeout(120_000)

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede

test.beforeAll(async () => { rede = await criarOutraRede(`cpg${marca}`) })
test.afterAll(async () => { await rede?.limpar() })

test('o pré-pago "a receber" não é compra; o primeiro pagamento é, uma vez, no dia em que o dinheiro entrou', async () => {
  const b = db()
  const { data: f } = await b.from('crm_funnels').insert({ tenant_id: rede.tenantId, name: 'Vendas', is_default: true, position: 0 }).select('id').single<{ id: string }>()
  const { data: etapa } = await b.from('crm_stages').insert({ tenant_id: rede.tenantId, funnel_id: f!.id, name: 'Novo', color: '#c34d6b', position: 0, outcome: 'OPEN' }).select('id').single<{ id: string }>()
  const nascida = new Date(Date.now() - 3_600_000)
  const depois = (s: number) => new Date(nascida.getTime() + s * 1000).toISOString()
  const { data: proc } = await b.from('procedures').select('name').eq('id', rede.procedureId).single<{ name: string }>()
  const nome = `${proc!.name} (pré-pago)`

  const oportunidade = async (rotulo: string) => {
    const cliente = await rede.criarCliente(rotulo)
    const { data: lead, error } = await b.from('leads').insert({
      tenant_id: rede.tenantId, name: `${PREFIXO} ${rotulo} ${marca}`,
      phone: '5548' + String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-9),
      crm_stage_id: etapa!.id, client_id: cliente, created_at: nascida.toISOString(),
    }).select('id').single<{ id: string }>()
    expect(error, rotulo).toBeNull()
    return { cliente, lead: lead!.id }
  }
  const vender = async (cliente: string, em: string) => {
    const { data, error } = await b.from('procedure_sales').insert({
      tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId,
      quantity: 2, preco_unitario_tabela: 150, preco_tabela: 300, price: 300, sold_at: em,
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    const unidades = [1, 2].map(n => ({ sale_id: data!.id, numero: n, preco: 150 }))
    expect((await b.from('procedure_sale_units').insert(unidades)).error).toBeNull()
    return data!.id
  }
  const parcela = async (cliente: string, venda: string, n: number, pago: string | null) => {
    const { data, error } = await b.from('financial_transactions').insert({
      branch_id: rede.branchId, client_id: cliente, procedure_sale_id: venda, type: 'INCOME', category: 'Serviços',
      description: `Pré-pago — parcela ${n}`, amount: 150, is_paid: pago !== null, paid_at: pago,
      payment_method: 'PIX', created_by: 'e2e',
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    return data!.id
  }
  const fatos = async (lead: string) => ((await b.from('domain_events').select('dados')
    .eq('tenant_id', rede.tenantId).eq('nome', 'lead.cliente_comprou').eq('entidade_id', lead)).data ?? []) as { dados: { compra?: string } }[]
  const card = async (cliente: string) => {
    const { data } = await b.rpc('crm_sinais_do_quadro', { p_tenant: rede.tenantId, p_clientes: [cliente] })
    return ((data ?? []) as { client_id: string; compra: string | null; compra_em: string | null }[]).find(x => x.client_id === cliente)
  }
  const ficha = async (cliente: string) => {
    const { data } = await b.rpc('crm_sinais_dos_clientes', { p_tenant: rede.tenantId, p_clientes: [cliente] })
    return ((data ?? []) as { client_id: string; compra: string | null }[]).find(x => x.client_id === cliente)
  }
  const linhaDoTempo = async (cliente: string) => {
    const { data, error } = await b.rpc('crm_fatos_da_cliente', { p_tenant: rede.tenantId, p_cliente: cliente, p_desde: nascida.toISOString() })
    expect(error).toBeNull()
    return (data ?? []) as { tipo: string; em: string; o_que: string }[]
  }

  // Vendido "a receber": duas parcelas, nenhuma paga.
  const ana = await oportunidade('Ana pré-pago a receber')
  const venda = await vender(ana.cliente, depois(10))
  const p1 = await parcela(ana.cliente, venda, 1, null)
  await parcela(ana.cliente, venda, 2, null)
  expect(await fatos(ana.lead), 'o pré-pago a receber não dispara "a cliente comprou"').toHaveLength(0)
  expect((await card(ana.cliente))?.compra ?? null, 'o card não diz "Comprou"').toBeNull()
  expect((await ficha(ana.cliente))?.compra ?? null, 'a ficha não diz "Comprou"').toBeNull()
  expect((await linhaDoTempo(ana.cliente)).map(x => x.tipo), 'nem a linha do tempo').not.toContain('COMPROU')

  // A primeira parcela paga é a venda, na data do pagamento.
  const pagoEm = depois(60)
  expect((await b.from('financial_transactions').update({ is_paid: true, paid_at: pagoEm }).eq('id', p1)).error).toBeNull()
  const gravados = await fatos(ana.lead)
  expect(gravados, 'um fato, no primeiro pagamento').toHaveLength(1)
  expect(gravados[0]!.dados.compra).toBe(nome)
  const sinal = await card(ana.cliente)
  expect(sinal?.compra).toBe(nome)
  expect(new Date(sinal!.compra_em!).toISOString(), 'o card data a compra pelo pagamento').toBe(pagoEm)
  expect((await ficha(ana.cliente))?.compra).toBe(nome)
  const comprou = (await linhaDoTempo(ana.cliente)).filter(x => x.tipo === 'COMPROU')
  expect(comprou, 'uma compra na linha do tempo').toHaveLength(1)
  expect(new Date(comprou[0]!.em).toISOString(), 'no dia em que o dinheiro entrou').toBe(pagoEm)

  // A segunda parcela paga não é outra venda.
  await parcela(ana.cliente, venda, 3, depois(120))
  expect(await fatos(ana.lead), 'o segundo pagamento não repete').toHaveLength(1)

  // Vendido "a receber" e cancelado sem nada pago: não houve compra, nem cancelamento de compra.
  const bia = await oportunidade('Bia pré-pago cancelado sem pagar')
  const outra = await vender(bia.cliente, depois(10))
  await parcela(bia.cliente, outra, 1, null)
  expect((await b.from('procedure_sale_units').update({ status: 'CANCELADA', cancelled_at: depois(30) }).eq('sale_id', outra)).error).toBeNull()
  expect(await fatos(bia.lead)).toHaveLength(0)
  const tipos = (await linhaDoTempo(bia.cliente)).map(x => x.tipo)
  expect(tipos, 'nada vendido, nada cancelado').not.toContain('COMPROU')
  expect(tipos).not.toContain('CANCELOU_COMPRA')

  // Vendido à vista: a compra continua sendo na hora (o pagamento vem junto).
  const cris = await oportunidade('Cris pré-pago à vista')
  const avista = await vender(cris.cliente, depois(10))
  await parcela(cris.cliente, avista, 1, depois(10))
  expect(await fatos(cris.lead), 'à vista é compra').toHaveLength(1)

  await b.from('leads').delete().in('id', [ana.lead, bia.lead, cris.lead])
  await b.from('crm_funnels').delete().eq('id', f!.id)
})

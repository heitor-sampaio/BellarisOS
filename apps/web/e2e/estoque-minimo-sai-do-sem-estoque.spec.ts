import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * R107 (o Heitor, 11/12, na página de perguntas: "A entrada avisa, como a
 * regra"). A ES-30 diz que "a entrada que leva o produto de 'Sem estoque' ao
 * mínimo ou abaixo" também é cruzamento. Na Conferência 2 (11/12), o gel com
 * mínimo 3 foi a 0 ("Sem estoque") e recebeu 2 un ("Abaixo do mínimo"), e o
 * sino ficou quieto: o gatilho via o produto "no mínimo ou abaixo" antes e
 * depois, e não contava cruzamento. Chama o cron (COMPARTILHADO), recortado à
 * rede [e2e] pelo `?rede=`.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let estoquista: MembroDeTeste | null = null

test.beforeAll(async () => {
  test.setTimeout(150_000)
  rede = await criarOutraRede(`ess${marca}`)
  estoquista = await criarMembro(`esse${marca}`, { tenant: rede.tenantId, rotulo: 'Estoquista', permissoes: [{ modulo: 'stock', nivel: 'MANAGE' }] })
})

test.afterAll(async () => {
  await estoquista?.limpar(); await rede?.limpar()
})

test('ES-30: a entrada que tira o produto de "Sem estoque" e o deixa abaixo do mínimo avisa de novo', async ({ request }) => {
  const segredo = process.env.CRON_SECRET
  test.skip(!segredo, 'sem CRON_SECRET')
  const nome = `${PREFIXO} Gel ${marca}`
  const { data: p, error } = await db().from('products').insert({
    tenant_id: rede!.tenantId, name: nome, unit: 'un', min_stock: 3, uso: 'INSUMO', cost_price: 10,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const gel = p!.id
  const entrada = async (quantidade: number) => expect((await db().rpc('estoque_entrada', {
    p_produto: gel, p_unidade: rede!.branchId, p_quantidade: quantidade, p_custo: 10, p_observacao: null,
    p_lote: null, p_validade: null, p_autor: 'e2e',
  })).error).toBeNull()
  const contagem = async (n: number) => expect((await db().rpc('estoque_ajuste_com_lote', {
    p_produto: gel, p_unidade: rede!.branchId, p_contagem: n, p_em_consumo: false, p_motivo: 'Inventário', p_autor: 'e2e',
    p_lote: null, p_lote_numero: null, p_lote_validade: null,
  })).error).toBeNull()
  const rodar = async () => {
    const r = await request.get(`/api/cron/estoque-minimo?rede=${rede!.tenantId}`, { headers: { authorization: `Bearer ${segredo}` } })
    expect(r.ok(), await r.text()).toBe(true)
  }
  const avisos = async () => ((await db().from('user_notifications').select('body, created_at')
    .eq('type', 'stock_below_minimum').filter('data->>produto_id', 'eq', gel)
    .eq('user_id', estoquista!.userId).order('created_at')).data ?? []) as { body: string }[]

  await entrada(2)    // nunca tinha entrado: 2 un, abaixo do mínimo — cruzou
  await rodar()
  await expect.poll(async () => (await avisos()).length, 'a primeira entrada avisa').toBe(1)

  await contagem(0)   // Sem estoque: já estava abaixo, cair mais não é cruzamento novo
  await rodar()
  expect((await avisos()).length, 'cair de "Abaixo do mínimo" para "Sem estoque" não avisa de novo').toBe(1)

  await entrada(2)    // de "Sem estoque" para "Abaixo do mínimo": cruzou
  await rodar()
  await expect.poll(async () => (await avisos()).length, 'a entrada que sai de "Sem estoque" avisa').toBe(2)
  expect((await avisos())[1]!.body, 'o aviso diz o saldo da entrada').toContain('2 un em estoque')

  await contagem(1)   // 1 un: segue abaixo, com saldo — não é cruzamento
  await rodar()
  expect((await avisos()).length, 'cair dentro do mínimo, com saldo, não avisa').toBe(2)
})

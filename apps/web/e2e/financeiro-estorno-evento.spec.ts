import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O evento falso de estorno (achado da F2b, 913c1ad8): a parcela NUNCA paga
 * que cai — cancelar o pacote (F2b), cancelar a venda de produto toda a
 * receber (F3) — é marcada `Estornada`, e o gatilho `on_transaction_reversed`
 * emitia `pagamento.estornado`. Uma automação ligada nesse evento avisaria a
 * cliente de um estorno que não houve. O evento só sai para o lançamento que
 * estava PAGO.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let cliente = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`fee${marca}`)
  cliente = await rede.criarCliente('Estorno')
})
test.afterAll(async () => {
  if (!rede) return
  await db().from('domain_events').delete().eq('tenant_id', rede.tenantId)
  await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
  await rede.limpar()
})

async function lancamento(pago: boolean): Promise<string> {
  const { data, error } = await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: cliente, type: 'INCOME', category: 'Atendimento', description: `[e2e] parcela ${marca}`,
    amount: 300, is_paid: pago, paid_at: pago ? new Date().toISOString() : null, payment_method: pago ? 'PIX' : null, created_by: 'e2e',
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const eventoDoEstorno = async (id: string) => (await db().from('domain_events').select('id')
  .eq('tenant_id', rede.tenantId).eq('chave', `pagamento.estornado:${id}`)).data ?? []

test('a parcela nunca paga que cai como "Estornada" não emite pagamento.estornado', async () => {
  const id = await lancamento(false)
  expect((await db().from('financial_transactions').update({ notes: 'Estornada' }).eq('id', id)).error).toBeNull()
  expect(await eventoDoEstorno(id), 'não houve estorno: nada foi pago').toEqual([])
})

test('controle: o lançamento PAGO estornado emite pagamento.estornado', async () => {
  const id = await lancamento(true)
  expect((await db().from('financial_transactions').update({ notes: 'Estornada' }).eq('id', id)).error).toBeNull()
  expect(await eventoDoEstorno(id)).toHaveLength(1)
})

// D4 da 59ª (automacoes:GT-01; Decisão do Claude 13 da 59ª: o estorno parcial é fato): o estorno em parte baixa o
// pagamento e grava o contra-lançamento (`estorno_de`), e o pagamento não fica "Estornada". O fato sai do
// contra-lançamento, com o valor que voltou; o estorno inteiro continua com o fato dele, uma vez.
const eventosDoParcial = async (id: string) => (await db().from('domain_events').select('entidade_id, dados')
  .eq('tenant_id', rede.tenantId).eq('nome', 'pagamento.estornado').eq('entidade_id', id)
  .like('chave', 'pagamento.estornado:parcial:%')).data ?? []

test('o estorno PARCIAL de um pagamento pago emite pagamento.estornado com o valor que voltou', async () => {
  const id = await lancamento(true)
  expect((await db().from('financial_transactions').update({ amount: 230 }).eq('id', id)).error).toBeNull()
  const contra = await db().from('financial_transactions').insert({
    estorno_de: id, branch_id: rede.branchId, client_id: cliente, type: 'EXPENSE', category: 'Estorno',
    description: `Estorno parcial: [e2e] parcela ${marca}`, amount: 70, payment_method: 'PIX', is_paid: true,
    paid_at: new Date().toISOString(), created_by: 'e2e',
  }).select('id').single<{ id: string }>()
  expect(contra.error).toBeNull()
  const fatos = await eventosDoParcial(id)
  expect(fatos, 'um fato para o estorno parcial').toHaveLength(1)
  expect(Number((fatos[0]!.dados as { valor: number }).valor), 'o valor que voltou').toBe(70)
  expect(await eventoDoEstorno(id), 'o pagamento não foi estornado inteiro').toEqual([])
})

test('controle: o estorno INTEIRO emite um fato só, o de sempre', async () => {
  const id = await lancamento(true)
  expect((await db().rpc('estornar_transacao', { p_transacao: id, p_tenant: rede.tenantId, p_ator: 'e2e', p_motivo: 'e2e' })).error).toBeNull()
  expect(await eventoDoEstorno(id)).toHaveLength(1)
  expect(await eventosDoParcial(id), 'o inteiro não vira também um parcial').toEqual([])
})

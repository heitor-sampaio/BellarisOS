import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D2 da 80ª simulação (busca:BA-01, BA-03, TE-01, TE-03): a busca do topo achava
 * a cliente pelos dígitos do CPF, com e sem máscara, mas sem o "Próximos
 * agendamentos" que o nome e o telefone trazem para a mesma cliente — o bloco
 * do agendamento de `busca_universal` não comparava o documento. Pelo CPF só
 * para quem tem as Clientes (AL-01): sem o tipo 'cliente', o CPF não acha.
 *
 * Numa rede `[e2e]` própria, pela função (é ela que decide).
 */

const marca = Date.now().toString(36)
const db = () => banco()
const cpf = `9${String(Date.now()).slice(-10)}`
const comMascara = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`
const amanha = () => {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  return new Date(new Date(`${hoje}T12:00:00-03:00`).getTime() + 86_400_000).toISOString().slice(0, 10)
}

let rede: OutraRede
let agendamento = ''

test.beforeAll(async () => {
  test.setTimeout(120_000)
  rede = await criarOutraRede(`bc${marca}`)
  const cliente = await rede.criarCliente('Cpf')
  const { error: e1 } = await db().from('clients').update({ document: comMascara }).eq('id', cliente)
  expect(e1).toBeNull()
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    scheduled_at: new Date(`${amanha()}T10:00:00-03:00`).toISOString(), duration_min: 30, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  agendamento = data!.id
})
test.afterAll(async () => { await rede?.limpar() })

const agendamentosAchados = async (termo: string, tipos: string[]) => {
  const { data, error } = await db().rpc('busca_universal', { p_tenant: rede.tenantId, p_termo: termo, p_tipos: tipos, p_limite: 20 })
  expect(error).toBeNull()
  return ((data ?? []) as { tipo: string; id: string }[]).filter(r => r.tipo === 'agendamento').map(r => r.id)
}

test('D2: o CPF, com e sem máscara, traz o próximo agendamento a quem tem as Clientes', async () => {
  expect(await agendamentosAchados(cpf, ['cliente', 'agendamento'])).toContain(agendamento)
  expect(await agendamentosAchados(comMascara, ['cliente', 'agendamento'])).toContain(agendamento)
})

test('D2 (AL-01): sem as Clientes, o CPF não acha o agendamento', async () => {
  expect(await agendamentosAchados(cpf, ['cliente_pelo_nome', 'agendamento'])).not.toContain(agendamento)
  expect(await agendamentosAchados(cpf, ['agendamento'])).not.toContain(agendamento)
})

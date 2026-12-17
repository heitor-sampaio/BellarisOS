import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { dayKeyTZ, addDaysTZ } from '../lib/datetime'

/**
 * Os lembretes do CRM (9ª simulação, 2026-11-07), pelo cron de verdade.
 * Princípio 6: são AVISOS no sino de quem tem o lead — o card não anda.
 * - A42: o dia do retorno combinado chega → "Retorno de hoje: X".
 * - A45 (desde 2026-11-18, auditoria das regras): o ganho a marcar NÃO é mais
 *   do cron — é o modelo "Marque o ganho" das Automações (rascunho). A compra
 *   da cliente ligada grava o fato `lead.cliente_comprou` (gatilho no banco),
 *   e o cron do CRM não avisa nada dela. O plano é compra no PRIMEIRO
 *   recebimento, não no aceite (C-1, varredura de 18/11), e o pacote trazido
 *   de fora não é compra (CRM-02).
 * Uma vez: rodar o cron de novo não repete. Compartilhado: chama o cron
 * (que passa por todas as redes); os dados são de uma rede [e2e] própria.
 */

test.setTimeout(180_000)

const marca = Date.now().toString(36)
const db = () => banco()
const nome = (r: string) => `${PREFIXO} ${r} ${marca}`
let rede: OutraRede
let sdr: MembroDeTeste

test.beforeAll(async () => {
  rede = await criarOutraRede(`crl${marca}`)
  sdr = await criarMembro(`crls${marca}`, { tenant: rede.tenantId, rotulo: 'SDR', permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }] })
})

test.afterAll(async () => {
  await sdr?.limpar()
  await rede?.limpar()
})

test('A42: o cron avisa quem tem o lead do retorno do dia, uma vez, sem mover o card; o ganho a marcar é o fato das Automações', async ({ request }) => {
  const segredo = process.env.CRON_SECRET
  test.skip(!segredo, 'CRON_SECRET não está no .env.local')
  const { data: f } = await db().from('crm_funnels').insert({ tenant_id: rede.tenantId, name: 'Vendas', is_default: true, position: 0 }).select('id').single<{ id: string }>()
  const { data: novo } = await db().from('crm_stages').insert({ tenant_id: rede.tenantId, funnel_id: f!.id, name: 'Novo', color: '#c34d6b', position: 0, outcome: 'OPEN' }).select('id').single<{ id: string }>()
  await db().from('crm_stages').insert({ tenant_id: rede.tenantId, funnel_id: f!.id, name: 'Fechado', color: '#c34d6b', position: 1, outcome: 'WON' })

  const dono = sdr.userId
  const amanha = dayKeyTZ(addDaysTZ(new Date(), 1))
  const lead = async (rotulo: string, campos: Record<string, unknown>) => {
    const { data, error } = await db().from('leads').insert({
      tenant_id: rede.tenantId, name: nome(rotulo), phone: '5548' + String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-9),
      crm_stage_id: novo!.id, owner_id: dono, ...campos,
    }).select('id').single<{ id: string }>()
    expect(error, rotulo).toBeNull()
    return data!.id
  }
  const ontem = dayKeyTZ(addDaysTZ(new Date(), -1))
  const deHoje = await lead('Retorno atrasado', { retornar_em: ontem, retornar_obs: 'Ligar sobre o orçamento' })
  await lead('Retorno amanhã', { retornar_em: amanha })
  const renata = await rede.criarCliente('Renata')
  const comprou = await lead('Renata comprou', { client_id: renata })
  const { data: plano, error: ePlano } = await db().from('treatment_plans').insert({
    branch_id: rede.branchId, client_id: renata, professional_id: rede.professionalId, status: 'ACCEPTED',
    name: 'Plano Harmonização', aceito_em: new Date(Date.now() + 1000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(ePlano).toBeNull()
  const fatosDe = async (leadId: string) => ((await db().from('domain_events').select('nome, dados, origem')
    .eq('tenant_id', rede.tenantId).eq('nome', 'lead.cliente_comprou').eq('entidade_id', leadId)).data ?? []) as
    { nome: string; dados: unknown; origem: string }[]
  // C-1 da varredura de 18/11 (o Heitor: "Uma coisa só foi vendida se foi
  // paga."): o plano ACEITO, sem dinheiro, ainda não é compra.
  expect(await fatosDe(comprou), 'o aceite não é a venda').toHaveLength(0)
  // O primeiro recebimento do plano é a venda (uma parcela a receber, não).
  expect((await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: renata, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços',
    description: 'Plano Harmonização — parcela 2', amount: 500, is_paid: false, payment_method: 'PIX', created_by: 'e2e',
  })).error).toBeNull()
  expect(await fatosDe(comprou), 'a parcela a receber não é a venda').toHaveLength(0)
  expect((await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: renata, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços',
    description: 'Plano Harmonização — entrada', amount: 500, is_paid: true, paid_at: new Date(Date.now() + 2000).toISOString(),
    payment_method: 'PIX', created_by: 'e2e',
  })).error).toBeNull()
  // CRM-02: o pacote trazido de fora não é venda — nem o fato, nem o "Comprou" do card.
  const paula = await rede.criarCliente('Paula')
  const trouxe = await lead('Paula trouxe pacote', { client_id: paula })
  expect((await db().rpc('pacote_trazer', {
    p_tenant: rede.tenantId, p_cliente: paula, p_unidade: rede.branchId, p_procedimento: rede.procedureId,
    p_total: 10, p_usadas: 3, p_validade: null, p_valor: 1000, p_ator: null,
  })).error).toBeNull()
  expect(await fatosDe(trouxe), 'o pacote de fora não é compra').toHaveLength(0)
  const { data: sinais } = await db().rpc('crm_sinais_do_quadro', { p_tenant: rede.tenantId, p_clientes: [paula, renata] })
  const sinal = (id: string) => ((sinais ?? []) as { client_id: string; compra: string | null }[]).find(x => x.client_id === id)
  expect(sinal(paula)?.compra ?? null, 'o card não diz "Comprou" o pacote de fora').toBeNull()
  expect(sinal(renata)?.compra).toBe('Plano Harmonização')

  const rodar = async () => {
    const r = await request.get('/api/cron/crm-lembretes', { headers: { authorization: `Bearer ${segredo}` } })
    expect(r.status()).toBe(200)
  }
  const avisos = async () => ((await db().from('user_notifications').select('title, body, data').eq('user_id', dono)).data ?? []) as
    { title: string; body: string; data: { leadId?: string; caminho?: string } }[]

  await rodar()
  const lista = await avisos()
  expect(lista.map(a => a.title).sort()).toEqual([
    `Retorno atrasado: ${nome('Retorno atrasado')} (${ontem.slice(8, 10)}/${ontem.slice(5, 7)})`,
  ])
  const retorno = lista.find(a => a.data.leadId === deHoje)!
  expect(retorno.body).toContain('Ligar sobre o orçamento')
  expect(retorno.data.caminho).toBe(`/admin/oportunidades?lead=${deHoje}`)
  expect(lista.find(a => a.data.leadId === comprou)).toBeUndefined()
  // A compra virou o fato do motor, uma linha para a oportunidade aberta.
  const fatos = await fatosDe(comprou)
  expect(fatos).toHaveLength(1)
  expect(fatos![0]!.origem).toBe('banco')
  expect((fatos![0]!.dados as { compra?: string; responsavelId?: string })).toMatchObject({ compra: 'Plano Harmonização', responsavelId: dono })

  // Nada se move sozinho, e o aviso não se repete.
  expect((await db().from('leads').select('crm_stage_id').eq('id', comprou).single()).data?.crm_stage_id).toBe(novo!.id)
  await rodar()
  expect(await avisos()).toHaveLength(1)
})

// D5 e D4 da 48ª (crm-inbox:OP-30 e OP-01). No Estúdio Bergamota, o pacote de R$ 480,00 da A05 foi cancelado e
// estornado, e o card ganho voltou a "R$ 480,00 estimado"; e a linha do tempo do card não dizia que ela comprou,
// fez o check-in, foi atendida ou faltou. O sinal do quadro dá o vendido que ficou (R$ 0,00, sem o "Comprou X"), e os
// fatos da cliente ligada vêm do servidor, desde que a oportunidade nasceu.
test('D5 e D4 da 48ª: a compra cancelada dá R$ 0,00 vendido, e os fatos da cliente entram na linha do tempo do card', async () => {
  const b = db()
  const ana = await rede.criarCliente('Ana compra cancelada')
  const { data: f } = await b.from('crm_funnels').insert({ tenant_id: rede.tenantId, name: 'Vendas d5', is_default: false, position: 1 }).select('id').single<{ id: string }>()
  const { data: etapa } = await b.from('crm_stages').insert({ tenant_id: rede.tenantId, funnel_id: f!.id, name: 'Novo', color: '#c34d6b', position: 0, outcome: 'OPEN' }).select('id').single<{ id: string }>()
  const { data: lead } = await b.from('leads').insert({
    tenant_id: rede.tenantId, name: nome('Ana d5'), phone: '5548' + String(Date.now()).slice(-9), crm_stage_id: etapa!.id, client_id: ana,
    // Nascida há uma hora: os fatos abaixo ficam entre ela e agora.
    created_at: new Date(Date.now() - 3_600_000).toISOString(),
  }).select('id, created_at').single<{ id: string; created_at: string }>()
  const depois = (s: number) => new Date(new Date(lead!.created_at).getTime() + s * 1000).toISOString()

  const { data: modelo } = await b.from('service_packages').insert({
    tenant_id: rede.tenantId, name: `3 limpezas ${marca}`, price: 480, procedure_id: rede.procedureId, total_sessions: 3,
  }).select('id').single<{ id: string }>()
  const { data: pacote, error: ePacote } = await b.from('client_packages').insert({
    client_id: ana, branch_id: rede.branchId, package_id: modelo!.id, total_sessions: 3, price: 480, purchased_at: depois(1),
  }).select('id').single<{ id: string }>()
  expect(ePacote).toBeNull()
  // Pago na hora: o pacote é compra no primeiro pagamento (o Heitor, 17/12: "pode igualar o pacote ao plano").
  expect((await b.from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: ana, client_package_id: pacote!.id, type: 'INCOME', category: 'Serviços',
    description: '3 limpezas', amount: 480, is_paid: true, paid_at: depois(1), payment_method: 'PIX', created_by: 'e2e',
  })).error).toBeNull()
  // Cancelado sem sessão usada: o cancelado é o preço inteiro (`pacote_cancelar_devolvendo`).
  expect((await b.from('client_packages').update({ cancelado_em: depois(2), valor_cancelado: 480 }).eq('id', pacote!.id)).error).toBeNull()

  const { data: sinais } = await b.rpc('crm_sinais_do_quadro', { p_tenant: rede.tenantId, p_clientes: [ana] })
  const sinal = ((sinais ?? []) as { client_id: string; compra: string | null; compra_valor: number | string | null }[]).find(x => x.client_id === ana)
  expect(Number(sinal?.compra_valor), 'o vendido que ficou').toBe(0)
  expect(sinal?.compra ?? null, 'a cancelada inteira não sugere "Comprou X"').toBeNull()

  // A agenda: atendida (com o check-in) e uma falta, depois do nascimento da oportunidade.
  const ag = (campos: Record<string, unknown>) => b.from('appointments').insert({
    branch_id: rede.branchId, client_id: ana, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    duration_min: 30, price: 100, ...campos,
  })
  expect((await ag({ status: 'COMPLETED', scheduled_at: depois(3), arrived_at: depois(4), completed_at: depois(5) })).error).toBeNull()
  expect((await ag({ status: 'NO_SHOW', scheduled_at: depois(6) })).error).toBeNull()

  const { data: fatos, error: eFatos } = await b.rpc('crm_fatos_da_cliente', { p_tenant: rede.tenantId, p_cliente: ana, p_desde: lead!.created_at })
  expect(eFatos).toBeNull()
  const tipos = ((fatos ?? []) as { tipo: string }[]).map(x => x.tipo)
  expect(tipos, 'do mais recente ao mais antigo').toEqual(['FALTOU', 'ATENDIDA', 'CHECK_IN', 'CANCELOU_COMPRA', 'COMPROU'])
  // Outra rede não lê a cliente.
  const { data: deFora } = await b.rpc('crm_fatos_da_cliente', { p_tenant: '00000000-0000-0000-0000-000000000000', p_cliente: ana, p_desde: lead!.created_at })
  expect(deFora ?? []).toHaveLength(0)

  await b.from('leads').delete().eq('id', lead!.id)
  await b.from('crm_funnels').delete().eq('id', f!.id)
})

// A4 da 53ª (crm-inbox:OP-29; princípio 7, o nome certo). No Instituto Licuri, o card e a linha do tempo diziam
// "Comprou Pacote Pacote 3 limpezas": o banco punha "Pacote " na frente de um nome que já começava por "Pacote".
// A palavra não se repete (sem diferença de maiúscula); o nome sem ela segue ganhando "Pacote ".
test('A4 da 53ª: "Comprou Pacote 3 limpezas", sem repetir a palavra, no sinal do card, nos fatos e no fato gravado', async () => {
  const b = db()
  const { data: f } = await b.from('crm_funnels').insert({ tenant_id: rede.tenantId, name: 'Indicações a4', is_default: false, position: 2 }).select('id').single<{ id: string }>()
  const { data: etapa } = await b.from('crm_stages').insert({ tenant_id: rede.tenantId, funnel_id: f!.id, name: 'Novo', color: '#c34d6b', position: 0, outcome: 'OPEN' }).select('id').single<{ id: string }>()
  const caso = async (rotulo: string, nomeDoPacote: string, esperado: string) => {
    const cliente = await rede.criarCliente(`${rotulo} a4`)
    const { data: lead } = await b.from('leads').insert({
      tenant_id: rede.tenantId, name: nome(`${rotulo} a4`), phone: '5548' + String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-9),
      crm_stage_id: etapa!.id, client_id: cliente, created_at: new Date(Date.now() - 3_600_000).toISOString(),
    }).select('id, created_at').single<{ id: string; created_at: string }>()
    const { data: modelo } = await b.from('service_packages').insert({
      tenant_id: rede.tenantId, name: nomeDoPacote, price: 450, procedure_id: rede.procedureId, total_sessions: 3,
    }).select('id').single<{ id: string }>()
    const { data: pacote, error } = await b.from('client_packages').insert({
      client_id: cliente, branch_id: rede.branchId, package_id: modelo!.id, total_sessions: 3, price: 450, purchased_at: new Date().toISOString(),
    }).select('id').single<{ id: string }>()
    expect(error, rotulo).toBeNull()
    // Pago na hora: o pacote é compra no primeiro pagamento (o Heitor, 17/12: "pode igualar o pacote ao plano").
    expect((await b.from('financial_transactions').insert({
      branch_id: rede.branchId, client_id: cliente, client_package_id: pacote!.id, type: 'INCOME', category: 'Serviços',
      description: nomeDoPacote, amount: 450, is_paid: true, paid_at: new Date().toISOString(), payment_method: 'PIX', created_by: 'e2e',
    })).error, rotulo).toBeNull()

    const { data: quadro } = await b.rpc('crm_sinais_do_quadro', { p_tenant: rede.tenantId, p_clientes: [cliente] })
    expect(((quadro ?? []) as { client_id: string; compra: string | null }[]).find(x => x.client_id === cliente)?.compra, `${rotulo}: o card`).toBe(esperado)
    const { data: dosClientes } = await b.rpc('crm_sinais_dos_clientes', { p_tenant: rede.tenantId, p_clientes: [cliente] })
    expect(((dosClientes ?? []) as { client_id: string; compra: string | null }[]).find(x => x.client_id === cliente)?.compra, `${rotulo}: a ficha`).toBe(esperado)
    const { data: fatos } = await b.rpc('crm_fatos_da_cliente', { p_tenant: rede.tenantId, p_cliente: cliente, p_desde: lead!.created_at })
    expect(((fatos ?? []) as { tipo: string; o_que: string }[]).find(x => x.tipo === 'COMPROU')?.o_que, `${rotulo}: a linha do tempo`).toBe(esperado)
    const { data: fato } = await b.from('domain_events').select('dados').eq('tenant_id', rede.tenantId)
      .eq('nome', 'lead.cliente_comprou').eq('entidade_id', lead!.id).maybeSingle<{ dados: { compra: string } }>()
    expect(fato?.dados.compra, `${rotulo}: o fato gravado`).toBe(esperado)
    await b.from('leads').delete().eq('id', lead!.id)
  }
  await caso('Já tem a palavra', `Pacote 3 limpezas ${marca}`, `Pacote 3 limpezas ${marca}`)
  await caso('Minúscula', `pacote 3 drenagens ${marca}`, `pacote 3 drenagens ${marca}`)
  await caso('Sem a palavra', `3 peelings ${marca}`, `Pacote 3 peelings ${marca}`)
  // "Pacotão" não é a palavra: ganha "Pacote " na frente.
  await caso('Outra palavra', `Pacotão verão ${marca}`, `Pacote Pacotão verão ${marca}`)
  await b.from('crm_funnels').delete().eq('id', f!.id)
})

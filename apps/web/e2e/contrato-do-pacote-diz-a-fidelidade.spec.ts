import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { contratoDaResposta } from './apoio/contrato-do-pacote'
import { apagarDocumentosEmitidos } from './apoio/limpeza'

/**
 * R97 (o Heitor, 10/12: "O contrato diz o voucher e os pontos (a proposta)"): na
 * 84ª, um pacote de R$ 400,00 pago com R$ 360,00 em dinheiro, um voucher e
 * pontos gerou o contrato "Forma de pagamento: R$ 400,00 à vista, em dinheiro".
 * O contrato diz quanto entrou em cada meio, e a venda que segue o contrato
 * assinado com os mesmos pontos não pede para substituí-lo.
 */

const marca = Date.now().toString(36)
const db = () => banco()
const NOME = { contrato: `${PREFIXO} Contrato fid ${marca}`, pacote: `${PREFIXO} Pacote fid ${marca}` }

let rede: OutraRede | null = null
let slug = ''
let caixa: MembroDeTeste | null = null
let pacote = ''

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const pix = { forma: 'AVISTA', metodo: 'PIX' }
const comPontos = { pontos: 800, voucherId: null }
const vender = (p: Page, cliente: string) =>
  chamarAcao(p, 'actions/pacotes.ts', 'venderPacote', `/${slug}/pdv`, [cliente, pacote, rede!.branchId, pix, null, null, { semVendedor: true }, comPontos])

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`cfid${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  // O ponto vale R$ 0,05: 800 pontos são R$ 40,00.
  expect((await db().from('loyalty_configs').upsert({
    tenant_id: rede.tenantId, enabled: true, earn_mode: 'POR_REAL', points_per_real: 1,
    redeem_points_value: 0.05, redeem_min_points: 0, redeem_max_pct: 50,
  }, { onConflict: 'tenant_id' })).error).toBeNull()
  const { error } = await db().rpc('documento_modelo_salvar', {
    p_tenant: rede.tenantId, p_modelo: null, p_nome: NOME.contrato, p_tipo: 'CONTRATO_PACOTE', p_origem: 'EDITOR',
    p_momento: null, p_exigencia: 'AVISA',
    p_texto: '# Contrato\n\nEu, {{cliente.nome}}, contrato o {{pacote.nome}}. Forma de pagamento: {{pagamento.forma}}.\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: ['cliente.nome', 'pacote.nome', 'pagamento.forma'], p_usa_pagamento: true, p_ator: null,
  })
  expect(error, 'criar o contrato de pacote').toBeNull()
  const { data: pc, error: ePc } = await db().from('service_packages').insert({
    tenant_id: rede.tenantId, procedure_id: rede.procedureId, total_sessions: 2, name: NOME.pacote, price: 600, validity_days: 90, is_active: true,
  }).select('id').single<{ id: string }>()
  expect(ePc, 'criar o pacote').toBeNull()
  pacote = pc!.id
  expect((await db().from('service_package_items').insert({ tenant_id: rede.tenantId, package_id: pacote, procedure_id: rede.procedureId, quantity: 2, sort_order: 0 })).error).toBeNull()
  caixa = await criarMembro(`cfidc${marca}`, {
    tenant: rede.tenantId, branchId: null, rotulo: 'Caixa',
    permissoes: [{ modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'documents', nivel: 'MANAGE' }, { modulo: 'medical_records', nivel: 'VIEW' }],
  })
})

test.afterAll(async () => {
  if (rede) {
    const { data } = await db().from('issued_documents').select('id').eq('tenant_id', rede.tenantId)
    expect(await apagarDocumentosEmitidos((data ?? []).map(d => d.id as string))).toEqual([])
  }
  await caixa?.limpar()
  await rede?.limpar()
})

test('o contrato do pacote pago em parte com pontos diz o Pix e os pontos, e a venda segue o contrato sem pedir outro', async ({ browser }) => {
  const cliente = await rede!.criarCliente('Contrato com pontos')
  expect((await db().rpc('ajustar_pontos', {
    p_tenant: rede!.tenantId, p_cliente: cliente, p_unidade: rede!.branchId, p_pontos: 800, p_motivo: 'saldo do teste', p_ator: 'e2e',
  })).error, 'dar pontos').toBeNull()
  await como(browser, caixa!.estado, async p => {
    await p.goto(`/${slug}/pdv`)
    const r = await vender(p, cliente)
    const contrato = contratoDaResposta(r)
    expect(contrato, `a venda pediu o contrato: ${r.texto.slice(0, 300)}`).toBeTruthy()
    const { data } = await db().from('issued_documents').select('content_text, payment_snapshot').eq('id', contrato!).single<{ content_text: string; payment_snapshot: Record<string, unknown> }>()
    expect(data!.content_text).toMatch(/Forma de pagamento: R\$\s600,00 à vista: R\$\s560,00 no Pix e R\$\s40,00 em pontos\./)
    expect(data!.payment_snapshot).toMatchObject({ forma: 'AVISTA', metodo: 'PIX', pontos: 40 })

    // Dispensado com o motivo, a mesma venda (os mesmos pontos) fecha e adota o contrato: nada a substituir.
    expect((await chamarAcao(p, 'actions/documentos.ts', 'dispensarDocumento', `/${slug}/clients/${cliente}`, [contrato, 'A cliente leva para ler em casa'])).status).toBe(200)
    const venda = await vender(p, cliente)
    expect(venda.texto).not.toContain('confirmarSubstituirContrato')
    const vendido = /"clientPackageId":"([0-9a-f-]{36})"/.exec(venda.texto)?.[1] ?? ''
    expect(vendido, `vendeu: ${venda.texto.slice(0, 300)}`).not.toBe('')
    const { data: tx } = await db().from('financial_transactions').select('amount, loyalty_discount').eq('client_package_id', vendido)
    expect((tx ?? []).map(t => [Number(t.amount), Number(t.loyalty_discount)]), 'R$ 560 no Pix e R$ 40 em pontos, como o contrato diz').toEqual([[560, 40]])
  })
})

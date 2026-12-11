import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * A34 da 8ª simulação (2026-11-06): não existia devolução de UMA unidade do
 * produto — era estornar a venda inteira e vender de novo, em três
 * lançamentos. Decidido pelo princípio 3: a devolução é POR LINHA, com o
 * estoque e o dinheiro proporcionais; no cartão vale o estorno inteiro
 * (r2-fin-03) — o pagamento todo volta e o que fica é lançado de novo, na
 * forma que quem devolve escolher — a "Forma do pagamento do usado" nasce
 * vazia (item 13 da auditoria das regras, 2026-11-18, decisão do Claude pelo
 * princípio 4; substitui a A41 da 8ª, que a trazia preenchida).
 *
 * Numa rede [e2e] própria.
 */

test.describe.configure({ mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
const n = (v: unknown) => Number(v)
let rede: OutraRede | null = null
let caixa: MembroDeTeste | null = null
let slug = ''
let cliente = ''
let serum = ''
let protetor = ''
let vendaPix = ''
const nomeSerum = `${PREFIXO} Sérum dev ${marca}`
const nomeProtetor = `${PREFIXO} Protetor dev ${marca}`

async function como<T>(browser: Browser, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: caixa!.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
async function produto(nome: string, preco: number) {
  const p = await db().from('products').insert({ tenant_id: rede!.tenantId, name: nome, unit: 'un', uso: 'REVENDA', sale_price: preco })
    .select('id').single<{ id: string }>()
  expect(p.error).toBeNull()
  expect((await db().rpc('estoque_entrada', {
    p_produto: p.data!.id, p_unidade: rede!.branchId, p_quantidade: 5, p_custo: 40, p_observacao: 'e2e', p_lote: null, p_validade: null, p_autor: 'e2e',
  })).error).toBeNull()
  return p.data!.id
}
const saldo = async (id: string) => n((await db().from('branch_product_stock').select('current_stock')
  .eq('product_id', id).eq('branch_id', rede!.branchId).single()).data!.current_stock)

async function vender(p: Page, itens: { produtoId: string; quantidade: number }[], pagamento: Record<string, unknown>) {
  const rota = `/${slug}/clients/${cliente}`
  await p.goto(rota)
  const r = await chamarAcao(p, 'actions/produtos.ts', 'venderProduto', `/${slug}/pdv`,
    [cliente, itens, rede!.branchId, null, pagamento, null, null, { vendedorId: caixa!.userId }])
  expect(r.texto, 'vender').toContain('"vendaId"')
  const { data } = await db().from('product_sales').select('id').eq('tenant_id', rede!.tenantId)
    .order('created_at', { ascending: false }).limit(1).single<{ id: string }>()
  return data!.id
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  rede = await criarOutraRede(`vdp${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  cliente = await rede.criarCliente('Devolve')
  serum = await produto(nomeSerum, 100)
  protetor = await produto(nomeProtetor, 90)
  expect((await db().from('commission_configs').upsert({ tenant_id: rede.tenantId, modo: 'INTEGRAL', produto_pct: 10 }, { onConflict: 'tenant_id' })).error).toBeNull()
  caixa = await criarMembro(`vdp${marca}`, {
    tenant: rede.tenantId, rotulo: 'Caixa',
    permissoes: [{ modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }],
  })
})

test.afterAll(async () => {
  await caixa?.limpar()
  await rede?.limpar()
})

test('A34: devolver 1 de 2 séruns pagos no Pix — o estoque volta 1, o Pix fica com o resto e o estorno parcial leva R$ 100', async ({ browser }) => {
  test.setTimeout(120_000)
  await como(browser, async p => {
    vendaPix = await vender(p, [{ produtoId: serum, quantidade: 2 }, { produtoId: protetor, quantidade: 1 }], { forma: 'AVISTA', metodo: 'PIX' })
    expect(await saldo(serum)).toBe(3)

    await p.goto(`/${slug}/financeiro?aba=movimentacoes`)
    const linha = p.locator('tr', { hasText: `2× ${nomeSerum}` }).first()
    await linha.getByTitle('Estornar').click()
    const janela = p.getByRole('dialog', { name: 'Estornar esta venda de produto?' })
    await janela.getByRole('button', { name: 'Devolver só parte da venda' }).click()

    const parte = p.getByRole('dialog', { name: 'Devolver parte da venda' })
    await expect(parte.locator('[data-devolver-parte]')).toBeVisible()
    await parte.getByLabel(`Quantas de ${nomeSerum} voltam`).selectOption('1')
    await parte.getByRole('radio', { name: /Sim, voltou ao estoque/ }).check()
    // A conta do banco: 1 sérum de R$ 100 volta; a venda passa a valer R$ 190.
    await expect(parte.locator('[data-a-devolver]')).toContainText('R$ 100,00')
    await expect(parte.locator('[data-conta-da-devolucao]')).toContainText('R$ 190,00')
    await parte.getByRole('radio', { name: /^Estorno/ }).first().check()
    await parte.getByRole('radio', { name: /Estorno parcial/ }).check()
    await parte.getByLabel('Motivo da devolução *').fill('A cliente devolveu um sérum lacrado')
    await parte.getByRole('button', { name: 'Devolver', exact: true }).click()
    await expect(parte).toBeHidden({ timeout: 20_000 })
  })

  expect(await saldo(serum), 'voltou 1 sérum').toBe(4)
  expect(await saldo(protetor), 'o protetor não se mexeu').toBe(4)
  const { data: txs } = await db().from('financial_transactions').select('type, category, amount, notes, payment_method, description')
    .eq('branch_id', rede!.branchId).order('created_at')
  const pix = (txs ?? []).find(t => t.type === 'INCOME' && t.category === 'Venda de produto')
  expect(n(pix!.amount), 'o Pix fica com o que a venda vale').toBe(190)
  expect(pix!.notes).not.toBe('Estornada')
  const parcial = (txs ?? []).find(t => t.category === 'Estorno')
  expect(n(parcial!.amount)).toBe(100)
  expect(parcial!.payment_method).toBe('PIX')
  const { data: venda } = await db().from('product_sales').select('estornada_em, valor_devolvido, custo_devolvido, unidades_devolvidas').eq('id', vendaPix).single()
  expect(venda!.estornada_em, 'a venda continua viva').toBeNull()
  expect(n(venda!.valor_devolvido)).toBe(100)
  expect(n(venda!.custo_devolvido)).toBe(40)
  expect(n(venda!.unidades_devolvidas)).toBe(1)
  // As Vendas e a comissão seguem o que a venda vale agora.
  const { data: vs } = await db().rpc('metrics_vendas', {
    p_tenant: rede!.tenantId, p_branch_ids: null, p_from: new Date(Date.now() - 86_400_000).toISOString(), p_to: new Date(Date.now() + 86_400_000).toISOString(),
  })
  const v = (vs as { id: string; valor: number; quantidade: number }[]).find(x => x.id === vendaPix)
  expect(n(v!.valor)).toBe(190)
  expect(n(v!.quantidade)).toBe(2)
  const { data: linhas } = await db().from('commission_lines').select('id').eq('product_sale_id', vendaPix)
  const { data: extrato } = await db().from('commissions').select('amount').in('line_id', (linhas ?? []).map(l => l.id))
  expect((extrato ?? []).reduce((s, e) => s + n(e.amount), 0), '10% de R$ 190').toBeCloseTo(19, 2)
})

// D9 da 29ª simulação (PR-08: "passa a valer o vendido menos o devolvido … em
// tudo o que a usa"): a comanda da venda seguia com o Total de R$ 290 e a lista
// do PDV também. Agora vale R$ 190, e o devolvido tem a linha dele.
test('D9: a comanda da venda devolvida em parte vale o vendido menos o devolvido, na lista e na tela do PDV', async ({ browser }) => {
  test.setTimeout(90_000)
  const { data: comanda } = await db().from('comandas').select('id').eq('product_sale_id', vendaPix).single<{ id: string }>()
  const { data: lidas, error } = await db().rpc('pdv_comandas', {
    p_tenant: rede!.tenantId, p_branch: rede!.branchId, p_situacao: 'TODAS',
    p_de: new Date(Date.now() - 86_400_000).toISOString(), p_ate: new Date(Date.now() + 86_400_000).toISOString(),
  })
  expect(error).toBeNull()
  const c = (lidas as { id: string; valor: number }[]).find(x => x.id === comanda!.id)
  expect(n(c!.valor), 'a comanda vale R$ 290 − R$ 100').toBe(190)
  await como(browser, async p => {
    await p.goto(`/${slug}/pdv?ver=TODAS&comanda=${comanda!.id}`)
    const aberta = p.locator('[data-comanda-aberta]')
    await expect(aberta.locator('[data-devolvido-da-venda]')).toContainText(`Devolvido: 1× ${nomeSerum}`)
    await expect(aberta.locator('[data-devolvido-da-venda]')).toContainText(/−R\$\s100,00/)
    await expect(aberta.locator('[data-total-da-comanda]')).toContainText(/R\$\s190,00/)
  })
})

// D10 da 47ª (PR-08: a venda devolvida em parte "passa a valer o vendido menos o
// devolvido … em tudo o que a usa"; VE-07): as Vendas já davam o valor e as
// unidades de agora, e a descrição seguia a de antes ("2× Sérum + 1× Protetor").
// A gravada não muda (o retrato do vendido); as Vendas e a janela de devolver
// dizem o que ficou. A comanda segue com o vendido e o devolvido à parte (D9).
test('D10: depois da devolução de parte, as Vendas e a janela de devolver descrevem o que ficou', async ({ browser }) => {
  test.setTimeout(90_000)
  const { data: vs, error } = await db().rpc('metrics_vendas', {
    p_tenant: rede!.tenantId, p_branch_ids: null, p_from: new Date(Date.now() - 86_400_000).toISOString(), p_to: new Date(Date.now() + 86_400_000).toISOString(),
  })
  expect(error).toBeNull()
  const v = (vs as { id: string; descricao: string }[]).find(x => x.id === vendaPix)
  expect(v!.descricao).toBe(`1× ${nomeSerum} + 1× ${nomeProtetor}`)
  const { data: gravada } = await db().from('product_sales').select('descricao').eq('id', vendaPix).single<{ descricao: string }>()
  expect(gravada!.descricao, 'a gravada é o retrato do vendido').toBe(`2× ${nomeSerum} + 1× ${nomeProtetor}`)

  await como(browser, async p => {
    await p.goto(`/${slug}/financeiro?aba=movimentacoes`)
    const linha = p.locator('tr', { hasText: `2× ${nomeSerum}` }).filter({ hasNotText: /Estorno parcial/ }).filter({ has: p.getByTitle('Estornar') }).first()
    await linha.getByTitle('Estornar').click()
    await p.getByRole('dialog', { name: 'Estornar esta venda de produto?' }).getByRole('button', { name: 'Devolver só parte da venda' }).click()
    const parte = p.getByRole('dialog', { name: 'Devolver parte da venda' })
    await expect(parte.getByText(`1× ${nomeSerum} + 1× ${nomeProtetor}`, { exact: true })).toBeVisible()
  })
})

test('A34 + forma do usado vazia: no cartão, o pagamento volta inteiro e o que fica é lançado de novo na forma que quem devolve escolhe', async ({ browser }) => {
  test.setTimeout(120_000)
  let venda = ''
  await como(browser, async p => {
    venda = await vender(p, [{ produtoId: serum, quantidade: 2 }], { forma: 'AVISTA', metodo: 'CREDIT_CARD', vezes: 3 })
    await p.goto(`/${slug}/financeiro?aba=movimentacoes`)
    const linha = p.locator('tr', { hasText: `2× ${nomeSerum}` }).filter({ hasText: /Crédito 3x/ }).first()
    await linha.getByTitle('Estornar').click()
    await p.getByRole('dialog', { name: 'Estornar esta venda de produto?' }).getByRole('button', { name: 'Devolver só parte da venda' }).click()
    const parte = p.getByRole('dialog', { name: 'Devolver parte da venda' })
    await parte.getByLabel(`Quantas de ${nomeSerum} voltam`).selectOption('1')
    await parte.getByRole('radio', { name: /Não voltou/ }).check()
    await parte.getByRole('radio', { name: /^Estorno/ }).first().check()
    // No cartão, o inteiro vem escolhido — e a forma do que fica, VAZIA: o
    // sistema não chuta como a cliente paga (item 13 da auditoria).
    await expect(parte.getByRole('radio', { name: /Estornar o pagamento inteiro/ })).toBeChecked()
    await expect(parte.getByLabel('Forma do pagamento do usado')).toHaveValue('')
    await parte.getByLabel('Motivo da devolução *').fill('Um veio aberto')
    await expect(parte.getByRole('button', { name: 'Devolver', exact: true }), 'sem a forma do usado, não devolve').toBeDisabled()
    await parte.getByLabel('Forma do pagamento do usado').selectOption('CREDIT_CARD')
    await parte.getByLabel('Vezes no cartão').selectOption('3')
    await parte.getByRole('button', { name: 'Devolver', exact: true }).click()
    await expect(parte).toBeHidden({ timeout: 20_000 })
  })
  const { data: txs } = await db().from('financial_transactions').select('amount, notes, payment_method, cartao_vezes, category, is_paid')
    .eq('product_sale_id', venda).order('created_at')
  const vivos = (txs ?? []).filter(t => t.notes !== 'Estornada' && t.category !== 'Estorno')
  expect(vivos.map(t => [n(t.amount), t.payment_method, t.cartao_vezes])).toEqual([[100, 'CREDIT_CARD', 3]])
  expect((txs ?? []).some(t => t.notes === 'Estornada' && n(t.amount) === 200), 'o pagamento inteiro estornado').toBe(true)
  // Não voltou: o estoque fica, e o sérum devolvido entra nas perdas.
  expect(await saldo(serum)).toBe(2)
  const { data: perdas } = await db().rpc('metrics_perdas', {
    p_tenant: rede!.tenantId, p_branch_ids: null, p_from: new Date(Date.now() - 86_400_000).toISOString(), p_to: new Date(Date.now() + 86_400_000).toISOString(),
  })
  const linha = (perdas as { motivo: string; product_id: string | null; custo: number }[]).find(x => x.motivo === 'VENDA_ESTORNADA' && x.product_id === serum)
  expect(n(linha!.custo)).toBe(40)
})

test('A34: o estorno da venda inteira depois de uma devolução em parte devolve só o que ainda estava com a cliente', async ({ browser }) => {
  const { data: tx } = await db().from('financial_transactions').select('id')
    .eq('product_sale_id', vendaPix).eq('type', 'INCOME').neq('category', 'Estorno').single<{ id: string }>()
  await como(browser, async p => {
    await p.goto(`/${slug}/financeiro`)
    const r = await chamarAcao(p, 'actions/financial.ts', 'reverseTransaction', `/${slug}/financeiro`, [tx!.id, slug, 'Devolveu o resto', true])
    expect(r.texto).toContain('"success":true')
  })
  expect(await saldo(serum), 'volta só o sérum que ficou com ela (o já devolvido não volta de novo)').toBe(3)
  expect(await saldo(protetor)).toBe(5)
})

// ES-02 (fidelidade: a janela do estorno diz os pontos que saem e o saldo de antes e de depois). D7 da 42ª:
// a devolução de parte dizia só "e os pontos dele saem do saldo". Com a venda de produto pontuando (1 por
// real), 2 séruns no Pix dão 200; devolver 1 no estorno parcial tira 100.
test('ES-02: devolver parte da venda diz os pontos que saem e o saldo de antes e de depois', async ({ browser }) => {
  test.setTimeout(120_000)
  expect((await db().from('loyalty_configs').upsert({
    tenant_id: rede!.tenantId, enabled: true, earn_mode: 'POR_REAL', points_per_real: 1, pontua_venda_de_produto: true,
  }, { onConflict: 'tenant_id' })).error).toBeNull()
  await como(browser, async p => {
    const venda = await vender(p, [{ produtoId: serum, quantidade: 2 }], { forma: 'AVISTA', metodo: 'PIX' })
    const { data: saldoAntes } = await db().rpc('saldo_de_pontos', { p_cliente: cliente })
    expect(Number(saldoAntes), 'a venda de R$ 200 deu 200 pontos').toBe(200)
    const { data: item } = await db().from('product_sale_items').select('id').eq('sale_id', venda).single<{ id: string }>()
    const r = await chamarAcao(p, 'actions/devolucao-de-produto.ts', 'previaDaDevolucao', `/${slug}/financeiro`,
      [venda, [{ item: item!.id, quantidade: 1 }]])
    // Um pagamento só, pego em parte: o estorno parcial tira 100; o inteiro tira os 200 e o que fica (R$ 100) dá 100.
    expect(r.texto).toMatch(/"PARCIAL":"Saem 100 pontos de [^"]+: o saldo dela vai de 200 a 100 pontos\."/)
    expect(r.texto).toMatch(/"INTEIRO":"Saem 200 pontos de [^"]+, e o que fica, lançado de novo, dá 100 pontos: o saldo dela vai de 200 a 100 pontos\."/)
  })
})

// PR-08 ("o estorno da venda, que devolve só o que restou"; Conferência 1, 10/12): 2 Protetor + 1 Sérum, R$ 280
// no Pix; 1 Protetor volta em estorno parcial (R$ 90) e 1 Sérum em crédito interno (R$ 100, o pagamento fica).
// O estorno da venda dizia e gravava R$ 190 no Pix — a cliente recebia R$ 380 contra R$ 280. Volta só o Protetor
// que restou (R$ 90); o pagamento fica com os R$ 100 que viraram crédito.
test('PR-08: o estorno da venda depois de uma devolução em crédito interno devolve só o que restou', async ({ browser }) => {
  test.setTimeout(120_000)
  await como(browser, async p => {
    const venda = await vender(p, [{ produtoId: protetor, quantidade: 2 }, { produtoId: serum, quantidade: 1 }], { forma: 'AVISTA', metodo: 'PIX' })
    const { data: itens } = await db().from('product_sale_items').select('id, product_id').eq('sale_id', venda)
    const item = (produtoId: string) => (itens ?? []).find(i => i.product_id === produtoId)!.id as string
    await p.goto(`/${slug}/financeiro`)
    const devolver = async (produtoId: string, destino: 'ESTORNO' | 'CREDITO', esperado: number) => {
      const r = await chamarAcao(p, 'actions/devolucao-de-produto.ts', 'devolverParteDaVenda', `/${slug}/financeiro`, [venda, {
        itens: [{ item: item(produtoId), quantidade: 1 }], voltou: true, motivo: 'PR-08', destino, esperado,
        estorno: destino === 'ESTORNO' ? 'PARCIAL' : null,
      }])
      expect(r.texto, `devolver em ${destino}`).toContain(`"devolver":${esperado}`)
    }
    await devolver(protetor, 'ESTORNO', 90)
    await devolver(serum, 'CREDITO', 100)

    const { data: tx } = await db().from('financial_transactions').select('id')
      .eq('product_sale_id', venda).eq('type', 'INCOME').neq('category', 'Estorno').single<{ id: string }>()
    const janela = await chamarAcao(p, 'actions/financial.ts', 'vendaDoEstorno', `/${slug}/financeiro`, [tx!.id])
    expect(janela.texto.replace(/[\u00a0\u202f]/g, ' '), 'a janela diz o que restou').toContain('A venda inteira: R$ 90,00 (Pix R$ 90,00).')
    const r = await chamarAcao(p, 'actions/financial.ts', 'reverseTransaction', `/${slug}/financeiro`, [tx!.id, slug, 'Devolveu o resto', true])
    expect(r.texto).toContain('"success":true')

    const { data: txs } = await db().from('financial_transactions').select('type, category, amount, notes, payment_method')
      .eq('branch_id', rede!.branchId).or(`product_sale_id.eq.${venda},estorno_de.eq.${tx!.id}`)
    const estornos = (txs ?? []).filter(t => t.category === 'Estorno').reduce((s, t) => s + n(t.amount), 0)
    expect(estornos, 'no Pix voltaram R$ 90 + R$ 90, nunca mais que o pago').toBe(180)
    const pix = (txs ?? []).find(t => t.type === 'INCOME' && t.category !== 'Estorno')
    expect(n(pix!.amount), 'o pagamento fica com o que virou crédito').toBe(100)
    expect(pix!.notes).not.toBe('Estornada')
    const { data: venda2 } = await db().from('product_sales').select('estornada_em').eq('id', venda).single()
    expect(venda2!.estornada_em, 'a venda foi estornada').not.toBeNull()
  })
})

// R102 (o Heitor, 10/12: "A janela pede a forma do que fica (a proposta)"): o mesmo caso da PR-08 com a venda no
// CARTÃO. 1 Máscara (R$ 90) + 1 Sérum (R$ 100), R$ 190 no crédito; o Sérum volta em crédito interno (R$ 100, o
// pagamento fica). O estorno da venda pega o cartão em parte, e o cartão não se estorna em parte (EX-06): a função
// recusava e a venda ficava sem estorno. Agora a janela pede a forma do que fica, o cartão volta inteiro e os R$ 100
// entram de novo, pagos, na forma escolhida.
test('R102: o estorno da venda no cartão, depois de uma devolução em crédito interno, pede a forma do que fica e a lança de novo', async ({ browser }) => {
  test.setTimeout(120_000)
  const nomeMascara = `${PREFIXO} Máscara dev ${marca}`
  const mascara = await produto(nomeMascara, 90)
  await como(browser, async p => {
    const venda = await vender(p, [{ produtoId: mascara, quantidade: 1 }, { produtoId: serum, quantidade: 1 }], { forma: 'AVISTA', metodo: 'CREDIT_CARD', vezes: 1 })
    const { data: itens } = await db().from('product_sale_items').select('id, product_id').eq('sale_id', venda)
    const itemSerum = (itens ?? []).find(i => i.product_id === serum)!.id as string
    await p.goto(`/${slug}/financeiro`)
    const dev = await chamarAcao(p, 'actions/devolucao-de-produto.ts', 'devolverParteDaVenda', `/${slug}/financeiro`, [venda, {
      itens: [{ item: itemSerum, quantidade: 1 }], voltou: true, motivo: 'R102', destino: 'CREDITO', esperado: 100, estorno: null,
    }])
    expect(dev.texto, 'o Sérum volta em crédito interno').toContain('"devolver":100')

    const { data: cartao } = await db().from('financial_transactions').select('id')
      .eq('product_sale_id', venda).eq('type', 'INCOME').neq('category', 'Estorno').single<{ id: string }>()
    // Sem a forma do que fica, a recusa de sempre (nada se grava).
    const sem = await chamarAcao(p, 'actions/financial.ts', 'reverseTransaction', `/${slug}/financeiro`, [cartao!.id, slug, 'Sem a forma', true])
    expect(sem.texto).toContain('No cartão, o estorno é do pagamento inteiro')

    await p.goto(`/${slug}/financeiro?aba=movimentacoes`)
    await p.locator('tr', { hasText: nomeMascara }).filter({ has: p.getByTitle('Estornar') }).first().getByTitle('Estornar').click()
    const janela = p.getByRole('dialog', { name: 'Estornar esta venda de produto?' })
    await expect(janela.locator('[data-venda-do-estorno]')).toContainText(/R\$\s90,00/)
    // A escolha da devolução de parte: no cartão, só o pagamento inteiro, e a forma do que fica nasce vazia.
    await expect(janela.getByRole('radio', { name: /Estornar o pagamento inteiro/ })).toBeChecked()
    await expect(janela.getByRole('radio', { name: /Estorno parcial/ })).toBeDisabled()
    await expect(janela.getByLabel('Forma do pagamento do usado')).toHaveValue('')
    await expect(janela.locator('[data-o-que-fica]')).toContainText(/Fica pago: R\$\s100,00\./)
    await janela.getByRole('radio', { name: /Sim, voltou ao estoque/ }).check()
    await janela.getByLabel('Motivo do estorno *').fill('Devolveu a máscara')
    await expect(janela.getByRole('button', { name: 'Confirmar estorno' }), 'sem a forma do que fica, não estorna').toBeDisabled()
    await janela.getByLabel('Forma do pagamento do usado').selectOption('PIX')
    await expect(janela.locator('[data-o-que-fica]')).toContainText(/Fica pago: R\$\s100,00 \(Pix\)\./)
    await janela.getByRole('button', { name: 'Confirmar estorno' }).click()
    await expect(janela).toBeHidden({ timeout: 20_000 })

    const { data: txs } = await db().from('financial_transactions').select('id, type, category, amount, notes, payment_method, is_paid, estorno_de')
      .eq('branch_id', rede!.branchId).or(`product_sale_id.eq.${venda},estorno_de.eq.${cartao!.id}`)
    const original = (txs ?? []).find(t => t.id === cartao!.id)
    expect(original!.notes, 'o cartão volta inteiro').toBe('Estornada')
    expect(n(original!.amount), 'sem estorno parcial no cartão').toBe(190)
    const estornos = (txs ?? []).filter(t => t.category === 'Estorno')
    expect(estornos.map(t => [n(t.amount), t.payment_method])).toEqual([[190, 'CREDIT_CARD']])
    const vivos = (txs ?? []).filter(t => t.type === 'INCOME' && t.category !== 'Estorno' && t.notes !== 'Estornada')
    expect(vivos.map(t => [n(t.amount), t.payment_method, t.is_paid]), 'o que fica, lançado de novo no Pix').toEqual([[100, 'PIX', true]])
    const { data: venda2 } = await db().from('product_sales').select('estornada_em').eq('id', venda).single()
    expect(venda2!.estornada_em, 'a venda foi estornada').not.toBeNull()
  })
})

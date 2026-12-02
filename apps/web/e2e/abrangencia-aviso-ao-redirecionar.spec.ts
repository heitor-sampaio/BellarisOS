import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * J-29 (simulação): quem tem unidade fixa e abria pela URL OUTRA unidade, ou o
 * portal da rede (/admin), voltava ao dashboard da sua unidade sem nenhuma
 * palavra — parecia que o link estava quebrado. O redirecionamento continua
 * (§11: a abrangência é do membro); agora a tela diz por quê.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let membroDeA: MembroDeTeste | null = null
let slugA = ''
let unidadeB = ''
let slugB = ''

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(`ar${marca}`)
  slugA = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: b, error } = await db().from('branches')
    .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Unidade B ${marca}`, slug: `e2e-arb-${marca}` })
    .select('id, slug').single<{ id: string; slug: string }>()
  expect(error).toBeNull()
  unidadeB = b!.id; slugB = b!.slug
  membroDeA = await criarMembro(`ara${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Recepção de A',
    permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }],
  })
})

test.afterAll(async () => {
  await membroDeA?.limpar()
  if (unidadeB) await db().from('branches').delete().eq('id', unidadeB)
  await rede?.limpar()
})

// O texto mudou em 2026-11-16 (o Heitor): "Abrimos a sua" lia-se como "criamos uma unidade".
test('abrir outra unidade pela URL leva à sua, dizendo por quê', async ({ browser }) => {
  await como(browser, membroDeA!.estado, async p => {
    await p.goto(`/${slugB}/agenda`)
    await expect(p).toHaveURL(new RegExp(`/${slugA}/dashboard`))
    await expect(p.getByText('Essa unidade não está entre as suas. Você está na sua unidade.')).toBeVisible()
    // O aviso sai da URL depois de mostrado: recarregar não o repete.
    await expect(p).not.toHaveURL(/aviso=/)
  })
})

test('abrir o portal da rede sem ser da rede leva à sua unidade, dizendo por quê', async ({ browser }) => {
  await como(browser, membroDeA!.estado, async p => {
    await p.goto('/admin/dashboard')
    await expect(p).toHaveURL(new RegExp(`/${slugA}/dashboard`))
    await expect(p.getByText('O portal da rede é de quem tem “A rede inteira”. Você está na sua unidade.')).toBeVisible()
  })
})

/**
 * D1 da 63ª simulação (CLAUDE.md §6: layout e página renderizam em PARALELO).
 * A pessoa do Estoque em Gerenciar e do Financeiro em Ver, só com a unidade A,
 * pedia `/admin/financeiro/comissoes` ou `/<unidade B>/estoque`: a resposta era
 * o 307 para a unidade dela, mas o CORPO trazia o que a página tinha lido (as
 * comissões, o Financeiro e o estoque de B). A tela confere a abrangência antes
 * de ler (`portalDaRede`/`portalDaUnidade`, lib/abrangencia-do-portal.ts).
 */
test.describe('o redirect da abrangência não leva a página no corpo (D1 da 63ª)', () => {
  const produtoDeB = `${PREFIXO} Toxina só de B ${marca}`
  let soDeA: MembroDeTeste | null = null
  let daRede: MembroDeTeste | null = null
  const PERMISSOES_DO_CASO = [
    { modulo: 'stock', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'VIEW' },
  ] as const

  test.beforeAll(async () => {
    // O que só a unidade B tem: um produto com saldo nela e uma comissão nela.
    const { data: produto, error: eP } = await db().from('products')
      .insert({ tenant_id: rede!.tenantId, name: produtoDeB, unit: 'un' }).select('id').single<{ id: string }>()
    expect(eP, 'criar o produto de B').toBeNull()
    expect((await db().from('branch_product_stock')
      .insert({ product_id: produto!.id, branch_id: unidadeB, current_stock: 690, min_stock: 0 })).error, 'o saldo em B').toBeNull()
    const agora = new Date().toISOString()
    expect((await db().from('commissions').insert({
      branch_id: unidadeB, professional_id: rede!.professionalId, amount: 4321.87, type: 'FIXED_AMOUNT', rule_value: 4321.87,
      status: 'OPEN', period_ref: agora.slice(0, 7), released_at: agora,
    })).error, 'a comissão de B').toBeNull()

    soDeA = await criarMembro(`ard1a${marca}`, {
      tenant: rede!.tenantId, branchId: rede!.branchId, rotulo: 'Estoque de A', permissoes: [...PERMISSOES_DO_CASO],
    })
    // O controle: as mesmas permissões, com "A rede inteira" — o dado de B aparece nas telas.
    daRede = await criarMembro(`ard1r${marca}`, {
      tenant: rede!.tenantId, rotulo: 'Estoque da rede', permissoes: [...PERMISSOES_DO_CASO],
    })
  })

  test.afterAll(async () => {
    await soDeA?.limpar()
    await daRede?.limpar()
  })

  test('quem só tem a unidade A recebe o redirect sem o dado de B no corpo', async ({ browser }) => {
    const nomeDeB = `${PREFIXO} Unidade B ${marca}`
    await como(browser, soDeA!.estado, async p => {
      for (const tela of ['/admin/financeiro/comissoes', '/admin/financeiro', '/admin/estoque', `/${slugB}/estoque`]) {
        const r = await p.request.get(tela, { maxRedirects: 0 })
        expect(r.status(), `${tela} redireciona`).toBe(307)
        expect(r.headers()['location'] ?? '', `${tela} leva à unidade A`).toContain(`/${slugA}/dashboard`)
        const corpo = await r.text()
        for (const dado of [produtoDeB, nomeDeB, '4.321,87', '4321.87']) {
          expect(corpo.includes(dado), `${tela}: o corpo do redirect traz "${dado}"`).toBe(false)
        }
      }
    })
    // O controle: com "A rede inteira", as mesmas telas abrem e mostram o que é de B.
    await como(browser, daRede!.estado, async p => {
      const comissoes = await p.request.get('/admin/financeiro/comissoes', { maxRedirects: 0 })
      expect(comissoes.status()).toBe(200)
      const telaDasComissoes = await comissoes.text()
      expect(telaDasComissoes).toContain(nomeDeB)
      // A comissão plantada em B aparece aqui: sem isto, o "não contém" de cima não provaria nada.
      expect(telaDasComissoes.includes('4.321,87') || telaDasComissoes.includes('4321.87')).toBe(true)
      const estoque = await p.request.get(`/${slugB}/estoque`, { maxRedirects: 0 })
      expect(estoque.status()).toBe(200)
      expect(await estoque.text()).toContain(produtoDeB)
    })
  })
})

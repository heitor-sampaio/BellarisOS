import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * Textos e estados vazios da configuração (A4, A5, A7, A8, A9 da simulação de
 * 2026-10-27): o catálogo vazio da unidade explica onde se cadastra (ou a quem
 * pedir); "Insumos" sem produto leva ao Estoque; salvar a ficha de
 * pré-atendimento confirma; a unidade não é mandada à aba Assinatura (que só
 * existe na rede); o texto do funil diz que o formulário cria um funil NOVO.
 */
const marca = Date.now().toString(36)
let A: OutraRede
let gerente: MembroDeTeste
let daUnidade: MembroDeTeste
let dona: MembroDeTeste

test.beforeAll(async () => {
  A = await criarOutraRede(`txt${marca}`)
  // o catálogo da rede nasce vazio
  await banco().from('procedures').delete().eq('id', A.procedureId)
  gerente = await criarMembro(`txg${marca}`, {
    tenant: A.tenantId, rotulo: 'Gerente da rede',
    permissoes: [
      { modulo: 'procedures', nivel: 'MANAGE' }, { modulo: 'settings', nivel: 'MANAGE' },
      { modulo: 'forms', nivel: 'MANAGE' }, { modulo: 'crm', nivel: 'MANAGE' }, { modulo: 'stock', nivel: 'MANAGE' },
    ],
  })
  daUnidade = await criarMembro(`txu${marca}`, {
    tenant: A.tenantId, branchId: A.branchId, rotulo: 'Da unidade',
    permissoes: [{ modulo: 'procedures', nivel: 'VIEW' }, { modulo: 'settings', nivel: 'MANAGE' }],
  })
  // A ficha de saúde e os funis são configuração da rede toda: só a Admin da
  // rede (o Heitor, 18/11: "Configuração da rede toda só pela conta admin").
  dona = await criarMembro(`txd${marca}`, { tenant: A.tenantId, rotulo: 'Dona', donoDaRede: true, permissoes: [] })
})

test.afterAll(async () => {
  await gerente?.limpar()
  await dona?.limpar()
  await daUnidade?.limpar()
  await A?.limpar()
})

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

// Revista no PR1 (2026-11-13): quem tem Procedimentos em Gerenciar cadastra
// ali mesmo, no portal da unidade; quem só vê lê quem cadastra — pela permissão.
test('A4: catálogo vazio — quem gere vê o botão que cadastra; quem não gere lê quem cadastra', async ({ browser }) => {
  const slug = `e2e-un-txt${marca}`
  await como(browser, daUnidade, async p => {
    await p.goto(`/${slug}/procedures`)
    await expect(p.getByText('O catálogo ainda está vazio: quem cadastra é quem tem Procedimentos em Gerenciar.')).toBeVisible()
    await expect(p.getByRole('button', { name: 'Novo procedimento' })).toHaveCount(0)
  })
  await como(browser, gerente, async p => {
    await p.goto(`/${slug}/procedures`)
    await expect(p.getByRole('button', { name: 'Novo procedimento' }).first()).toBeVisible()
  })
})

test('A5: "Insumos utilizados" sem insumo leva ao cadastro no Estoque', async ({ browser }) => {
  await como(browser, gerente, async p => {
    await p.goto('/admin/procedures')
    await p.getByRole('button', { name: 'Novo procedimento' }).first().click()
    const dialogo = p.locator('dialog[open]')
    await expect(dialogo.getByText('Nenhum insumo cadastrado no estoque ainda.')).toBeVisible()
    await expect(dialogo.getByRole('link', { name: /Cadastrar insumo no Estoque/ })).toHaveAttribute('href', '/admin/estoque')
  })
})

// D13 da 51ª (CLAUDE.md §14, "Botão que a pessoa não pode usar: a tela esconde"): os atalhos do formulário levavam a
// "Você não tem acesso a esta área" quem não tem o destino. O modelo de documento é da Admin da rede; o insumo, do
// Estoque em Gerenciar.
test('D13 da 51ª: sem o Estoque nem a configuração da rede, o formulário não oferece os atalhos', async ({ browser }) => {
  const soProcedimentos = await criarMembro(`txp${marca}`, {
    tenant: A.tenantId, rotulo: 'Só procedimentos', permissoes: [{ modulo: 'procedures', nivel: 'MANAGE' }],
  })
  try {
    await como(browser, soProcedimentos, async p => {
      await p.goto('/admin/procedures')
      await p.getByRole('button', { name: 'Novo procedimento' }).first().click()
      const dialogo = p.locator('dialog[open]')
      await expect(dialogo.getByText('Nenhum insumo cadastrado no estoque ainda.')).toBeVisible()
      await expect(dialogo.getByRole('link', { name: /Cadastrar insumo no Estoque/ })).toHaveCount(0)
      await expect(dialogo.getByText('Nenhum termo cadastrado.')).toBeVisible()
      await expect(dialogo.locator('[data-criar-modelo]')).toHaveCount(0)
    })
    await como(browser, dona, async p => {
      await p.goto('/admin/procedures')
      await p.getByRole('button', { name: 'Novo procedimento' }).first().click()
      const dialogo = p.locator('dialog[open]')
      await expect(dialogo.getByRole('link', { name: /Cadastrar insumo no Estoque/ })).toHaveAttribute('href', '/admin/estoque')
      await expect(dialogo.locator('[data-criar-modelo]').first()).toHaveText('Abrir Configurações → Documentos')
    })
  } finally { await soProcedimentos.limpar() }
})

test('A7: salvar a ficha de pré-atendimento confirma', async ({ browser }) => {
  await como(browser, dona, async p => {
    await p.goto('/admin/settings?tab=fichas')
    await p.getByRole('button', { name: 'Editar perguntas' }).click()
    await p.getByRole('button', { name: 'Salvar ficha' }).click()
    await expect(p.getByRole('status').filter({ hasText: 'Ficha de saúde salva.' })).toBeVisible()
  })
})

test('em Fichas, um editor por vez, e a janela do campo volta à ficha (o salvar é um só)', async ({ browser }) => {
  await como(browser, dona, async p => {
    await p.goto('/admin/settings?tab=fichas')
    await expect(p.locator('[data-pre-atendimento]')).toBeVisible()
    await p.getByRole('button', { name: 'Nova ficha de atendimento' }).click()
    await expect(p.locator('[data-pre-atendimento]'), 'montando a ficha de atendimento, a de saúde sai').toHaveCount(0)
    await p.locator('.anamnesis-palette').getByText('Texto curto', { exact: true }).click()
    const campo = p.locator('dialog[open]')
    await expect(campo.getByRole('button', { name: 'Concluir' })).toHaveCount(0)
    await campo.getByRole('button', { name: 'Voltar à ficha' }).click()
    await expect(campo).toHaveCount(0)
    await p.getByRole('button', { name: 'Voltar às fichas de atendimento' }).click()
    await expect(p.locator('[data-pre-atendimento]')).toBeVisible()

    await p.locator('[data-pre-atendimento]').getByRole('button', { name: 'Editar perguntas' }).click()
    await expect(p.locator('[data-fichas-de-atendimento]'), 'editando a de saúde, a lista das de atendimento sai').toHaveCount(0)
  })
})

test('A8: na unidade, Geral não manda à aba Assinatura — diz que é de quem administra a rede', async ({ browser }) => {
  await como(browser, daUnidade, async p => {
    await p.goto(`/e2e-un-txt${marca}/settings?tab=general`)
    // A rede de teste tem uma unidade: a clínica não fala "rede" (F8).
    // O "quem cuida da assinatura" mora na dica do Plano (2026-11-16).
    await p.getByRole('button', { name: 'Sobre: Plano' }).hover()
    await expect(p.getByText(/A assinatura fica com quem administra a rede/)).toBeVisible()
    await expect(p.getByText(/aba Assinatura/)).toHaveCount(0)
  })
  // AS-15: a aba Assinatura é só da Admin da rede (o Heitor, 2026-11-18: "Configuração
  // da rede toda só pela conta admin"). Quem tem “A rede inteira” e não é a Admin
  // não é mandada a ela; só a Admin da rede é.
  await como(browser, gerente, async p => {
    await p.goto('/admin/settings?tab=general')
    await p.getByRole('button', { name: 'Sobre: Plano' }).hover()
    await expect(p.getByText(/A assinatura fica com quem administra a rede/)).toBeVisible()
    await expect(p.getByText(/aba Assinatura/)).toHaveCount(0)
  })
  await como(browser, dona, async p => {
    await p.goto('/admin/settings?tab=general')
    await p.getByRole('button', { name: 'Sobre: Plano' }).hover()
    await expect(p.getByText(/Veja faturas e pagamento na aba Assinatura/)).toBeVisible()
  })
})

test('A9: o texto do funil diz que o formulário cria um funil NOVO e que os existentes não mudam', async ({ browser }) => {
  await como(browser, dona, async p => {
    await p.goto('/admin/oportunidades')
    await p.getByTitle('Configurar funis').click()
    // O texto mora na dica dos FUNIS (2026-11-16).
    await p.getByRole('button', { name: 'Sobre criar um funil' }).hover()
    await expect(p.getByText(/ficam como estão/)).toBeVisible()
  })
})

import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O plano grava sozinho a cada mudança (R78, o Heitor, 02/12: "O ideal é que
 * sempre salve automaticamente a qualquer mudança, em ambos os casos, assim
 * evita que a profisisonal perca um plano só pq nao clicou em salvar."). Era
 * "Novo plano só grava ao salvar" (2026-10-21), com o "Salvar plano".
 *
 * Abrir o "Novo plano" continua sem gravar nada (o botão criava um plano VAZIO
 * na hora, e quem abria por engano deixava um "Rascunho · 0 sessões" na
 * ficha): o plano nasce na PRIMEIRA mudança (decisão do Claude, 02/12, R78).
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let profissional: MembroDeTeste | null = null
let cliente = ''

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: profissional!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const planosDaCliente = async () => (await db().from('treatment_plans').select('id').eq('client_id', cliente)).data?.length ?? 0

test.beforeAll(async () => {
  rede = await criarOutraRede(`pn${marca}`)
  profissional = await criarMembro(`pnp${marca}`, {
    tenant: rede.tenantId, rotulo: 'Profissional',
    // PT2 (2026-11-14): monta o plano quem ATENDE na unidade (o "Atende"), não o Prontuário.
    atendeEm: [rede.branchId],
    permissoes: [{ modulo: 'medical_records', nivel: 'MANAGE' }, { modulo: 'agenda', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  cliente = await rede.criarCliente('Plano')
})
test.afterAll(async () => {
  if (cliente) {
    const { data } = await db().from('treatment_plans').select('id').eq('client_id', cliente)
    const ids = (data ?? []).map(p => p.id as string)
    if (ids.length) {
      const { data: s } = await db().from('treatment_plan_sessions').select('id').in('plan_id', ids)
      const sess = (s ?? []).map(x => x.id as string)
      if (sess.length) await db().from('treatment_plan_session_procedures').delete().in('session_id', sess)
      await db().from('treatment_plan_sessions').delete().in('plan_id', ids)
      await db().from('domain_events').delete().in('entidade_id', ids)
      await db().from('treatment_plans').delete().in('id', ids)
    }
  }
  await profissional?.limpar(); await rede?.limpar()
})

test('abrir "Novo plano" e voltar não deixa plano nenhum; a primeira mudança grava sozinha', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=planejamento`)
    await p.getByRole('button', { name: 'Novo plano' }).click()
    await expect(p.getByRole('button', { name: 'Nova sessão' })).toBeVisible()
    // Não há mais o que clicar para salvar.
    await expect(p.getByRole('button', { name: 'Salvar plano' })).toHaveCount(0)
    // Aberto e sem mudança: nada no banco.
    expect(await planosDaCliente()).toBe(0)

    await p.getByRole('button', { name: 'Planos' }).click()
    await expect(p.getByText('Nenhum plano ainda')).toBeVisible()
    expect(await planosDaCliente()).toBe(0)

    await p.getByRole('button', { name: 'Novo plano' }).click()
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).click()
    await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).selectOption({ label: `${PREFIXO} Proc pn${marca}` })
    // A mudança grava sozinha: o plano nasce com a sessão, e a tela diz "Salvo".
    await expect.poll(planosDaCliente, { timeout: 15_000 }).toBe(1)
    await expect(p.locator('[data-gravacao-do-plano="salvo"]')).toBeVisible()
    // Gravado, ele vira o plano de verdade: aceitar já aparece.
    await expect(p.getByRole('button', { name: 'Aceitar plano' })).toBeVisible()

    // Mais uma mudança, e sair na hora: a gravação que esperava não se perde.
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).last().click()
    await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).last().selectOption({ label: `${PREFIXO} Proc pn${marca}` })
    await p.getByRole('button', { name: 'Planos' }).click()
    const sessoes = async () => {
      const { data } = await db().from('treatment_plans').select('id, treatment_plan_sessions(id)').eq('client_id', cliente)
      return ((data?.[0]?.treatment_plan_sessions as unknown[] | undefined) ?? []).length
    }
    await expect.poll(sessoes, { timeout: 15_000 }).toBe(2)
    expect(await planosDaCliente()).toBe(1)
  })
})

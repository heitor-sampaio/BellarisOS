import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2, etapa 4 ("Corrigir"): no
 * plano, trocar o procedimento de uma sessão já preenchida substituía o
 * anterior sem avisar. Agora a janela pergunta antes ("Trocar o
 * procedimento?", com "Voltar" e "Trocar"); a linha vazia escolhe sem
 * pergunta.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let quem: MembroDeTeste | null = null
let cliente = ''
let outro = ''
const NOME_A = () => `${PREFIXO} Proc ptp${marca}`
const NOME_B = `${PREFIXO} Peeling ptp${marca}`

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`ptp${marca}`)
  const { data, error } = await db().from('procedures')
    .insert({ tenant_id: rede.tenantId, name: NOME_B, category: 'e2e', duration_min: 30, price: 0 })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  outro = data!.id
  quem = await criarMembro(`ptpq${marca}`, {
    tenant: rede.tenantId, rotulo: 'Monta o plano', atendeEm: [rede.branchId],
    permissoes: [
      { modulo: 'atendimento', nivel: 'MANAGE' }, { modulo: 'medical_records', nivel: 'MANAGE' },
      { modulo: 'agenda', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'VIEW' },
    ],
  })
  cliente = await rede.criarCliente('Troca')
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
  if (outro) await db().from('procedures').delete().eq('id', outro)
  await quem?.limpar(); await rede?.limpar()
})

test('trocar o procedimento já escolhido de uma sessão pergunta antes; "Voltar" mantém, "Trocar" troca', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=planejamento`)
    await p.getByRole('button', { name: 'Novo plano' }).click()
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).click()
    const linha = p.locator('[data-linha-do-procedimento] select').first()
    const janela = p.getByRole('dialog', { name: 'Trocar o procedimento?' })

    // A linha vazia escolhe sem pergunta.
    await linha.selectOption({ label: NOME_A() })
    await expect(janela).toHaveCount(0)
    await expect(linha).toHaveValue(rede!.procedureId)

    // Já preenchida: pergunta, e "Voltar" deixa como estava.
    await linha.selectOption({ label: NOME_B })
    await expect(janela).toBeVisible()
    await expect(janela).toContainText(`Sai ${NOME_A()}, entra ${NOME_B}.`)
    await janela.getByRole('button', { name: 'Voltar' }).click()
    await expect(janela).toHaveCount(0)
    await expect(linha).toHaveValue(rede!.procedureId)

    // "Trocar" troca.
    await linha.selectOption({ label: NOME_B })
    await janela.getByRole('button', { name: 'Trocar', exact: true }).click()
    await expect(janela).toHaveCount(0)
    await expect(linha).toHaveValue(outro)
  })
})

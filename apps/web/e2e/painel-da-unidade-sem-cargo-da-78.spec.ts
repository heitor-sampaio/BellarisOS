import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D1 da 78ª simulação (2026-12-09), o painel (plataforma:CG-26; a D6 da 75ª: "O aviso aparece
 * para quem está sem cargo, ao lado dos números dela").
 *
 * A Iolanda (Jequitibá) e a Lucimar (Guatambu), no "Não definido", com uma unidade e marcadas
 * no "Atende", abriam o painel da UNIDADE: os números da vista pessoal vinham, o aviso de sem
 * cargo não. A correção da 75ª tinha ficado só no painel da rede.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let semCargo: MembroDeTeste
let slug = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`p78${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  semCargo = await criarMembro(`p78s${marca}`, {
    tenant: rede.tenantId, cargoDaRede: 'NAO_DEFINIDO', rotulo: 'Sem cargo', permissoes: [],
    branchId: rede.branchId, atendeEm: [rede.branchId],
  })
})

test.afterAll(async () => {
  if (semCargo) await db().from('domain_events').delete().eq('entidade_id', semCargo.userId)
  await semCargo?.limpar()
  await rede?.limpar()
})

test('D1: quem está sem cargo, com uma unidade e que atende, vê o aviso no painel da unidade', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: semCargo.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`/${slug}/dashboard`)
    await expect(p).toHaveURL(new RegExp(`/${slug}/dashboard`))
    await expect(p.locator('[data-painel-sem-acesso]')).toHaveText(
      'Você está sem cargo e ainda não tem acesso a nenhum módulo. Quem tem a Equipe em Gerenciar define o seu cargo.')
  } finally { await ctx.close() }
})

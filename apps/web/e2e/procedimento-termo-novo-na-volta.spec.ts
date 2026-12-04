import { test, expect } from '@playwright/test'
import { banco, nomeDeTeste, tenantId } from './apoio/banco'

/**
 * D3 da 69ª simulação (princípio 3, "o que a tela mostra é o que vale"): com
 * o cadastro do procedimento aberto, a Admin da rede criou o termo noutra
 * janela e voltou. O campo "Termo de consentimento" seguia dizendo "Nenhum
 * termo cadastrado." com o termo ativo na rede: a página só se relia na volta
 * à ABA, e só depois do link "Abrir Configurações → Documentos".
 *
 * Agora a página se relê em toda volta (a janela que volta a ter o foco, a aba
 * visível de novo, o primeiro clique), e o que já foi preenchido fica.
 */
const nomeDoTermo = nomeDeTeste('Termo da volta')
const nomeDoProcedimento = nomeDeTeste('Proc da volta')
let modelo: string | null = null

test.afterAll(async () => {
  if (!modelo) return
  const db = banco()
  const falhas: string[] = []
  for (const [o, r] of [
    ['eventos', await db.from('domain_events').delete().eq('entidade_id', modelo)],
    ['versões', await db.from('document_template_versions').delete().eq('template_id', modelo)],
    ['modelo',  await db.from('document_templates').delete().eq('id', modelo)],
  ] as const) if (r.error) falhas.push(`${o}: ${r.error.message}`)
  expect(falhas).toEqual([])
})

test('o termo criado noutra janela entra na lista quando a pessoa volta, sem perder o preenchido', async ({ page }) => {
  await page.goto('/admin/procedures')
  await page.getByRole('button', { name: 'Novo procedimento' }).click()
  const dialogo = page.locator('dialog[open]')
  await dialogo.locator('input[name="name"]').fill(nomeDoProcedimento)
  const termo = dialogo.locator('select[name="consent_template_id"]')
  await expect(termo.locator('option', { hasText: nomeDoTermo })).toHaveCount(0)

  // A pessoa sai para outra janela...
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const { data, error } = await banco().rpc('documento_modelo_salvar', {
    p_tenant: await tenantId(), p_modelo: null, p_nome: nomeDoTermo, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'AVISA', p_texto: '# Termo\n\nEu, **{{cliente.nome}}**, autorizo.\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: [], p_usa_pagamento: false, p_ator: null,
  })
  expect(error).toBeNull()
  modelo = (data as { id: string }).id

  // ...e volta: a janela ganha o foco de novo.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(termo.locator('option', { hasText: nomeDoTermo })).toHaveCount(1, { timeout: 15_000 })
  await expect(dialogo.locator('input[name="name"]')).toHaveValue(nomeDoProcedimento)
})

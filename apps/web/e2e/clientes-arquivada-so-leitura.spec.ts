import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * D4 da 67ª simulação (crm-inbox LG-15: a ficha arquivada "abre só para
 * leitura: o histórico, o financeiro, os documentos e o prontuário"). A ficha
 * arquivada abria com "Salvar dados", as Anotações, "Ajustar pontos" e "Trocar
 * pontos". A tela não oferece o gesto, e o servidor recusa as gravações que só
 * a ficha faz; o Reativar continua com Clientes em Gerenciar.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let recepcao: MembroDeTeste | null = null
let slug = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`aq${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  recepcao = await criarMembro(`aqr${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Recepção',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'loyalty', nivel: 'MANAGE' }],
  })
})
test.afterAll(async () => { await recepcao?.limpar(); await rede?.limpar() })

test('D4: a ficha arquivada abre só para leitura, e o Reativar segue no "Mais ações"', async ({ browser }) => {
  const id = await rede!.criarCliente('Arquivada só leitura')
  expect((await db().from('clients').update({ is_active: false, notes: 'Anotação antiga' }).eq('id', id)).error).toBeNull()
  const ctx = await browser.newContext({ storageState: recepcao!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`/${slug}/clients/${id}`)
    const topo = p.locator('.card').filter({ has: p.locator('h1') }).first()
    await expect(topo.getByText('Arquivada', { exact: true })).toBeVisible()
    // As Anotações se leem, sem campo.
    await expect(p.locator('[data-anotacoes-so-leitura]')).toContainText('Anotação antiga')
    // A aba Dados: só leitura, sem "Salvar dados".
    await p.getByRole('tab', { name: 'Dados', exact: true }).click()
    await expect(p.getByText('Só leitura')).toBeVisible()
    await expect(p.getByRole('button', { name: 'Salvar dados' })).toHaveCount(0)
    // Os pontos: sem "Ajustar pontos" nem "Trocar pontos".
    await expect(p.getByRole('button', { name: /Ajustar pontos/ })).toHaveCount(0)
    await expect(p.getByRole('button', { name: /Trocar pontos/ })).toHaveCount(0)
    // O Reativar continua.
    await p.getByRole('button', { name: 'Mais ações' }).click()
    await expect(p.getByRole('button', { name: 'Reativar cliente' })).toBeVisible()
  } finally { await ctx.close() }
})

test('D4: o servidor recusa salvar os dados e ajustar os pontos da arquivada; reativada, salva', async ({ browser }) => {
  const id = await rede!.criarCliente('Arquivada pelo id')
  expect((await db().from('clients').update({ is_active: false }).eq('id', id)).error).toBeNull()
  const ctx = await browser.newContext({ storageState: recepcao!.estado })
  try {
    const p = await ctx.newPage()
    // `clients.phone` é NOT NULL e a action grava o telefone que vem (`phone: null` apagaria): vai um válido,
    // no formato da aba Dados.
    const n8 = String(Date.now()).slice(-8)
    const fone = `(48) 9${n8.slice(0, 4)}-${n8.slice(4)}`
    const dados = { document: null, phone: fone, email: null, birthDate: null, zipCode: null, address: null, addressNumber: null,
      addressComplement: null, neighborhood: null, city: null, state: null, notes: 'Escrita na arquivada' }
    const r = await chamarAcao(p, 'actions/clients.ts', 'updateClientContactData', `/${slug}/clients/${id}`, [id, dados, slug])
    expect(r.texto).toContain('Esta ficha está arquivada e abre só para leitura.')
    expect((await db().from('clients').select('notes').eq('id', id).single<{ notes: string | null }>()).data!.notes).toBeNull()

    const pontos = await chamarAcao(p, 'actions/fidelidade.ts', 'ajustarPontos', `/${slug}/clients/${id}`,
      [{ clientId: id, branchId: rede!.branchId, pontos: 50, motivo: 'Teste da arquivada' }])
    // Sem a fidelidade no plano ou ligada, a recusa é outra; o que importa: nada se grava.
    expect(pontos.status).toBeLessThan(500)
    const { count } = await db().from('loyalty_transactions').select('id', { count: 'exact', head: true }).eq('client_id', id)
    expect(count ?? 0).toBe(0)

    // Reativada, a mesma gravação passa.
    expect((await db().from('clients').update({ is_active: true }).eq('id', id)).error).toBeNull()
    const ok = await chamarAcao(p, 'actions/clients.ts', 'updateClientContactData', `/${slug}/clients/${id}`, [id, dados, slug])
    // A resposta traz a página recarregada inteira: confere-se a ausência da recusa, não da palavra.
    expect(ok.texto).not.toContain('Esta ficha está arquivada e abre só para leitura.')
    await expect.poll(async () => (await db().from('clients').select('notes').eq('id', id).single<{ notes: string | null }>()).data!.notes)
      .toBe('Escrita na arquivada')
  } finally { await ctx.close() }
})

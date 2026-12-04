import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarAgendamentos } from './apoio/limpeza'
import { responderAnamnese } from './apoio/anamnese'

/**
 * A área 2 da 68ª simulação (2026-12-03), pela tela.
 *
 * D3 (PT-17: "pergunta no Finalizar … e só segue com Continuar sem pontos";
 * regressão da A8 da 67ª): o planejamento criado pelo campo da ficha, só
 * renomeado e sem ponto, abria o Finalizar só com o "Confirmar conclusão". A
 * pergunta de antes passou a ler a mesma ficha que a conclusão grava.
 *
 * D8 (CLAUDE.md §14): a chamada da conclusão que falha antes da resposta caía
 * em "Algo deu errado"; agora a janela diz o que fazer, e a segunda conclui.
 *
 * D7 (FU-04, AG-70): o "Em andamento" do painel da rede diz o relógio da
 * unidade quando não é o de Brasília; com relógios diferentes, cada linha o seu.
 */

const marca = Date.now().toString(36)
const db = () => banco()
const FICHA = `Ficha de toxina 68 ${marca}`
const NAO_RESPONDEU = 'Não deu para concluir agora. Confira a internet e tente de novo.'

let rede: OutraRede | null = null
let profissional: MembroDeTeste | null = null
let dona: MembroDeTeste | null = null
let slug = ''
let fichaId = ''
let outraUnidade = ''
const clientes: string[] = []

test.describe.configure({ mode: 'serial', timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`ap68${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  // O relógio da unidade do D7 vai ao banco ANTES de qualquer página: o fuso das unidades é lido com cache
  // (`fusosDaRede`, 600 s, tag `branches:<rede>`), que só `updateBranch` expira. Mudado pelo banco no meio do
  // arquivo, o cabeçalho seguia em Brasília (o cache dos casos de antes) e o bloco, lido na hora, em Campo Grande.
  expect((await db().from('branches').update({ fuso: 'America/Campo_Grande' }).eq('id', rede.branchId)).error).toBeNull()
  const { data: ficha, error } = await db().from('forms').insert({
    tenant_id: rede.tenantId, name: FICHA, is_active: true, tipo: 'PROCEDIMENTO',
    schema: { rows: [
      { id: 'r1', fields: [{ id: 'regiao', type: 'text', label: 'Região tratada' }] },
      { id: 'r2', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis', options: ['Toxina botulínica'] }] },
    ] },
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  fichaId = ficha!.id
  expect((await db().from('procedures').update({ name: `[e2e] Toxina 68 ${marca}`, form_id: fichaId, price: 0 })
    .eq('id', rede.procedureId)).error).toBeNull()
  profissional = await criarMembro(`ap68p${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Atende',
    permissoes: [
      { modulo: 'agenda', nivel: 'MANAGE' },
      { modulo: 'atendimento', nivel: 'MANAGE' },
      { modulo: 'clients', nivel: 'VIEW' },
      { modulo: 'medical_records', nivel: 'MANAGE' },
    ],
  })
  expect((await db().from('users').update({ provides_services: true }).eq('id', profissional.userId)).error).toBeNull()
  dona = await criarMembro(`ap68d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
})

test.afterAll(async () => {
  if (!rede) return
  if (clientes.length) await db().from('injectable_applications').delete().in('client_id', clientes)
  await db().from('injectable_maps').delete().eq('tenant_id', rede.tenantId)
  const unidades = [rede.branchId, ...(outraUnidade ? [outraUnidade] : [])]
  const { data: ags } = await db().from('appointments').select('id').in('branch_id', unidades)
  const falhas = await apagarAgendamentos((ags ?? []).map(a => a.id as string))
  expect(falhas, 'a limpeza tem de apagar tudo').toEqual([])
  await db().from('procedures').update({ form_id: null }).eq('id', rede.procedureId)
  if (fichaId) await db().from('forms').delete().eq('id', fichaId)
  if (outraUnidade) await db().from('branches').delete().eq('id', outraUnidade)
  await dona?.limpar()
  await profissional?.limpar()
  await rede.limpar()
})

async function cliente(rotulo: string): Promise<string> {
  const id = await rede!.criarCliente(rotulo)
  clientes.push(id)
  await responderAnamnese(id, rede!.tenantId)
  return id
}

async function atendimentoEmCurso(clientId: string, branchId = rede!.branchId): Promise<string> {
  const { data, error } = await db().from('appointments').insert({
    branch_id: branchId, client_id: clientId, procedure_id: rede!.procedureId, professional_id: profissional!.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 60, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 25 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}

async function como(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const situacao = async (id: string) => (await db().from('appointments').select('status').eq('id', id).single()).data?.status

/** O caminho do relatório: criar o planejamento pelo campo, renomear, não pôr ponto. */
async function planejamentoNovoRenomeado(p: Page, nome: string) {
  const campo = p.locator('[data-campo="mapa"]')
  await expect(campo.getByText('Nenhum planejamento de injetáveis ainda.')).toBeVisible()
  await campo.getByRole('button', { name: 'Novo planejamento' }).click()
  await campo.locator('span:has(> h3) > button').click()
  const entrada = campo.locator('input.field').first()
  await entrada.fill(nome)
  await campo.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(campo.getByRole('heading', { name: nome })).toBeVisible()
}

test('D3 da 68ª: o planejamento criado, renomeado e sem ponto pergunta ao abrir o Finalizar', async ({ browser }) => {
  const c = await cliente('D3 sem salvar')
  const id = await atendimentoEmCurso(c)
  const NOME = `[e2e] Rugas da testa ${marca}`
  await como(browser, profissional!.estado, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    await planejamentoNovoRenomeado(p, NOME)
    await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
    await expect(p.locator('[data-planejamento-vazio]')).toContainText(`O planejamento "${NOME}" não tem nenhum ponto. Continuar?`)
    // PT-17: só segue com "Continuar sem pontos". O "Confirmar conclusão" pergunta de novo e não conclui.
    await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
    await expect(p.locator('[data-planejamento-vazio]')).toContainText(`O planejamento "${NOME}" não tem nenhum ponto. Continuar?`)
    expect(await situacao(id)).toBe('IN_PROGRESS')
    await p.getByRole('button', { name: 'Continuar sem pontos' }).click()
    await expect.poll(() => situacao(id)).toBe('COMPLETED')
  })
})

test('D3 da 68ª: com a ficha salva antes, o Finalizar também pergunta ao abrir', async ({ browser }) => {
  const c = await cliente('D3 com a ficha salva')
  const id = await atendimentoEmCurso(c)
  const NOME = `[e2e] Glabela ${marca}`
  await como(browser, profissional!.estado, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    await planejamentoNovoRenomeado(p, NOME)
    await p.getByRole('button', { name: 'Salvar ficha' }).click()
    await expect(p.getByText('Salvo', { exact: true })).toBeVisible()
    await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
    await expect(p.locator('[data-planejamento-vazio]')).toContainText(`O planejamento "${NOME}" não tem nenhum ponto. Continuar?`)
    await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
    await expect(p.locator('[data-planejamento-vazio]')).toContainText(`O planejamento "${NOME}" não tem nenhum ponto. Continuar?`)
  })
  expect(await situacao(id)).toBe('IN_PROGRESS')
  // Sai do "Em andamento", que a D7 conta.
  expect((await db().from('appointments').update({ status: 'CANCELLED' }).eq('id', id)).error).toBeNull()
})

test('D8 da 68ª: a conclusão que não chega ao servidor diz o que fazer, e a segunda conclui', async ({ browser }) => {
  const c = await cliente('D8')
  const id = await atendimentoEmCurso(c)
  await como(browser, profissional!.estado, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
    const confirmar = p.getByRole('button', { name: 'Confirmar conclusão' })
    await expect(confirmar).toBeVisible()
    // A primeira chamada da CONCLUSÃO cai no caminho (a conexão que some). Ao abrir, a
    // janela chama outras actions (a dose do mapa, a pergunta do planejamento), em
    // text/plain; a conclusão é o formulário, em multipart/form-data. Sem esse filtro
    // o spec derrubava uma das leituras, e a conclusão passava (completa de 04/12).
    let derrubou = false
    await p.route(`**/${slug}/agenda/${id}`, async rota => {
      const pedido = rota.request()
      if (!derrubou && pedido.method() === 'POST' && pedido.headers()['next-action']
        && (pedido.headers()['content-type'] ?? '').startsWith('multipart/form-data')) {
        derrubou = true
        await rota.abort('internetdisconnected')
        return
      }
      await rota.continue()
    })
    await confirmar.click()
    await expect(p.getByText(NAO_RESPONDEU)).toBeVisible()
    await expect(p.getByText('Algo deu errado')).toHaveCount(0)
    expect(await situacao(id)).toBe('IN_PROGRESS')
    await confirmar.click()
    await expect.poll(() => situacao(id)).toBe('COMPLETED')
  })
})

test('D7 da 68ª: o Em andamento diz o relógio da unidade, sem repetir o que a tela já disse', async ({ browser }) => {
  const c = await cliente('D7 Campo Grande')
  await atendimentoEmCurso(c)
  await como(browser, dona!.estado, async p => {
    await p.goto('/admin/dashboard')
    const bloco = p.locator('[data-em-andamento]')
    await expect(bloco).toBeVisible()
    await expect(bloco.locator('[data-nota-do-fuso]')).toHaveText('Horário de Campo Grande')
  })

  // No painel e na Agenda da unidade, o cabeçalho já diz o relógio: o bloco não repete.
  await como(browser, profissional!.estado, async p => {
    for (const tela of [`/${slug}/dashboard`, `/${slug}/agenda`]) {
      await p.goto(tela)
      const bloco = p.locator('[data-em-andamento]')
      await expect(bloco, tela).toBeVisible()
      // Uma nota só, a da tela (com a linha de baixo, fora do bloco).
      await expect(p.locator('[data-nota-do-fuso]', { hasText: 'Horário de Campo Grande' }), tela).toHaveCount(1)
      await expect(bloco.locator('[data-nota-do-fuso]'), tela).toHaveCount(0)
    }
  })

  // Relógios diferentes: cada linha diz o seu, também o de Brasília, sem a nota.
  const { data: b, error } = await db().from('branches')
    .insert({ tenant_id: rede!.tenantId, name: `${PREFIXO} Brasília ap68${marca}`, slug: `e2e-bsb-ap68${marca}`, fuso: 'America/Sao_Paulo' })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  outraUnidade = b!.id
  expect((await db().from('users').update({ atende_em: [rede!.branchId, outraUnidade], outras_unidades: [outraUnidade] }).eq('id', profissional!.userId)).error).toBeNull()
  const c2 = await cliente('D7 Brasília')
  await atendimentoEmCurso(c2, outraUnidade)
  await como(browser, dona!.estado, async p => {
    await p.goto('/admin/dashboard')
    const bloco = p.locator('[data-em-andamento]')
    await expect(bloco.locator('[data-em-andamento-item]')).toHaveCount(2)
    await expect(bloco.locator('[data-nota-do-fuso]')).toHaveCount(0)
    await expect(bloco.locator('[data-em-andamento-quando]', { hasText: '(horário de Campo Grande)' })).toHaveCount(1)
    await expect(bloco.locator('[data-em-andamento-quando]', { hasText: '(horário de Brasília)' })).toHaveCount(1)
  })
})

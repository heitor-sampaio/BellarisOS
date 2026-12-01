import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * J-9 (simulação): na Equipe, desmarcar "Segue o horário da unidade" fazia o
 * horário da profissional nascer no padrão comercial (seg–sáb 08–20), mesmo
 * com a unidade abrindo seg–sex 10–18. Quem só queria tirar a quarta tinha de
 * redigitar a semana inteira — e, sem perceber, salvava a profissional
 * "atendendo" no sábado em que a unidade nem abre. Agora o horário parte do
 * horário da UNIDADE do membro.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let gestora: MembroDeTeste | null = null
let esteticista: MembroDeTeste | null = null
const HORARIO_DA_UNIDADE = { dias: {
  0: [], 1: [{ de: '10:00', ate: '18:00' }], 2: [{ de: '10:00', ate: '18:00' }], 3: [{ de: '10:00', ate: '18:00' }],
  4: [{ de: '10:00', ate: '18:00' }], 5: [{ de: '10:00', ate: '18:00' }], 6: [],
} }

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(`eh${marca}`)
  expect((await db().from('branches').update({ horario: HORARIO_DA_UNIDADE }).eq('id', rede.branchId)).error).toBeNull()
  gestora = await criarMembro(`ehg${marca}`, {
    tenant: rede.tenantId, rotulo: 'Gestora', permissoes: [{ modulo: 'team', nivel: 'MANAGE' }],
  })
  esteticista = await criarMembro(`ehe${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Esteticista',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }],
  })
})

test.afterAll(async () => {
  await esteticista?.limpar(); await gestora?.limpar(); await rede?.limpar()
})

test('desmarcar "Segue o horário da unidade" parte do horário da unidade, não do comercial', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: gestora!.estado })
  const p = await ctx.newPage()
  try {
    await p.goto('/admin/team')
    await p.getByTitle(`Editar ${PREFIXO} Esteticista ehe${marca}`).click()
    const janela = p.getByRole('dialog')
    await janela.getByLabel('Segue o horário da unidade').uncheck()
    await expect(janela.getByLabel('Segunda, abre às')).toHaveValue('10:00')
    await expect(janela.getByLabel('Segunda, fecha às')).toHaveValue('18:00')
    await expect(janela.getByLabel('Sábado abre')).not.toBeChecked()
    await expect(janela.getByLabel('Domingo abre')).not.toBeChecked()
  } finally {
    await ctx.close()
  }
})

// A7 da 5ª simulação: na profissional de meio período (07–12 e 18–22), o X do
// segundo período ("Tirar a pausa") JUNTAVA os dois (07–22) — o contrário do
// que ela queria, que era tirar o período da tarde. O X tira o período; juntar
// os dois é outro botão, que diz o que faz.
test('o X do segundo período tira aquele período; "Juntar" junta os dois', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: gestora!.estado })
  const p = await ctx.newPage()
  try {
    await p.goto('/admin/team')
    await p.getByTitle(`Editar ${PREFIXO} Esteticista ehe${marca}`).click()
    const janela = p.getByRole('dialog')
    await janela.getByLabel('Segue o horário da unidade').uncheck()
    const segunda = janela.locator('[data-dia="1"]')
    await segunda.getByRole('button', { name: 'Pausa' }).click()
    await segunda.getByLabel('Segunda, abre às').nth(0).fill('07:00')
    await segunda.getByLabel('Segunda, fecha às').nth(0).fill('12:00')
    await segunda.getByLabel('Segunda, abre às').nth(1).fill('18:00')
    await segunda.getByLabel('Segunda, fecha às').nth(1).fill('22:00')

    await segunda.getByRole('button', { name: /^Tirar .* de Segunda$/ }).click()
    await expect(segunda.getByLabel('Segunda, abre às')).toHaveCount(1)
    await expect(segunda.getByLabel('Segunda, abre às')).toHaveValue('07:00')
    await expect(segunda.getByLabel('Segunda, fecha às')).toHaveValue('12:00')

    // Juntar: 08–12 e 13–18 viram 08–18.
    const terca = janela.locator('[data-dia="2"]')
    await terca.getByRole('button', { name: 'Pausa' }).click()
    await terca.getByRole('button', { name: 'Juntar os períodos de Terça' }).click()
    await expect(terca.getByLabel('Terça, abre às')).toHaveCount(1)
    await expect(terca.getByLabel('Terça, abre às')).toHaveValue('10:00')
    await expect(terca.getByLabel('Terça, fecha às')).toHaveValue('18:00')
  } finally {
    await ctx.close()
  }
})

// A6 da 55ª (AG-64: o editor parte do horário da unidade, e a pausa continua
// pausa): com a unidade aberta 24 horas, o horário próprio abre em "24 horas",
// e o "Pausa" fica no próprio dia — sem o "Escolher o horário", que voltava a
// 08:00–20:00. A pausa nasce dentro do dia inteiro: 00:00–12:00 e 13:00–meia-noite.
test('unidade aberta 24 horas: o "Pausa" no dia inteiro mantém a meia-noite', async ({ browser }) => {
  const vinteEQuatro = { dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [{ de: '00:00', ate: '24:00' }]])) }
  expect((await db().from('branches').update({ horario: vinteEQuatro }).eq('id', rede!.branchId)).error).toBeNull()
  const ctx = await browser.newContext({ storageState: gestora!.estado })
  const p = await ctx.newPage()
  try {
    await p.goto('/admin/team')
    await p.getByTitle(`Editar ${PREFIXO} Esteticista ehe${marca}`).click()
    const janela = p.getByRole('dialog')
    await janela.getByLabel('Segue o horário da unidade').uncheck()
    const segunda = janela.locator('[data-dia="1"]')
    await expect(segunda.locator('[data-dia-inteiro]')).toContainText('24 horas')
    await segunda.getByRole('button', { name: 'Pausa' }).click()
    await expect(segunda.getByLabel('Segunda, abre às')).toHaveCount(2)
    await expect(segunda.getByLabel('Segunda, abre às').nth(0)).toHaveValue('00:00')
    await expect(segunda.getByLabel('Segunda, fecha às').nth(0)).toHaveValue('12:00')
    await expect(segunda.getByLabel('Segunda, abre às').nth(1)).toHaveValue('13:00')
    await expect(segunda.getByLabel('Segunda, fecha às').nth(1)).toHaveValue('23:59')
    await expect(segunda.locator('[data-ate-a-meia-noite]')).toContainText('meia-noite')
  } finally {
    await ctx.close()
    await db().from('branches').update({ horario: HORARIO_DA_UNIDADE }).eq('id', rede!.branchId)
  }
})

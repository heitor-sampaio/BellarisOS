import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * A prévia da importação diz o que vai ser FUNDIDO (A15 da 5ª simulação):
 * dizia "10 linhas prontas", e a "Renata Quintas" sumiu na Luana Prado pelo
 * telefone — só o resultado final dizia "1 completado"; e não dizia quem
 * entrava sem telefone. cli-07 (revisão do Heitor, 2026-11-02): a filha com o
 * telefone da mãe completava a ficha rápida da mãe sem perguntar. O Heitor,
 * 25/11, escolheu "Vem desmarcada, a não ser que o nome case": com o mesmo
 * telefone sem CPF e outro nome, "completar a ficha de Marlene" (e o "juntar"
 * com a linha anterior) vem desmarcada; marcada só quando o nome casa.
 * Numa rede [e2e] própria.
 */

test.describe.configure({ mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let admin: MembroDeTeste
const fim = String(Date.now()).slice(-4)
const FONE_MARLENE = `(48) 9${fim}-1111`
const FONE_LUANA = `5551997${fim}22`
const CPF_ANA = '52998224725'
const CPF_FILHA = '11144477735'
const MARLENE = `${PREFIXO} Marlene ${marca}`
const ANA = `${PREFIXO} Ana ${marca}`
const LUANA = `${PREFIXO} Luana Prado ${marca}`
let marleneId = ''

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`ic${marca}`)
  // As Importações são da rede toda: só a Admin da rede (o Heitor, 18/11:
  // "Configuração da rede toda só pela conta admin").
  admin = await criarMembro(`ic${marca}`, { tenant: rede.tenantId, rotulo: 'Recepção', donoDaRede: true, permissoes: [] })
  const m = await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: MARLENE, phone: FONE_MARLENE, is_active: true, tags: [] })
    .select('id').single<{ id: string }>()
  expect(m.error).toBeNull()
  marleneId = m.data!.id
  expect((await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: ANA, phone: '(48) 98888-0000', document: CPF_ANA, is_active: true, tags: [] })).error).toBeNull()
  expect((await db().from('contacts').insert({ tenant_id: rede.tenantId, name: LUANA, phone: FONE_LUANA, identifiers: [FONE_LUANA], tags: [] })).error).toBeNull()
})

test.afterAll(async () => {
  const b = db()
  const t = rede?.tenantId
  if (t) {
    await b.from('contacts').delete().eq('tenant_id', t)
    await b.from('importacoes').delete().eq('tenant_id', t)
    const { data: cs } = await b.from('clients').select('id').eq('tenant_id', t)
    if (cs?.length) { await b.from('loyalty_accounts').delete().in('client_id', cs.map(x => x.id)); await b.from('clients').delete().in('id', cs.map(x => x.id)) }
  }
  await admin?.limpar()
  await rede?.limpar()
})

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function ateAPrevia(p: Page, nome: string, conteudo: string, destino: 'Como clientes' | 'Como contatos do CRM') {
  await p.goto('/admin/settings?tab=importacoes')
  await expect(p.getByRole('link', { name: 'Importações', exact: true })).toBeVisible()
  // Repete até a hidratação: antes dela, o arquivo escolhido não chega ao estado.
  await expect(async () => {
    await p.getByLabel('Arquivo CSV').setInputFiles({ name: nome, mimeType: 'text/csv', buffer: Buffer.from(conteudo, 'utf-8') })
    await expect(p.getByRole('button', { name: 'Continuar', exact: true })).toBeEnabled({ timeout: 1500 })
  }).toPass()
  await p.getByRole('button', { name: destino, exact: true }).click()
  // A unidade é só a dos PACOTES de antes (pedido de 18/11): sem a coluna do pacote, não se pergunta.
  await expect(p.locator('#importar-unidade')).toHaveCount(0)
  await p.getByRole('button', { name: 'Continuar', exact: true }).click()
  await p.getByRole('button', { name: 'Continuar', exact: true }).click()
  return p.locator('[data-previa]')
}

test('cli-07 e A15: a prévia diz quem completa qual ficha, e "completar a ficha de Marlene" vem desmarcada (outro nome): a filha ganha a ficha dela', async ({ browser }) => {
  const nome = `cruzamento-${marca}.csv`
  const filha = `${PREFIXO} Filha da Marlene ${marca}`
  const conteudo = [
    'Nome,Celular,CPF',
    `${filha},${FONE_MARLENE},${CPF_FILHA}`,
    `Ana da Planilha,(47) 97777-${fim},${CPF_ANA}`,
    `${PREFIXO} Nova ${marca},(47) 96666-${fim},`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, nome, conteudo, 'Como clientes')
    await expect(previa).toContainText('3 linhas prontas')
    // O que vai ser fundido, antes de importar. A Ana já tem o telefone e o CPF: a linha não muda nada.
    // R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)").
    await expect(previa).toContainText(`sem mudança na ficha de ${ANA} (o mesmo CPF)`, { timeout: 15_000 })
    const completar = previa.getByRole('checkbox', { name: `Completar a ficha de ${MARLENE}` })
    // Outro nome no mesmo telefone sem CPF: vem desmarcada (o Heitor, 25/11).
    await expect(completar).not.toBeChecked()
    await expect(previa).toContainText(`vira uma ficha nova (com o mesmo telefone de ${MARLENE})`)
    await p.getByRole('button', { name: /Importar 3 linhas/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  // A filha ganhou a ficha dela; a da mãe ficou como estava.
  const { data: dela } = await db().from('clients').select('document, phone').eq('tenant_id', rede.tenantId).eq('name', filha).single()
  expect(dela).toMatchObject({ document: CPF_FILHA })
  const { data: mae } = await db().from('clients').select('name, document').eq('id', marleneId).single()
  expect(mae).toEqual({ name: MARLENE, document: null })
})

test('D4: duas fichas sem CPF no telefone, a linha completa a do mesmo nome (sem acento nem caixa), não a mais antiga', async ({ browser }) => {
  const fone = `(48) 9${fim}-4444`
  const edna = `${PREFIXO} Edna ${marca}`
  const filomena = `${PREFIXO} Filomena Sá ${marca}`
  // A Edna é a mais antiga do telefone; a Filomena, a do nome da linha.
  const e = await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: edna, phone: fone, is_active: true, tags: [] })
    .select('id').single<{ id: string }>()
  expect(e.error).toBeNull()
  const f = await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: filomena, phone: fone, is_active: true, tags: [] })
    .select('id').single<{ id: string }>()
  expect(f.error).toBeNull()
  const conteudo = [
    'Nome,Celular,E-mail',
    `${PREFIXO} FILOMENA SA ${marca.toUpperCase()},${fone},filomena-${marca}@exemplo.com`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `mesmo-nome-${marca}.csv`, conteudo, 'Como clientes')
    await expect(previa).toContainText('1 linha pronta')
    // O nome casa (sem acento nem caixa): a caixa vem marcada, com a ficha do mesmo nome.
    await expect(previa.getByRole('checkbox', { name: `Completar a ficha de ${filomena}` })).toBeChecked({ timeout: 15_000 })
    await expect(previa.getByRole('checkbox', { name: `Completar a ficha de ${edna}` })).toHaveCount(0)
    await p.getByRole('button', { name: /Importar 1 linha/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const { data: fichas } = await db().from('clients').select('id, name, email').eq('tenant_id', rede.tenantId).in('id', [e.data!.id, f.data!.id]).order('name')
  expect(fichas).toEqual([
    { id: e.data!.id, name: edna, email: null },
    { id: f.data!.id, name: filomena, email: `filomena-${marca}@exemplo.com` },
  ])
})

test('A15: nos contatos, a prévia diz quem junta pelo telefone e quem entra sem telefone', async ({ browser }) => {
  const conteudo = [
    'Nome,WhatsApp,E-mail',
    `Renata Quintas,(51) 997${fim}22,`,
    `${PREFIXO} Só e-mail ${marca},,so-email-${marca}@exemplo.com`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `contatos-${marca}.csv`, conteudo, 'Como contatos do CRM')
    await expect(previa).toContainText('2 linhas prontas')
    // R84 (o Heitor, 03/12: "Igual à ficha: \"sem mudança\" na prévia dos contatos (a proposta)"):
    // a linha não traz nada que a Luana não tenha, e a prévia diz como o placar.
    await expect(previa).toContainText(`sem mudança em ${LUANA} (o mesmo telefone)`, { timeout: 15_000 })
    await expect(previa).toContainText('1 sem telefone')
  })
})

test('A14: na ficha, o mesmo telefone com outro nome mostra os dois nomes, vem separada e deixa marcar para juntar', async ({ browser }) => {
  const foneA = `(47) 9${fim}-0001`
  const foneB = `(47) 9${fim}-0002`
  const bianca = `${PREFIXO} Bianca ${marca}`
  const karina = `${PREFIXO} Karina ${marca}`
  const clara = `${PREFIXO} Clara ${marca}`
  const clarinha = `${PREFIXO} Clarinha ${marca}`
  const conteudo = [
    'Nome,Celular,E-mail',
    `${bianca},${foneA},bianca-${marca}@exemplo.com`,
    `${karina},${foneA},karina-${marca}@exemplo.com`,
    `${clara},${foneB},`,
    `${clarinha},${foneB},clarinha-${marca}@exemplo.com`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `mesmo-telefone-${marca}.csv`, conteudo, 'Como clientes')
    // Nenhuma é "repetida": são outros nomes.
    await expect(previa).toContainText('4 linhas prontas')
    await expect(previa).toContainText(`Linha 3 · ${karina} tem o mesmo telefone da linha 2 · ${bianca}`)
    const juntarKarina = previa.getByRole('checkbox', { name: `Juntar ${karina} com ${bianca} (linha 2)` })
    // Outro nome: vem desmarcada (o Heitor, 25/11: "Vem desmarcada, a não ser que o nome case").
    await expect(juntarKarina).not.toBeChecked()
    await expect(previa).toContainText(`${karina} vira uma ficha separada`)
    // A Clarinha também vem desmarcada; marcada, junta com a Clara (completa o que está em branco).
    const juntarClarinha = previa.getByRole('checkbox', { name: `Juntar ${clarinha} com ${clara} (linha 4)` })
    await expect(juntarClarinha).not.toBeChecked()
    await juntarClarinha.check()
    await expect(previa).toContainText(`junta com a ficha de ${clara}`)
    await p.getByRole('button', { name: /Importar 4 linhas/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const { data: fichas } = await db().from('clients').select('name, email').eq('tenant_id', rede.tenantId)
    .in('name', [bianca, karina, clara, clarinha]).order('name')
  expect(fichas).toEqual([
    { name: bianca, email: `bianca-${marca}@exemplo.com` },
    { name: clara, email: `clarinha-${marca}@exemplo.com` },
    { name: karina, email: `karina-${marca}@exemplo.com` },
  ])
})

test('A14: no contato, o mesmo telefone com outro nome diz os dois nomes e qual fica', async ({ browser }) => {
  const fone = `(47) 9${fim}-0003`
  const conteudo = [
    'Nome,WhatsApp',
    `Bianca Planilha,${fone}`,
    `Karina Planilha,${fone}`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `contatos-mesmo-telefone-${marca}.csv`, conteudo, 'Como contatos do CRM')
    await expect(previa).toContainText('Linha 3 · Karina Planilha junta com a linha 2 · Bianca Planilha (o mesmo telefone)')
    await expect(previa).toContainText('o nome que fica é Bianca Planilha')
    await expect(previa).toContainText('Duas pessoas no mesmo telefone? Importe como clientes')
  })
})

// D5 da 59ª simulação (IM-12; Decisão do Claude 10, 02/12): o mesmo telefone
// com CPFs diferentes são duas pessoas — sem a caixa de juntar, a prévia diz o
// fato da linha, e cada uma vira a sua ficha.
test('D5: na ficha, o mesmo telefone com outro CPF diz a linha do telefone, sem caixa, e vira duas fichas', async ({ browser }) => {
  const fone = `(67) 9${fim}-0005`
  const carmelita = `${PREFIXO} Carmelita ${marca}`
  const dirce = `${PREFIXO} Dirce ${marca}`
  const conteudo = [
    'Nome,Celular,CPF',
    `${carmelita},${fone},16899535009`,
    `${dirce},${fone},39053344705`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `mesmo-telefone-outro-cpf-${marca}.csv`, conteudo, 'Como clientes')
    await expect(previa).toContainText('2 linhas prontas')
    const caixa = previa.locator('[data-mesmo-telefone-com-cpf]')
    await expect(caixa).toContainText('1 linha tem o telefone de outra linha, com outro CPF.')
    await expect(caixa).toContainText(`Linha 3 · ${dirce} tem o mesmo telefone da linha 2 · ${carmelita}: cada uma vira a sua ficha`)
    await expect(caixa.getByRole('checkbox')).toHaveCount(0)
    await expect(previa.locator('[data-destino-da-linha]').nth(1)).toContainText(`ficha nova (o mesmo telefone da linha 2 · ${carmelita})`)
    await p.getByRole('button', { name: 'Importar 2 linhas', exact: true }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const { data: fichas } = await db().from('clients').select('name, document').eq('tenant_id', rede.tenantId)
    .in('name', [carmelita, dirce]).order('name')
  expect(fichas).toEqual([{ name: carmelita, document: '16899535009' }, { name: dirce, document: '39053344705' }])
})

// A5 da 59ª simulação (CL-04; Decisão do Claude 8, 02/12): o telefone de outro
// país aparece na prévia com o "+", como a ficha o grava.
test('A5: na prévia, o telefone de outro país aparece com o "+", como a ficha o grava', async ({ browser }) => {
  const gilda = `${PREFIXO} Gilda ${marca}`
  const conteudo = ['Nome,Celular', `${gilda},+595 981 1${fim}`].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `telefone-de-fora-${marca}.csv`, conteudo, 'Como clientes')
    await expect(previa.locator('[data-amostra-da-importacao]')).toContainText(`${gilda} · +5959811${fim}`)
    await p.getByRole('button', { name: 'Importar 1 linha', exact: true }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const { data: ficha } = await db().from('clients').select('phone').eq('tenant_id', rede.tenantId).eq('name', gilda).single()
  expect(ficha?.phone).toBe(`+5959811${fim}`)
})

// Achado da 59ª (IM-12, "pela mesma conta do botão"; princípio 3; decisão do
// Claude, 02/12): a linha sem CPF e, depois, a do mesmo nome com CPF no mesmo
// telefone. O servidor completa a ficha da primeira; a prévia e o botão dizem isso.
test('59ª: a linha com CPF depois da sem CPF, o mesmo telefone e o mesmo nome, completa a ficha da linha anterior', async ({ browser }) => {
  const fone = `(67) 9${fim}-0006`
  const ines = `${PREFIXO} Inês ${marca}`
  const conteudo = [
    'Nome,Celular,CPF',
    `${ines},${fone},`,
    `${ines},${fone},86288366757`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `sem-cpf-depois-com-cpf-${marca}.csv`, conteudo, 'Como clientes')
    await expect(previa).toContainText('2 linhas prontas')
    await expect(previa.locator('[data-destino-da-linha]').nth(1)).toContainText(`completa a ficha da linha 2 · ${ines} (o mesmo telefone)`)
    const botao = p.getByRole('button', { name: 'Importar 2 linhas: 1 ficha nova, 1 linha junta com outra', exact: true })
    await botao.click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const { data: fichas } = await db().from('clients').select('name, document').eq('tenant_id', rede.tenantId).eq('name', ines)
  expect(fichas).toEqual([{ name: ines, document: '86288366757' }])
})

// D2 da 62ª (IM-12, "pela mesma conta do botão"; princípio 3; CLAUDE.md §14): a
// mesma planilha de novo, na mesma tela, dizia "ficha nova" nas linhas que já
// existiam — o cruzamento velho (de antes da importação) valia, e sem ele cada
// linha caía em "ficha nova" com o botão liberado. A prévia espera o cruzamento.
test('62ª: a mesma planilha de novo diz que cada linha vai para a ficha que já existe, sem mudança, e o botão espera o cruzamento', async ({ browser }) => {
  const nome = `de-novo-${marca}.csv`
  const zelia = `${PREFIXO} Zélia ${marca}`
  const otilia = `${PREFIXO} Otília ${marca}`
  const conteudo = [
    'Nome,Celular,CPF',
    `${zelia},(84) 9${fim}-0062,74821359600`,
    `${otilia},(84) 9${fim}-1062,`,
  ].join('\n')
  await como(browser, admin, async p => {
    let previa = await ateAPrevia(p, nome, conteudo, 'Como clientes')
    await p.getByRole('button', { name: 'Importar 2 linhas', exact: true }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
    await p.getByRole('button', { name: 'Importar outro arquivo' }).click()
    // Na MESMA tela (sem recarregar): o cruzamento de antes da importação não vale mais.
    await p.getByLabel('Arquivo CSV').setInputFiles({ name: nome, mimeType: 'text/csv', buffer: Buffer.from(conteudo, 'utf-8') })
    await p.getByRole('button', { name: 'Como clientes', exact: true }).click()
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    previa = p.locator('[data-previa]')
    const destinos = previa.locator('[data-destino-da-linha]')
    // Nenhuma linha diz "ficha nova": a de CPF vai pelo CPF, a outra pelo telefone (o nome casa).
    // R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)"): a mesma planilha não muda nada.
    await expect(destinos.nth(0)).toContainText(`sem mudança na ficha de ${zelia} (o mesmo CPF)`, { timeout: 15_000 })
    await expect(destinos.nth(1)).toContainText(`sem mudança na ficha de ${otilia} (o mesmo telefone)`)
    await expect(destinos.filter({ hasText: 'ficha nova' })).toHaveCount(0)
    await expect(p.getByRole('button', { name: 'Importar 2 linhas: nenhuma ficha nova, 2 sem mudança', exact: true })).toBeEnabled()
  })
  const { data: fichas } = await db().from('clients').select('name').eq('tenant_id', rede.tenantId).in('name', [zelia, otilia])
  expect(fichas, 'nada se duplicou').toHaveLength(2)
})

// D1, A1 e o limite da 66ª (67ª; IM-12, IM-13, IM-15; DC4, decisão do Claude, 03/12). A rede tem duas
// fichas sem CPF no telefone (a Gilvanete, a mais antiga, e a Rosilda). A linha 2 dá o CPF à Gilvanete:
// pelo telefone, a gravação não a acha mais. A linha 3 (outro nome) marcada vai à Rosilda, a outra ficha
// sem CPF do telefone; a linha 4 (o nome da Gilvanete, sem CPF) vira ficha nova marcada ou não, e não tem
// caixa. A caixa diz à vista o que faz, e o "Vai completar N" é o número do botão. Escrito, não rodado.
test('67ª: a caixa, o bloco e o botão pela conta em série, e a outra ficha sem CPF do telefone', async ({ browser }) => {
  const fone = `(48) 9${fim}-6767`
  const gilvanete = `${PREFIXO} Gilvanete ${marca}`
  const rosilda = `${PREFIXO} Rosilda ${marca}`
  const maria = `${PREFIXO} Maria ${marca}`
  const g = await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: gilvanete, phone: fone, is_active: true, tags: [] })
    .select('id').single<{ id: string }>()
  expect(g.error).toBeNull()
  const r = await db().from('clients').insert({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: rosilda, phone: fone, is_active: true, tags: [] })
    .select('id').single<{ id: string }>()
  expect(r.error).toBeNull()
  const conteudo = [
    'Nome,Celular,CPF,E-mail',
    // Um CPF que nenhum outro caso deste spec grava (a rede é a mesma, em série).
    `${gilvanete},${fone},47102638507,`,
    `${maria},${fone},,maria-${marca}@exemplo.com`,
    `${gilvanete},${fone},,gil-${marca}@exemplo.com`,
  ].join('\n')
  await como(browser, admin, async p => {
    const previa = await ateAPrevia(p, `serie-${marca}.csv`, conteudo, 'Como clientes')
    await expect(previa).toContainText('3 linhas prontas')
    // A linha 4 vira ficha nova de todo jeito: sem caixa, com o destino.
    await expect(previa.locator('[data-sem-caixa]')).toContainText(`ficha nova (a ficha de ${gilvanete} ganha o CPF da linha 2)`, { timeout: 15_000 })
    // A linha 3, marcada, vai à Rosilda: a caixa diz isso à vista.
    const caixa = previa.getByRole('checkbox', { name: `Completar a ficha de ${rosilda}` })
    await expect(caixa).not.toBeChecked()
    await expect(previa.locator('[data-o-que-a-caixa-faz]').filter({ hasText: `Completar a ficha de ${rosilda}` })).toBeVisible()
    await caixa.check()
    await expect(previa).toContainText(`completa a ficha de ${rosilda} (o mesmo telefone; a ficha de ${gilvanete} ganha o CPF da linha 2)`)
    // O bloco e o botão: a linha 2 e a 3 completam; a 4 é ficha nova.
    await expect(previa).toContainText('Vai completar 2 fichas que já existem')
    await p.getByRole('button', { name: 'Importar 3 linhas: 1 ficha nova, 2 completam quem já existe', exact: true }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const { data: dela } = await db().from('clients').select('email').eq('id', r.data!.id).single<{ email: string | null }>()
  expect(dela?.email, 'a Rosilda recebeu a linha 3').toBe(`maria-${marca}@exemplo.com`)
  const { data: novas } = await db().from('clients').select('email').eq('tenant_id', rede.tenantId).eq('name', gilvanete).is('document', null)
  expect(novas, 'a linha 4 virou ficha nova').toEqual([{ email: `gil-${marca}@exemplo.com` }])
})

import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * O importador de contatos (pedido do Heitor, 2026-10-13) — em Configurações →
 * Importações (a pedido dele, saiu de Clientes e de Oportunidades): um CSV, as colunas
 * relacionadas com os campos do sistema, a prévia com os erros, e a importação
 * em segundo plano.
 *  - Destino escolhido a cada importação: clientes (a ficha) ou contatos do CRM.
 *  - Quem já existe (CPF; sem CPF, telefone) só tem o VAZIO completado.
 *  - Sem acesso ao portal criado, e sem evento de domínio (uma planilha não pode
 *    virar mil mensagens de boas-vindas).
 *  - Oportunidade no funil, opcional — e importar de novo não a duplica.
 *  - O relatório de erros se baixa.
 *  - Os campos da oportunidade (origem, valor, etapa, responsável, procedimento,
 *    UTM…) e, no cliente, a situação por linha (2026-10-13, "quanto mais
 *    completa, melhor"). A unidade só se pergunta para o PACOTE de antes (a
 *    ficha é da rede — H5/H16; pedido de 18/11): sem a coluna do pacote, não.
 *
 * Numa rede `[e2e]` própria. As Importações são da rede toda: desde 18/11 só
 * a Admin da rede importa (o Heitor: "Configuração da rede toda só pela conta
 * admin"); quem tem os Clientes ou o CRM em Gerenciar, sem ser ela, não.
 */

test.describe.configure({ mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
let outra: OutraRede
let admin: MembroDeTeste
let soVe: MembroDeTeste
/** Só o CRM, sem clientes: a SDR que importa uma lista de leads. */
let soCrm: MembroDeTeste
let etapaArquivada: string
let unidadeNome: string
let funil: string
let etapa: string
let etapa2: string
let unidadeNorte: string
const NORTE = `${PREFIXO} Norte ${marca}`
/** Outro membro do CRM em Gerenciar (sem ser a Admin da rede): não importa. */
let doCrm: MembroDeTeste
/** Clientes e o CRM em Gerenciar, sem ser a Admin da rede: o histórico não é dela (revisão de 24/11). */
let deClientes: MembroDeTeste
const sufixo = String(Date.now()).slice(-7)
const FONE_ANA = `48 9${sufixo.slice(0, 4)}-${sufixo.slice(-4)}`
const FONE_ANA_DIG = `55489${sufixo}`
const CPF_ANA = '52998224725'
let anaId: string

test.beforeAll(async () => {
  test.setTimeout(240_000)
  outra = await criarOutraRede(`imp${marca}`)
  unidadeNome = (await db().from('branches').select('name').eq('id', outra.branchId).single()).data!.name as string
  admin = await criarMembro(`imp${marca}`, { tenant: outra.tenantId, rotulo: 'Recepção', donoDaRede: true, permissoes: [] })
  soVe = await criarMembro(`impv${marca}`, { tenant: outra.tenantId, rotulo: 'Só vê', permissoes: [{ modulo: 'clients', nivel: 'VIEW' }] })
  soCrm = await criarMembro(`impc${marca}`, { tenant: outra.tenantId, rotulo: 'SDR', permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }] })
  const f = await db().from('crm_funnels').insert({ tenant_id: outra.tenantId, name: `${PREFIXO} Funil ${marca}`, is_default: true }).select('id').single<{ id: string }>()
  funil = f.data!.id
  const e = await db().from('crm_stages').insert({ tenant_id: outra.tenantId, funnel_id: funil, name: 'Importados', position: 0 }).select('id').single<{ id: string }>()
  etapa = e.data!.id
  const e2 = await db().from('crm_stages').insert({ tenant_id: outra.tenantId, funnel_id: funil, name: 'Qualificados', position: 1 }).select('id').single<{ id: string }>()
  etapa2 = e2.data!.id
  // A segunda unidade: a planilha diz em qual unidade está cada cliente.
  const un = await db().from('branches').insert({ tenant_id: outra.tenantId, name: NORTE, slug: `e2e-norte-${marca}` }).select('id').single<{ id: string }>()
  expect(un.error).toBeNull()
  unidadeNorte = un.data!.id
  doCrm = await criarMembro(`impo${marca}`, { tenant: outra.tenantId, rotulo: 'SDR do CRM', permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }] })
  deClientes = await criarMembro(`impk${marca}`, { tenant: outra.tenantId, rotulo: 'Clientes e CRM', permissoes: [{ modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'crm', nivel: 'MANAGE' }] })
  // Um funil arquivado: a etapa dele não recebe oportunidade (some do quadro).
  const fa = await db().from('crm_funnels').insert({ tenant_id: outra.tenantId, name: `${PREFIXO} Arquivado ${marca}`, archived_at: new Date().toISOString() }).select('id').single<{ id: string }>()
  const ea = await db().from('crm_stages').insert({ tenant_id: outra.tenantId, funnel_id: fa.data!.id, name: 'Velha', position: 0 }).select('id').single<{ id: string }>()
  etapaArquivada = ea.data!.id
  // Ana já é cliente, sem e-mail: a planilha só completa o vazio.
  const c = await db().from('clients').insert({
    tenant_id: outra.tenantId, branch_id: outra.branchId, name: `${PREFIXO} Ana Original ${marca}`,
    phone: FONE_ANA_DIG, document: CPF_ANA, tags: ['antiga'], is_active: true,
  }).select('id').single<{ id: string }>()
  expect(c.error).toBeNull()
  anaId = c.data!.id
})
test.afterAll(async () => {
  const b = db()
  if (outra) {
    const t = outra.tenantId
    const { data: ls } = await b.from('leads').select('id').eq('tenant_id', t)
    if (ls?.length) {
      await b.from('lead_events').delete().in('lead_id', ls.map(l => l.id))
      await b.from('lead_procedures').delete().in('lead_id', ls.map(l => l.id))
      await b.from('leads').delete().in('id', ls.map(l => l.id))
    }
    await b.from('contacts').delete().eq('tenant_id', t)
    await b.from('crm_stages').delete().eq('tenant_id', t)
    await b.from('crm_funnels').delete().eq('tenant_id', t)
    await b.from('crm_quadro_sinais').delete().eq('tenant_id', t)
    await b.from('importacoes').delete().eq('tenant_id', t)
    await b.from('domain_events').delete().eq('tenant_id', t)
    const { data: cs } = await b.from('clients').select('id').eq('tenant_id', t)
    if (cs?.length) { await b.from('loyalty_accounts').delete().in('client_id', cs.map(x => x.id)); await b.from('clients').delete().in('id', cs.map(x => x.id)) }
    if (unidadeNorte) await b.from('branches').delete().eq('id', unidadeNorte)
  }
  await admin?.limpar(); await soVe?.limpar(); await soCrm?.limpar(); await doCrm?.limpar(); await deClientes?.limpar()
  await outra?.limpar()
})

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

/** O CSV como o Excel brasileiro salva: `;` e Windows-1252. */
function csv1252(texto: string): Buffer {
  // Os acentos do português cabem num byte só em 1252 (= latin1 nestes caracteres).
  return Buffer.from(texto, 'latin1')
}

async function abrirArquivo(p: Page, nome: string, conteudo: Buffer) {
  await p.goto('/admin/settings?tab=importacoes')
  await expect(p.getByRole('link', { name: 'Importações', exact: true })).toBeVisible()
  await p.getByLabel('Arquivo CSV').setInputFiles({ name: nome, mimeType: 'text/csv', buffer: conteudo })
}

const importacao = async (nome: string) => (await db().from('importacoes')
  .select('id, status, total, novas, completadas, sem_mudanca, com_erro, oportunidades, erros')
  .eq('tenant_id', outra.tenantId).eq('nome_arquivo', nome).order('criada_em', { ascending: false }).limit(1)).data?.[0]

test('importar como clientes: completa o vazio de quem existe, cria o novo e relata os erros', async ({ browser }) => {
  const nome = `clientes-${marca}.csv`
  const arquivo = csv1252([
    'Nome;Celular;CPF;E-mail;Data de nascimento;Tags',
    `Ana da Planilha;${FONE_ANA};529.982.247-25;ana@exemplo.com;15/03/1990;vip`,
    `${PREFIXO} Conceição ${marca};(47) 98888-${sufixo.slice(-4)};168.995.350-09;;05/01/1985;botox, retorno`,
    `Carla;(47) 97777-0000;111.111.111-11;;;`,
    `${PREFIXO} Conceição de novo ${marca};(47) 96666-0000;168.995.350-09;;;`,
  ].join('\r\n'))

  await como(browser, admin, async p => {
    await abrirArquivo(p, nome, arquivo)
    await p.getByRole('button', { name: 'Como clientes', exact: true }).click()
    // A ficha é da REDE (H5/H16): sem pacote de antes, a unidade não se pergunta
    // (a rede tem duas — a Norte —, e mesmo assim).
    await expect(p.locator('#importar-unidade')).toHaveCount(0)
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()

    // As colunas sugeridas pelo cabeçalho.
    await expect(p.getByLabel('Campo da coluna Celular')).toHaveValue('phone')
    await expect(p.getByLabel('Campo da coluna Data de nascimento')).toHaveValue('birth_date')
    await expect(p.locator('#importar-unidade'), 'sem a coluna do pacote, nenhuma unidade').toHaveCount(0)
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()

    // A prévia: o que entra, o que entra com aviso e o que é recusado, com o
    // motivo. D2 da 8ª simulação (2026-11-06; princípio 2): o CPF ilegível da
    // Carla não derruba a linha — ela entra SEM o CPF, com o aviso. A repetida
    // continua recusada.
    const previa = p.locator('[data-previa]')
    await expect(previa).toContainText('3 linhas prontas')
    await expect(previa).toContainText('1 recusada')
    await expect(previa.locator('[data-importadas-com-aviso]')).toContainText('Carla: CPF inválido ("111.111.111-11"): importada sem o CPF.')
    await expect(previa.locator('[data-linhas-recusadas]')).toContainText('Repetida na planilha')
    await p.getByRole('button', { name: /Importar 3 linhas/ }).click()

    const andamento = p.locator('[data-importacao]')
    await expect(andamento).toContainText('Concluída', { timeout: 60_000 })
    await expect(andamento).toContainText('2 novos')
    await expect(andamento).toContainText('1 completado')
    // A30 da 22ª: a linha juntada também é aviso — diz em quem entrou e o que ficou de fora.
    await expect(andamento).toContainText('2 com aviso')
    await expect(andamento).toContainText('Entrou em [e2e] Ana Original')
    await expect(andamento).toContainText('1 recusada')
    // A lista de clientes mostra quem entrou (o cache expira ao terminar).
    await p.goto('/admin/clients')
    await expect(p.getByText(`${PREFIXO} Conceição ${marca}`)).toBeVisible({ timeout: 15_000 })

    // O relatório de erros se baixa (e só com a sessão — api-sem-credencial).
    const r = await importacao(nome)
    const erros = await p.request.get(`/api/importacoes/${r!.id}/erros`)
    expect(erros.status()).toBe(200)
    expect(await erros.text()).toContain('CPF inválido')
  })

  // Ana: o nome e as tags que a clínica tinha ficam; o vazio (e-mail,
  // nascimento) foi completado; a tag nova se junta.
  const { data: ana } = await db().from('clients').select('name, email, birth_date, tags, auth_id').eq('id', anaId).single()
  expect(ana).toMatchObject({ name: `${PREFIXO} Ana Original ${marca}`, email: 'ana@exemplo.com', auth_id: null })
  expect(String(ana!.birth_date)).toContain('1990-03-15')
  expect([...(ana!.tags as string[])].sort()).toEqual(['antiga', 'vip'])

  // A nova: da REDE (sem unidade — como no cadastro pela rede; H16), a
  // acentuação certa, a conta de fidelidade — e sem acesso ao portal. As tags
  // são só as da planilha: o sistema não põe a "Unidade: X" (T1 do Bloco
  // Tags, 2026-11-14).
  const { data: nova } = await db().from('clients').select('id, name, phone, branch_id, tags, auth_id')
    .eq('tenant_id', outra.tenantId).eq('document', '16899535009').single()
  expect(nova).toMatchObject({ name: `${PREFIXO} Conceição ${marca}`, branch_id: null, auth_id: null })
  expect([...(nova!.tags as string[])].sort()).toEqual(['botox', 'retorno'])
  const { count: contas } = await db().from('loyalty_accounts').select('client_id', { count: 'exact', head: true }).eq('client_id', nova!.id)
  expect(contas).toBe(1)

  // D2: a Carla entrou, sem o CPF.
  const { data: carla } = await db().from('clients').select('document').eq('tenant_id', outra.tenantId).eq('name', 'Carla').single()
  expect(carla).toMatchObject({ document: null })

  // Nenhum evento: a automação de "cliente cadastrado" não pode disparar.
  const { count: eventos } = await db().from('domain_events').select('id', { count: 'exact', head: true }).eq('tenant_id', outra.tenantId)
  expect(eventos).toBe(0)
})

test('importar como contatos, com oportunidade no funil — e de novo não duplica', async ({ browser }) => {
  const nome = `leads-${marca}.csv`
  const arquivo = Buffer.from([
    'Nome,WhatsApp,Tags',
    `${PREFIXO} Lead Um ${marca},(21) 99999-${sufixo.slice(-4)},evento`,
    `${PREFIXO} Lead Dois ${marca},(21) 98888-${sufixo.slice(-4)},`,
  ].join('\n'), 'utf-8')

  for (const vez of [1, 2]) {
    await como(browser, admin, async p => {
      await abrirArquivo(p, nome, arquivo)
      await p.getByRole('button', { name: 'Como contatos do CRM', exact: true }).click()
      await p.getByLabel('Criar oportunidade no funil').check()
      await p.getByLabel('Etapa', { exact: true }).selectOption(etapa)
      await p.getByRole('button', { name: 'Continuar', exact: true }).click()
      await expect(p.getByLabel('Campo da coluna WhatsApp')).toHaveValue('phone')
      await p.getByRole('button', { name: 'Continuar', exact: true }).click()
      await p.getByRole('button', { name: /Importar 2 linhas/ }).click()
      await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
    })
    const r = await importacao(nome)
    expect(r).toMatchObject(vez === 1
      ? { novas: 2, oportunidades: 2, com_erro: 0 }
      : { novas: 0, sem_mudanca: 2, oportunidades: 0, com_erro: 0 })
  }

  const { data: pessoas } = await db().from('contacts').select('name, phone, tags')
    .eq('tenant_id', outra.tenantId).like('name', `${PREFIXO} Lead%`).order('name')
  expect(pessoas).toEqual([
    { name: `${PREFIXO} Lead Dois ${marca}`, phone: `552198888${sufixo.slice(-4)}`, tags: [] },
    { name: `${PREFIXO} Lead Um ${marca}`, phone: `552199999${sufixo.slice(-4)}`, tags: ['evento'] },
  ])
  const { data: leads } = await db().from('leads').select('crm_stage_id, contato_id').eq('tenant_id', outra.tenantId)
  expect(leads).toHaveLength(2)
  expect(leads!.every(l => l.crm_stage_id === etapa && l.contato_id)).toBe(true)
  const { count: eventos } = await db().from('domain_events').select('id', { count: 'exact', head: true }).eq('tenant_id', outra.tenantId)
  expect(eventos).toBe(0)
})

test('aparece em Ações em lote', async ({ browser }) => {
  await como(browser, admin, async p => {
    await p.goto('/admin/settings?tab=lotes')
    await expect(p.locator('[data-acao-em-lote]', { hasText: `clientes-${marca}.csv` })).toContainText('Importação de clientes')
    await expect(p.locator('[data-acao-em-lote]', { hasText: `clientes-${marca}.csv` })).toContainText('Concluída')
  })
})

test('quem só vê clientes não importa (nem pela action direta)', async ({ browser }) => {
  await como(browser, soVe, async p => {
    const r = await chamarAcao(p, 'actions/importacao.ts', 'importarContatos', '/admin/settings', [{
      destino: 'clientes', branchId: outra.branchId, nomeArquivo: `furo-${marca}.csv`,
      mapeamento: ['name', 'phone'], linhas: [['Furo', '48999990000']], oportunidade: null,
    }])
    expect(r.texto).not.toContain('importacaoId')
  })
  expect(await importacao(`furo-${marca}.csv`)).toBeUndefined()
})

test('quem só tem o CRM não importa; "Sem responsável" vale; e o contato sem o nono dígito é achado', async ({ browser }) => {
  // O WhatsApp guarda muito celular brasileiro SEM o nono dígito (12 dígitos).
  const s4 = sufixo.slice(-4)
  const guardado = `55217777${s4}`
  const { data: pessoa, error } = await db().from('contacts').insert({
    tenant_id: outra.tenantId, name: guardado, phone: guardado, identifiers: [guardado],
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const nome = `sem-nono-${marca}.csv`
  // Com o CRM em Gerenciar, sem ser a Admin da rede: a aba só diz de quem é, e
  // a action recusa (o Heitor, 18/11: "Configuração da rede toda só pela conta admin").
  await como(browser, soCrm, async p => {
    await p.goto('/admin/settings?tab=importacoes')
    await expect(p.locator('[data-config-da-rede]')).toContainText('Esta configuração é só da Admin da rede.')
    await expect(p.getByLabel('Arquivo CSV')).toHaveCount(0)
    const r = await chamarAcao(p, 'actions/importacao.ts', 'importarContatos', '/admin/settings', [{
      destino: 'contatos', nomeArquivo: nome, mapeamento: ['name', 'phone'],
      linhas: [[`${PREFIXO} Mel ${marca}`, `(21) 97777-${s4}`]], oportunidade: { etapaId: etapa, responsavelId: null },
    }])
    expect(r.texto).toContain('Esta configuração é só da Admin da rede.')
  })
  expect(await importacao(nome), 'o CRM sozinho não importa').toBeUndefined()
  await como(browser, admin, async p => {
    await abrirArquivo(p, nome, Buffer.from(`Nome;Celular\n${PREFIXO} Mel ${marca};(21) 97777-${s4}\n`, 'utf-8'))
    await p.getByRole('button', { name: 'Como contatos do CRM', exact: true }).click()
    await p.getByLabel('Criar oportunidade no funil').check()
    await p.getByLabel('Etapa', { exact: true }).selectOption(etapa)
    await p.getByLabel('Responsável', { exact: true }).selectOption({ label: 'Sem responsável' })
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: /Importar 1 linha/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  expect(await importacao(nome)).toMatchObject({ novas: 0, completadas: 1, oportunidades: 1 })
  // A MESMA pessoa: ganhou o nome, e nenhuma outra nasceu com o número de 13 dígitos.
  const { data: iguais } = await db().from('contacts').select('id, name')
    .eq('tenant_id', outra.tenantId).overlaps('identifiers', [guardado, `552197777${s4}`])
  expect(iguais).toEqual([{ id: pessoa!.id, name: `${PREFIXO} Mel ${marca}` }])
  const { data: lead } = await db().from('leads').select('contato_id, owner_id').eq('tenant_id', outra.tenantId).eq('name', `${PREFIXO} Mel ${marca}`).single()
  expect(lead).toEqual({ contato_id: pessoa!.id, owner_id: null })
})

// D-10 (decisão do Heitor, frente de cadastro de 2026-10-29): (a) a linha que
// só tem e-mail entra como contato; (b) o telefone repetido JUNTA as tags à
// pessoa que já existe, sem trocar os outros campos. A origem é do card, e não
// vira tag da pessoa (T3 do Bloco Tags, 2026-11-14).
// A13 da 33ª simulação (IM-12: "quem cada linha encontra na rede e por quê"):
// a prévia listava só as três primeiras ("Como as primeiras entram"), sem o destino.
test('a prévia diz o destino de CADA linha, e as que passam de 10 aparecem com "Mostrar mais"', async ({ browser }) => {
  const daRede = `${PREFIXO} Valéria da Rede ${marca}`
  const ja = await db().from('clients').insert({
    tenant_id: outra.tenantId, branch_id: outra.branchId, name: daRede, phone: `5547955${sufixo.slice(-6)}`,
    document: '74185296355', is_active: true, tags: [],
  }).select('id').single<{ id: string }>()
  expect(ja.error).toBeNull()
  const novas = Array.from({ length: 12 }, (_, i) => `${PREFIXO} Prévia ${String(i + 1).padStart(2, '0')} ${marca}`)
  const nome = `previa-cada-linha-${marca}.csv`
  const arquivo = Buffer.from([
    'Nome;Celular;CPF',
    `${PREFIXO} Valéria ${marca};(47) 95${sufixo.slice(-3)}-0000;741.852.963-55`,
    ...novas.map((n, i) => `${n};(47) 94${sufixo.slice(-3)}-${String(1000 + i)};`),
  ].join('\n'), 'utf-8')
  await como(browser, admin, async p => {
    await abrirArquivo(p, nome, arquivo)
    await p.getByRole('button', { name: 'Como clientes', exact: true }).click()
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    const amostra = p.locator('[data-previa] [data-amostra-da-importacao]')
    await expect(amostra).toContainText('Como cada linha entra')
    // A linha 2 vai para a ficha que já existe pelo CPF (que já tem tudo o que ela traz); as outras viram fichas novas.
    // R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)").
    await expect(amostra.locator('li', { hasText: `${PREFIXO} Valéria ${marca}` }).locator('[data-destino-da-linha]'))
      .toContainText(`sem mudança na ficha de ${daRede} (o mesmo CPF)`)
    await expect(amostra.locator('li', { hasText: novas[0]! }).locator('[data-destino-da-linha]')).toContainText('ficha nova')
    // 13 linhas: 10 à vista, e o resto pelo "Mostrar mais" (sem barra de rolagem na área).
    await expect(amostra).not.toContainText(novas[11]!)
    await amostra.locator('[data-mostrar-mais-linhas]').click()
    await expect(amostra.locator('li', { hasText: novas[11]! }).locator('[data-destino-da-linha]')).toContainText('ficha nova')
    await expect(amostra.locator('[data-mostrar-mais-linhas]')).toHaveCount(0)
  })
  // Só a prévia: nada foi importado.
  expect(await importacao(nome)).toBeUndefined()
})

test('contatos: a linha só com e-mail entra, e o telefone repetido junta as tags à pessoa (a origem não vira tag)', async ({ browser }) => {
  const s4 = sufixo.slice(-4)
  const emailSo = `e2e-so-email-${marca}@bellaris.invalid`
  const nome = `email-e-repetido-${marca}.csv`
  const arquivo = Buffer.from([
    'Nome;WhatsApp;Email;Tags;Origem',
    `${PREFIXO} Lia ${marca};(21) 96666-${s4};;vip;Instagram`,
    `${PREFIXO} Lia de novo ${marca};(21) 96666-${s4};lia-${marca}@bellaris.invalid;botox;Indicação`,
    `${PREFIXO} Só Email ${marca};;${emailSo};feira;Evento`,
  ].join('\n'), 'utf-8')
  await como(browser, admin, async p => {
    await abrirArquivo(p, nome, arquivo)
    await p.getByRole('button', { name: 'Como contatos do CRM', exact: true }).click()
    await p.getByLabel('Criar oportunidade no funil').check()
    await p.getByLabel('Etapa', { exact: true }).selectOption(etapa)
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await expect(p.getByLabel('Campo da coluna Origem')).toHaveValue('op_origem')
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: /Importar 3 linhas/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  expect(await importacao(nome)).toMatchObject({ com_erro: 0, novas: 2, completadas: 1, oportunidades: 2 })

  // (b) A Lia é UMA pessoa: o nome da primeira linha fica, o e-mail vazio é
  // completado, e as tags das duas linhas se juntam — as origens, não (T3).
  const { data: lia } = await db().from('contacts').select('id, name, email, tags')
    .eq('tenant_id', outra.tenantId).overlaps('identifiers', [`552196666${s4}`])
  expect(lia).toHaveLength(1)
  expect(lia![0]!.name).toBe(`${PREFIXO} Lia ${marca}`)
  expect(lia![0]!.email).toBe(`lia-${marca}@bellaris.invalid`)
  expect([...(lia![0]!.tags as string[])].sort()).toEqual(['botox', 'vip'])
  const { count: leadsDaLia } = await db().from('leads').select('id', { count: 'exact', head: true }).eq('contato_id', lia![0]!.id)
  expect(leadsDaLia, 'a oportunidade aberta não se duplica').toBe(1)

  // (a) A pessoa só com e-mail, e a oportunidade nela (sem nascer outra pessoa).
  const { data: soEmail } = await db().from('contacts').select('id, phone, email, tags, identifiers')
    .eq('tenant_id', outra.tenantId).eq('email', emailSo)
  expect(soEmail).toHaveLength(1)
  expect(soEmail![0]).toMatchObject({ phone: null, identifiers: [] })
  expect([...(soEmail![0]!.tags as string[])].sort()).toEqual(['feira'])
  const { data: leadEmail } = await db().from('leads').select('contato_id, email').eq('tenant_id', outra.tenantId).eq('name', `${PREFIXO} Só Email ${marca}`)
  expect(leadEmail).toEqual([{ contato_id: soEmail![0]!.id, email: emailSo }])
})

test('a importação de clientes não se lê por quem só tem o CRM', async ({ browser }) => {
  const r = await importacao(`clientes-${marca}.csv`)
  await como(browser, soCrm, async p => {
    const resp = await chamarAcao(p, 'actions/importacao.ts', 'andamentoDaImportacao', '/admin/settings', [r!.id])
    expect(resp.texto).not.toContain('CPF inválido')
    expect(resp.texto).not.toContain('"status"')
    expect((await p.request.get(`/api/importacoes/${r!.id}/erros`)).status()).toBe(403)
  })
})

// Revisão de 24/11 (Q10 do catálogo de Clientes): as Importações são configuração da
// rede toda — a tela inteira, o histórico e o relatório são só da Admin da rede.
test('o histórico e o relatório das Importações são só da Admin da rede, mesmo com Clientes e o CRM em Gerenciar', async ({ browser }) => {
  const r = await importacao(`clientes-${marca}.csv`)
  await como(browser, deClientes, async p => {
    const resp = await chamarAcao(p, 'actions/importacao.ts', 'andamentoDaImportacao', '/admin/settings', [r!.id])
    expect(resp.texto).not.toContain('"status"')
    expect((await p.request.get(`/api/importacoes/${r!.id}/erros`)).status()).toBe(403)
    await p.goto('/admin/settings?tab=importacoes')
    await expect(p.getByText('Esta configuração é só da Admin da rede.')).toBeVisible()
    await expect(p.locator('[data-importacao-anterior]')).toHaveCount(0)
  })
  // Controle: a Admin da rede vê o histórico e baixa o relatório.
  await como(browser, admin, async p => {
    expect((await p.request.get(`/api/importacoes/${r!.id}/erros`)).status()).toBe(200)
    await p.goto('/admin/settings?tab=importacoes')
    await expect(p.locator('[data-importacao-anterior]').first()).toBeVisible()
  })
})

test('a etapa de um funil arquivado não recebe oportunidade', async ({ browser }) => {
  await como(browser, admin, async p => {
    const r = await chamarAcao(p, 'actions/importacao.ts', 'importarContatos', '/admin/settings', [{
      destino: 'contatos', nomeArquivo: `arquivado-${marca}.csv`, mapeamento: ['name', 'phone'],
      linhas: [['X', '21966660000']], oportunidade: { etapaId: etapaArquivada, responsavelId: null },
    }])
    expect(r.texto).toContain('Etapa do funil não encontrada')
  })
  expect(await importacao(`arquivado-${marca}.csv`)).toBeUndefined()
})

test('as importações moram em Configurações: os botões de Clientes e de Oportunidades saíram, e o caminho antigo leva à aba', async ({ browser }) => {
  await como(browser, admin, async p => {
    await p.goto('/admin/clients')
    await expect(p.getByRole('button', { name: 'Importar contatos' })).toHaveCount(0)
    await p.goto(`/admin/oportunidades?funil=${funil}`)
    await expect(p.getByRole('link', { name: /Importar/ })).toHaveCount(0)
    await p.goto('/admin/importar-contatos')
    await expect(p).toHaveURL(/\/admin\/settings\?tab=importacoes/)
  })
  // As Importações são configuração da rede, só da Admin (o Heitor, 18/11). Quem só
  // tem o CRM não acha no menu um caminho que só leva à recusa (A-CONF1 da 25ª); a
  // recusa da aba e da action está no teste do CRM sozinho, acima.
  await como(browser, soCrm, async p => {
    await p.goto('/admin/dashboard')
    // Controle: o menu está na tela, com o que o CRM abre.
    await expect(p.getByRole('navigation').getByText('Oportunidades', { exact: true }).first()).toBeVisible()
    await expect(p.getByRole('navigation').getByText('Configurações', { exact: true })).toHaveCount(0)
    await expect(p.getByRole('navigation').getByText('Tags e importações', { exact: true })).toHaveCount(0)
  })
})

test('contatos com os campos da oportunidade: e-mail e rede social na pessoa; origem, valor, etapa, responsável, procedimento, campanha e observações no card', async ({ browser }) => {
  const nome = `completo-${marca}.csv`
  const s4 = sufixo.slice(-4)
  const emailDoProf = `e2e-prof-imp${marca}@bellaris.invalid`
  const procedimento = `${PREFIXO} Proc imp${marca}`
  const arquivo = Buffer.from([
    'Nome,Celular,E-mail,Instagram,Origem,Valor,Etapa,Vendedor,Procedimento,utm_campaign,Obs',
    `${PREFIXO} Rica ${marca},(31) 99999-${s4},rica@exemplo.com,@rica,facebook,"R$ 1.500,00",qualificados,${emailDoProf},${procedimento},black-friday,Quer na sexta`,
    `${PREFIXO} Sem Etapa ${marca},(31) 98888-${s4},,,,,Perdidos,,,,`,
  ].join('\n'), 'utf-8')

  await como(browser, admin, async p => {
    await abrirArquivo(p, nome, arquivo)
    await p.getByRole('button', { name: 'Como contatos do CRM', exact: true }).click()
    await p.getByLabel('Criar oportunidade no funil').check()
    await p.getByLabel('Etapa', { exact: true }).selectOption(etapa)
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()

    await expect(p.getByLabel('Campo da coluna Instagram')).toHaveValue('social_media')
    await expect(p.getByLabel('Campo da coluna Origem')).toHaveValue('op_origem')
    await expect(p.getByLabel('Campo da coluna Vendedor')).toHaveValue('op_responsavel')
    await expect(p.getByLabel('Campo da coluna Etapa')).toHaveValue('op_etapa')
    await expect(p.getByLabel('Campo da coluna Procedimento')).toHaveValue('op_procedimentos')
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()

    // D2: a etapa que não se acha não recusa a linha — a oportunidade entra na da tela.
    const previa = p.locator('[data-previa]')
    await expect(previa).toContainText('2 linhas prontas')
    await expect(previa).toContainText('Etapa não encontrada no funil escolhido ("Perdidos"): a oportunidade entra na etapa escolhida na tela.')
    await p.getByRole('button', { name: /Importar 2 linhas/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  expect(await importacao(nome)).toMatchObject({ novas: 2, oportunidades: 2, com_erro: 0 })
  const { data: semEtapa } = await db().from('leads').select('crm_stage_id').eq('tenant_id', outra.tenantId).eq('name', `${PREFIXO} Sem Etapa ${marca}`).single()
  expect(semEtapa).toMatchObject({ crm_stage_id: etapa })

  const { data: pessoa } = await db().from('contacts').select('id, email, social_media')
    .eq('tenant_id', outra.tenantId).eq('name', `${PREFIXO} Rica ${marca}`).single()
  expect(pessoa).toMatchObject({ email: 'rica@exemplo.com', social_media: '@rica' })
  const { data: lead } = await db().from('leads')
    .select('id, email, social_media, source, value, crm_stage_id, owner_id, notes, utm_campaign, contato_id')
    .eq('tenant_id', outra.tenantId).eq('name', `${PREFIXO} Rica ${marca}`).single()
  expect(lead).toMatchObject({
    email: 'rica@exemplo.com', social_media: '@rica', source: 'Meta Ads', crm_stage_id: etapa2,
    owner_id: outra.professionalId, notes: 'Quer na sexta', utm_campaign: 'black-friday', contato_id: pessoa!.id,
  })
  expect(Number(lead!.value)).toBe(1500)
  const { data: procs } = await db().from('lead_procedures').select('procedure_id').eq('lead_id', lead!.id)
  expect(procs).toEqual([{ procedure_id: outra.procedureId }])
})

// A unidade é a dos PACOTES de antes (pedido de 18/11: a ficha é da rede —
// H5/H16 —, e a pergunta só aparece com a coluna do pacote, rotulada assim).
test('clientes com o pacote de antes na unidade de cada linha, e a situação', async ({ browser }) => {
  const nome = `unidades-${marca}.csv`
  const s4 = sufixo.slice(-4)
  const proc = (await db().from('procedures').select('name').eq('id', outra.procedureId).single()).data!.name as string
  const arquivo = csv1252([
    'Nome;Celular;Pacote;Unidade;Situação',
    `${PREFIXO} Nortista ${marca};(51) 99999-${s4};"${proc}; 4; 1";${NORTE.toLowerCase()};Inativo`,
    `${PREFIXO} Padrão ${marca};(51) 98888-${s4};"${proc}; 4; 1";;Ativo`,
    `${PREFIXO} Marciano ${marca};(51) 97777-${s4};"${proc}; 4; 1";Marte;`,
  ].join('\r\n'))

  await como(browser, admin, async p => {
    await abrirArquivo(p, nome, arquivo)
    await p.getByRole('button', { name: 'Como clientes', exact: true }).click()
    await expect(p.locator('#importar-unidade'), 'no passo do arquivo, a unidade não se pergunta').toHaveCount(0)
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await expect(p.getByLabel('Campo da coluna Pacote')).toHaveValue('pacote')
    await expect(p.getByLabel('Campo da coluna Unidade')).toHaveValue('unidade')
    await expect(p.getByLabel('Campo da coluna Situação')).toHaveValue('ativo')
    // Com a coluna do pacote, a pergunta aparece — e é a dos pacotes.
    const continuar = p.getByRole('button', { name: 'Continuar', exact: true })
    await expect(continuar, 'sem a unidade dos pacotes, não segue').toBeDisabled()
    await p.getByLabel('Unidade dos pacotes de antes', { exact: true }).selectOption({ label: unidadeNome })
    await continuar.click()
    // D2: a unidade que não se acha não recusa a linha — o pacote vai para a da tela.
    const previa = p.locator('[data-previa]')
    await expect(previa).toContainText('3 linhas prontas')
    await expect(previa).toContainText('Unidade não encontrada ("Marte"): o pacote de antes vai para a unidade escolhida na tela.')
    await p.getByRole('button', { name: /Importar 3 linhas/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  const fichaEPacote = async (rotulo: string) => {
    const { data: ficha } = await db().from('clients').select('id, is_active, tags')
      .eq('tenant_id', outra.tenantId).eq('name', `${PREFIXO} ${rotulo} ${marca}`).single()
    const { data: pacotes } = await db().from('client_packages').select('branch_id, de_fora').eq('client_id', ficha!.id)
    return { ficha: ficha!, pacotes: pacotes ?? [] }
  }
  const marciano = await fichaEPacote('Marciano')
  expect(marciano.pacotes).toEqual([{ branch_id: outra.branchId, de_fora: true }])

  const nortista = await fichaEPacote('Nortista')
  expect(nortista.pacotes).toEqual([{ branch_id: unidadeNorte, de_fora: true }])
  expect(nortista.ficha).toMatchObject({ is_active: false })
  expect(nortista.ficha.tags ?? [], 'sem tag de unidade (T1)').toEqual([])
  const padrao = await fichaEPacote('Padrão')
  expect(padrao.pacotes).toEqual([{ branch_id: outra.branchId, de_fora: true }])
  expect(padrao.ficha).toMatchObject({ is_active: true })
  expect(padrao.ficha.tags ?? [], 'sem tag de unidade (T1)').toEqual([])
})

// A importação é só da Admin da rede (18/11); o "só os meus" que este caso também levava saiu (SM1, 2026-11-23).
test('o CRM em Gerenciar, sem ser a Admin da rede, não importa nem distribui leads pela planilha', async ({ browser }) => {
  await como(browser, doCrm, async p => {
    const r = await chamarAcao(p, 'actions/importacao.ts', 'importarContatos', '/admin/settings', [{
      destino: 'contatos', nomeArquivo: `distribui-${marca}.csv`, mapeamento: ['name', 'phone', 'op_responsavel'],
      linhas: [['X', '21955550000', `e2e-prof-imp${marca}@bellaris.invalid`]], oportunidade: { etapaId: etapa },
    }])
    expect(r.texto).toContain('Esta configuração é só da Admin da rede.')
  })
  expect(await importacao(`distribui-${marca}.csv`)).toBeUndefined()
})

// A10 da 51ª (IM-06, IM-12): a prévia diz o que vai acontecer. A linha que não
// cria card — a pessoa já tem oportunidade aberta no funil, ou uma linha
// anterior dela cria o card — não mostra os avisos do card, e o destino diz por quê.
test('A10 da 51ª: a prévia não mostra os avisos do card na linha que não cria card, e o destino diz por quê', async ({ browser }) => {
  const s4 = sufixo.slice(-4)
  const ana = `${PREFIXO} Ana Card ${marca}`
  const bia = `${PREFIXO} Bia Card ${marca}`
  const primeiro = `card-1-${marca}.csv`
  const segundo = `card-2-${marca}.csv`
  const comCard = async (p: Page, nome: string, arquivo: Buffer) => {
    await abrirArquivo(p, nome, arquivo)
    await p.getByRole('button', { name: 'Como contatos do CRM', exact: true }).click()
    await p.getByLabel('Criar oportunidade no funil').check()
    await p.getByLabel('Etapa', { exact: true }).selectOption(etapa)
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
    await p.getByRole('button', { name: 'Continuar', exact: true }).click()
  }
  await como(browser, admin, async p => {
    await comCard(p, primeiro, Buffer.from(`Nome,Celular\n${ana},(41) 97777-${s4}\n`, 'utf-8'))
    await p.getByRole('button', { name: /Importar 1 linha/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  expect(await importacao(primeiro)).toMatchObject({ novas: 1, oportunidades: 1 })

  await como(browser, admin, async p => {
    await comCard(p, segundo, Buffer.from([
      'Nome,Celular,Valor',
      `${ana},(41) 97777-${s4},aaa`,
      `${bia},(41) 96666-${s4},bbb`,
      `${bia},(41) 96666-${s4},ccc`,
    ].join('\n'), 'utf-8'))
    const previa = p.locator('[data-previa]')
    const destino = (n: number) => previa.locator('[data-amostra-da-importacao] li').nth(n).locator('[data-destino-da-linha]')
    await expect(destino(0)).toContainText('já tem oportunidade aberta neste funil')
    await expect(destino(2)).toContainText('junta com a linha 3 (o mesmo telefone)')
    const avisos = previa.locator('[data-importadas-com-aviso]')
    await expect(avisos).toContainText(`${bia}: Valor ilegível ("bbb"): a oportunidade entra sem o valor.`)
    await expect(avisos).not.toContainText('"aaa"')
    await expect(avisos).not.toContainText('"ccc"')
    await p.getByRole('button', { name: /Importar 3 linhas/ }).click()
    await expect(p.locator('[data-importacao]')).toContainText('Concluída', { timeout: 60_000 })
  })
  expect(await importacao(segundo)).toMatchObject({ oportunidades: 1, com_erro: 0 })
})

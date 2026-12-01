import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { chamarAcao } from './apoio/acao-direta'

/**
 * D1 da 57ª simulação (AU-02, GT-04, FI-11): a ficha de saúde respondida pela
 * cliente pelo link virava aviso à profissional e não virava o fato "Ficha de
 * saúde respondida" (`anamnese.respondida`), e a automação que começa por ele
 * nunca disparava. O fato nasce uma vez por resposta (a chave é o
 * pré-atendimento), da cliente, sem conteúdo clínico; a equipe gravando a
 * ficha depois não emite outro por esse caminho; e sem automação ligada nada
 * executa (princípio 6).
 */

const marca = Date.now().toString(36)
const db = () => banco()
const CPF = '39053344705'
const ip = (n: number) => ({ 'x-real-ip': `198.51.100.${(30 + n + Math.floor(Math.random() * 90)) % 255}` })
const RESPOSTAS = { allergies: 'Não', isPregnantOrBreastfeeding: 'Não', medications: 'Nenhum', healthConditions: 'Nenhuma' }

test.describe('a ficha de saúde respondida pela cliente vira o fato', () => {
  let D: OutraRede
  let equipe: MembroDeTeste

  test.beforeAll(async () => {
    D = await criarOutraRede(`fv${marca}`)
    await db().from('tenants').update({ pre_atendimento_envio: true }).eq('id', D.tenantId)
    equipe = await criarMembro(`fve${marca}`, { tenant: D.tenantId, permissoes: [
      { modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'medical_records', nivel: 'MANAGE' },
    ] })
  })
  test.afterAll(async () => { await equipe?.limpar(); await D?.limpar() })

  test('pelo link: um fato, da cliente, com a chave do pré-atendimento; responder de novo e a equipe gravar não fazem outro', async ({ browser }) => {
    const cliente = await D.criarCliente('Fato')
    expect((await db().from('clients').update({ document: CPF }).eq('id', cliente)).error).toBeNull()
    const { data: ap, error } = await db().from('appointments').insert({
      branch_id: D.branchId, client_id: cliente, procedure_id: D.procedureId, professional_id: D.professionalId,
      status: 'SCHEDULED', source: 'INTERNAL', scheduled_at: new Date(Date.now() + 2 * 24 * 3600_000).toISOString(), duration_min: 30, price: 0,
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    const agendamento = ap!.id
    const pre = (await db().from('pre_atendimentos').select('id').eq('client_id', cliente).eq('status', 'PENDENTE').single<{ id: string }>()).data!
    expect(pre, 'o agendamento abriu a ficha pendente').toBeTruthy()

    const ctx = await browser.newContext({ storageState: equipe.estado })
    const page = await ctx.newPage()
    try {
      const r = await chamarAcao(page, 'actions/pre-atendimento.ts', 'gerarLinkDoPreAtendimento', '/admin/agenda', [agendamento])
      const token = /\/pre-atendimento\/([A-Za-z0-9_-]{43})/.exec(r.texto)?.[1] ?? ''
      expect(token, 'a action devolve o link').not.toBe('')

      const fatos = async () => (await db().from('domain_events')
        .select('entidade_id, branch_id, ator_tipo, ator_id, chave, dados')
        .eq('tenant_id', D.tenantId).eq('nome', 'anamnese.respondida')).data ?? []
      expect(await fatos(), 'antes da resposta, nenhum').toHaveLength(0)

      const resposta = await page.request.post('/api/pre-atendimento/responder', { data: { token, cpf: CPF, respostas: RESPOSTAS }, headers: ip(1) })
      expect(resposta.status(), await resposta.text()).toBe(200)

      await expect.poll(async () => (await fatos()).length, { message: 'a resposta da cliente vira o fato' }).toBe(1)
      const [fato] = await fatos()
      expect(fato).toMatchObject({
        entidade_id: agendamento, branch_id: D.branchId, ator_tipo: 'cliente', ator_id: cliente,
        chave: `anamnese.respondida:${pre.id}`,
      })
      // GT-04: nada das respostas no fato.
      expect(Object.keys(fato!.dados as Record<string, unknown>).sort()).toEqual(['agendamentoId', 'clienteId', 'clienteNome', 'referencia'])
      expect(JSON.stringify(fato!.dados)).not.toContain('Nenhum')

      const deNovo = await page.request.post('/api/pre-atendimento/responder', { data: { token, cpf: CPF, respostas: RESPOSTAS }, headers: ip(2) })
      expect(deNovo.status(), 'o link usado não grava de novo').toBe(410)

      // A equipe grava a ficha de saúde (outra resposta, na clínica): não sai outro fato da cliente.
      const equipeGrava = await chamarAcao(page, 'actions/pre-atendimento.ts', 'salvarAnamneseGeral', '/admin/clients',
        [{ clientId: cliente, respostas: { ...RESPOSTAS, medications: `Losartana ${marca}` } }])
      expect(equipeGrava.texto).not.toContain('error')
      expect(await fatos(), 'continua um fato só').toHaveLength(1)

      // Princípio 6: sem automação ligada, o fato não executa nada.
      const { data: execucoes } = await db().from('automation_runs').select('id').eq('tenant_id', D.tenantId)
      expect(execucoes ?? []).toHaveLength(0)
    } finally {
      await ctx.close()
    }
  })
})

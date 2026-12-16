import { test, expect, type Browser } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { diaEmQueAUnidadeAbre } from './apoio/datas'

/**
 * NE-04 (docs/catalogo/whatsapp-push.md): "Quem causou o fato não recebe o
 * aviso dele." Agendar, remarcar e cancelar já tiravam quem fez; a chegada
 * marcada por quem atende, a troca de profissional e o repasse, não
 * (Conferência 2, etapa 11, 16/12). Cada caso tem o controle: feito por outra
 * pessoa, o aviso chega.
 */
const marca = Date.now().toString(36)
const db = () => banco()
const DIA = diaEmQueAUnidadeAbre(3)
const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
let rede: OutraRede | null = null
let slug = ''
let ana: MembroDeTeste | null = null
let bia: MembroDeTeste | null = null
let sai: MembroDeTeste | null = null

async function acao(browser: Browser, quem: MembroDeTeste, funcao: string, args: unknown[]) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { return await chamarAcao(await ctx.newPage(), 'actions/appointments.ts', funcao, `/${slug}/agenda`, args) }
  finally { await ctx.close() }
}
async function agendamento(quemAtende: MembroDeTeste, dia: string, hora: string) {
  const clientId = await rede!.criarCliente(`C${hora.replace(':', '')}`)
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: clientId, professional_id: quemAtende.userId, procedure_id: rede!.procedureId,
    scheduled_at: new Date(`${dia}T${hora}:00-03:00`).toISOString(), duration_min: 30, price: 0, status: 'CONFIRMED',
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const avisos = async (quem: MembroDeTeste, id: string) => {
  const { data, error } = await db().from('user_notifications').select('type').eq('user_id', quem.userId).eq('data->>appointment_id', id)
  expect(error).toBeNull()
  return data!.map(a => a.type).sort()
}
/** Os avisos saem em `after()`: só depois de um controle chegar é que a ausência prova algo. */
const respiro = () => new Promise(r => setTimeout(r, 2000))

test.beforeAll(async () => {
  rede = await criarOutraRede(`qc${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const membro = (nome: string) => criarMembro(`${nome}${marca}`, {
    tenant: rede!.tenantId, branchId: rede!.branchId, rotulo: nome, atendeEm: [rede!.branchId],
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'team', nivel: 'MANAGE' }],
  })
  ana = await membro('qca'); bia = await membro('qcb'); sai = await membro('qcs')
})
test.afterAll(async () => { await ana?.limpar(); await bia?.limpar(); await sai?.limpar(); await rede?.limpar() })

test('NE-04: a chegada avisa quem atende, menos quando foi ela quem marcou', async ({ browser }) => {
  const dela = await agendamento(ana!, HOJE, '13:00')
  const porOutra = await agendamento(ana!, HOJE, '14:00')
  await acao(browser, ana!, 'checkinAppointment', [dela, slug])
  await acao(browser, bia!, 'checkinAppointment', [porOutra, slug])
  await expect.poll(() => avisos(ana!, porOutra), { message: 'controle: marcada por outra pessoa' }).toEqual(['client_checkin'])
  await respiro()
  expect((await db().from('appointments').select('status').eq('id', dela).single()).data!.status).toBe('ARRIVED')
  expect(await avisos(ana!, dela), 'marcada por ela').toEqual([])
})

test('NE-04: a troca de profissional avisa a outra pessoa, não quem trocou', async ({ browser }) => {
  const puxado = await agendamento(bia!, DIA, '10:00')
  const passado = await agendamento(ana!, DIA, '11:00')
  await acao(browser, ana!, 'reassignProfessional', [puxado, ana!.userId, slug])
  await acao(browser, ana!, 'reassignProfessional', [passado, bia!.userId, slug])
  await expect.poll(() => avisos(bia!, puxado), { message: 'saiu da agenda dela' }).toEqual(['appointment_reassigned'])
  await expect.poll(() => avisos(bia!, passado), { message: 'entrou na agenda dela' }).toEqual(['appointment_new'])
  await respiro()
  expect(await avisos(ana!, puxado), 'quem puxou para si').toEqual([])
  expect(await avisos(ana!, passado), 'quem passou adiante').toEqual([])
})

test('NE-04: o repasse ao desativar avisa quem recebeu o horário, não quem repassou para si', async ({ browser }) => {
  const paraSi = await agendamento(sai!, DIA, '15:00')
  const paraBia = await agendamento(sai!, DIA, '16:00')
  const ctx = await browser.newContext({ storageState: ana!.estado })
  try {
    await chamarAcao(await ctx.newPage(), 'actions/team.ts', 'deactivateTeamMember', `/${slug}/equipe`, [sai!.userId, `/${slug}/equipe`, {
      agendamentos: [{ id: paraSi, para: ana!.userId }, { id: paraBia, para: bia!.userId }], cancelar: [], oportunidades: [],
    }])
  } finally { await ctx.close() }
  await expect.poll(() => avisos(bia!, paraBia), { message: 'controle: o horário que foi para outra pessoa' }).toEqual(['appointment_new'])
  await respiro()
  expect((await db().from('appointments').select('professional_id').eq('id', paraSi).single()).data!.professional_id).toBe(ana!.userId)
  expect(await avisos(ana!, paraSi)).toEqual([])
})

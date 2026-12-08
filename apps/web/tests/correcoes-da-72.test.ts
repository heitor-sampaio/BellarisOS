import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { TenantContext } from '@estetica-os/types'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 30_000 })

/**
 * As correções da 72ª simulação (2026-12-08).
 *
 * D1 (plataforma AD-23, AD-02): a sessão do plano de Cassilândia ligada a um
 * agendamento de Chapadão, numa gravação só dela, sumia do filtro de Chapadão:
 * o banco só trazia as linhas gravadas com Chapadão, e a sessão é gravada com a
 * unidade do plano. A prova de ponta a ponta é
 * `e2e/auditoria-sessao-do-plano-no-filtro-da-unidade-da-72.spec.ts`.
 * D2 (indicadores FU-05, FU-04; princípio 3): a janela "Exportar dados (LGPD)"
 * da ficha, no portal de Cassilândia, dava a hora no relógio de Campo Grande,
 * sem dizer qual, e o PDF do mesmo pedido, no da rede (Brasília).
 * A1 (plataforma CU-03; automacoes QM-02): o editor da automação, a quem só vê,
 * não dizia "Esta configuração é só da Admin da rede." nem o "Quem muda"; o
 * detalhe da campanha também não.
 * A2 (atendimento PL-19; D4 da 68ª): "Cancelar o plano Plano de tratamento?".
 * A3 (princípio 7, "intuitivo não é explicativo"; commit 66921c1d): o "Criar o
 * acesso ao app" desligado trazia um parágrafo sobre o depois.
 * A4 (plataforma AD-25, AD-26): "Criou a assinatura do documento" saía "Da
 * rede", no relógio de Brasília, dentro da gravação de Cassilândia.
 */
const WEB = path.resolve(__dirname, '..')
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(WEB, ...p), 'utf8')
const sp = (s: string) => s.replace(/[  ]/g, ' ')

// A leitura da auditoria pelo cliente de serviço falso: guarda os filtros da consulta da auditoria.
const filtros: { metodo: string; args: unknown[] }[] = []
function construtor(tabela: string) {
  const q: Record<string, unknown> = {}
  const p: unknown = new Proxy(q, {
    get(_, prop: string) {
      if (prop === 'then') return (ok: (v: unknown) => void) => ok({ data: [], error: null })
      return (...args: unknown[]) => { if (tabela === 'auditoria') filtros.push({ metodo: prop, args }); return p }
    },
  })
  return p
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor, rpc: () => construtor('rpc') }) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDoRecorte: async () => 'America/Sao_Paulo', fusoDaRede: async () => 'America/Sao_Paulo' }))

describe('D1: o filtro de unidade traz do banco a sessão ligada a um agendamento', () => {
  it('a consulta filtrada pela unidade também lê as sessões do pacote e do plano ligadas a agendamento', async () => {
    filtros.length = 0
    const { lerAuditoria } = await import('@/lib/auditoria/leitura')
    const ctx = { isNetworkAdmin: true, permissions: { audit: 'MANAGE' }, tenantId: 't1', branchId: null, unidades: null, internalUserId: 'u1' } as unknown as TenantContext
    const unidade = '11111111-1111-4111-8111-111111111111'
    await lerAuditoria(ctx, { period: 'month', unidade }, { porGravacao: true })
    const or = filtros.filter(f => f.metodo === 'or').map(f => String(f.args[0]))
    expect(or.some(o => o.startsWith(`branch_id.eq.${unidade},`)
      && o.includes('and(tabela.in.(package_sessions,treatment_plan_sessions),colunas.cs.{appointment_id})'))).toBe(true)
  })
})

describe('D2: a exportação da ficha no relógio da rede', () => {
  it('em Cassilândia, a hora de Brasília diz o relógio; no relógio da rede, sem nota', async () => {
    const { quandoDoPacoteDaFicha } = await import('@/lib/lgpd/janela-da-exportacao')
    expect(sp(quandoDoPacoteDaFicha('2026-12-08T14:34:00.000Z', 'America/Sao_Paulo', 'America/Campo_Grande'))).toBe('08/12/2026, 11:34 (horário de Brasília)')
    expect(sp(quandoDoPacoteDaFicha('2026-12-08T14:34:00.000Z', 'America/Sao_Paulo', 'America/Sao_Paulo'))).toBe('08/12/2026, 11:34')
  })

  it('a ficha lê o fuso da rede, e a janela formata com ele', () => {
    expect(fonte('actions', 'lgpd.ts')).toMatch(/fuso: await fusoDaRede\(ctx\.tenantId\)/)
    const janela = fonte('components', 'branch', 'exportar-lgpd-da-ficha.tsx')
    expect(janela).toMatch(/quandoDoPacoteDaFicha\(pacote\.requestedAt, pacote\.fuso, fuso\)/)
    expect(janela).toMatch(/quandoDoPacoteDaFicha\(pacote\.expiresAt, pacote\.fuso, fuso\)/)
    expect(janela).not.toMatch(/formatDateTime\(pacote\./)
  })

  it('o pedido pelo app, no portal de outra unidade, também no relógio da rede', () => {
    expect(fonte('app', '[slug]', 'cliente', 'perfil', 'page.tsx')).toMatch(/<DataRequestCard requests=\{dataRequests\} fusoDaRede=\{/)
    const cartao = fonte('components', 'client-portal', 'data-request-card.tsx')
    expect(cartao).not.toMatch(/useFuso\(\)/)
  })
})

describe('A1: o editor da automação e o detalhe da campanha dizem quem muda', () => {
  it('o editor recebe e mostra o aviso', async () => {
    const pagina = fonte('app', 'admin', 'automacoes', '[id]', 'page.tsx')
    expect(pagina).toMatch(/avisoDaRede=\{!mexeNaConfigDaRede\(ctx\) \? CONFIG_DA_REDE : null\}/)
    expect(pagina).toMatch(/quemMuda=\{quemMuda\}/)
    expect(pagina).toMatch(/adminsAtivasDaRede\(ctx\.tenantId!\)/)
    expect(fonte('components', 'admin', 'automacoes', 'editor.tsx')).toMatch(/<AvisoDaConfigDaRede /)
  })

  it('o detalhe da campanha mostra o aviso a quem não muda', () => {
    const pagina = fonte('app', 'admin', 'notificacoes', '[id]', 'page.tsx')
    expect(pagina).toMatch(/<AvisoDaConfigDaRede /)
    expect(pagina).toMatch(/adminsAtivasDaRede\(ctx\.tenantId!\)/)
  })
})

describe('A2: a prévia do cancelamento do plano chama o plano pelo nome', () => {
  it('previaDoCancelamentoDoPlano dá à prévia o nome pela régua (nomeDoPlano)', () => {
    const acao = fonte('actions', 'treatment-plans.ts')
    const corpo = acao.slice(acao.indexOf('export async function previaDoCancelamentoDoPlano'), acao.indexOf('export async function', acao.indexOf('export async function previaDoCancelamentoDoPlano') + 10))
    expect(corpo).toMatch(/pacote: await nomeDoPlanoPeloId\(admin, plano\.id\)/)
  })
})

describe('A3: o "Criar o acesso ao app" desligado diz só o motivo', () => {
  it('sem a frase do depois', () => {
    const form = fonte('components', 'branch', 'client-form.tsx')
    expect(form).not.toMatch(/Sem eles, a cliente é cadastrada sem o/)
    expect(form).toMatch(/precisa do e-mail e de um documento \(CPF, passaporte ou RNE\)\.?<\/>/)
  })
})

describe('A4: a assinatura colhida na tela leva a unidade da gravação', () => {
  let id = 9000
  const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
    id: id--, criado_em: '2026-12-08T14:18:00.000Z', branch_id: null, client_id: 'c2', tabela: 'issued_documents', operacao: 'editou',
    registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'uL', ator_nome: 'Lindaura', ator_tipo: 'membro',
    incompleto: false, ...x,
  })
  const nomes = {
    clientes: { c2: 'C02' }, membros: {}, unidades: { bC: 'Saputá Cassilândia' },
    fusos: { bC: 'America/Campo_Grande' }, fusoDaRede: 'America/Sao_Paulo',
  } as unknown as NomesDaAuditoria
  const colheu = [
    r({ tabela: 'issued_documents', branch_id: 'bC', registro_id: 'd1', colunas: ['signed_at', 'status'], antes: { status: 'PENDENTE' }, depois: { status: 'ASSINADO' } }),
    r({ tabela: 'document_signatures', operacao: 'criou', registro_id: 's1' }),
  ]

  it('na tela e no CSV, Cassilândia, no relógio de Campo Grande', async () => {
    const { gruposDaAuditoria, linhasDoCsvDaAuditoria } = await import('@/lib/auditoria/frase')
    const [g] = gruposDaAuditoria(colheu, nomes, '/admin/auditoria', null)
    expect(g!.detalhes.map(d => d.unidade)).toEqual(['Saputá Cassilândia', 'Saputá Cassilândia'])
    expect(new Set(g!.detalhes.map(d => d.relogio))).toEqual(new Set(['horário de Campo Grande']))
    expect(linhasDoCsvDaAuditoria(colheu, nomes).map(l => l.unidade)).not.toContain('Da rede')
  })
})

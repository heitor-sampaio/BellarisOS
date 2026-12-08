import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { TenantContext } from '@estetica-os/types'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

vi.setConfig({ testTimeout: 30_000 })

/**
 * As correções da 73ª simulação (2026-12-08).
 *
 * D1 (atendimento PT-17): o planejamento criado e salvo sem ponto na aba
 * Planejamento → Injetáveis da sessão não entrava na pergunta do Finalizar.
 * D2 (fidelidade SA-03; §14): o ajuste de pontos no portal de Santa Rita
 * oferecia Alto Araguaia a quem só alcança Santa Rita.
 * D3 (plataforma CU-03, R91): a comissão do procedimento (e a do pacote e a do
 * produto) pelo formulário recusava com a frase antiga.
 * D4 (plataforma AD-23, AD-26): o voucher usado em Alto Araguaia saía na
 * unidade em que nasceu (Santa Rita), no relógio dela.
 * D5 (indicadores FU-04): "Remarcado de…" gravado no relógio de Brasília e
 * lido numa tela de Cuiabá, sem dizer qual.
 * D6 (PL-19, princípio 3): o plano sem nome era "Plano de tratamento" no plano
 * aberto e no relatório de Vendas.
 * A1 (vendas-financeiro PV-16): o "Receber o plano" fechava sem dizer o que entrou.
 * A2 (princípio 3; DP-01, DD-02): o aviso "o contrato sai sem esse documento"
 * com a Documentação travada em "Faltam dados".
 * A3 (AT-20; princípio 3): a desistência pedia "registre aqui" a quem não tem o campo.
 * A4 (AG-24): o concluído da Minha agenda sem a hora real.
 * A5 (AD-21, R39): "Mudou os acessos dos cargos", sem o nome, quando a gravação apagou abas.
 * A6 (fidelidade PG-02): com o programa desligado, o modelo "Pontos de
 * fidelidade" e o tipo de campanha "Pontos" à vista.
 */
const WEB = path.resolve(__dirname, '..')
const RAIZ = path.resolve(WEB, '..', '..')
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(WEB, ...p), 'utf8')
const sp = (s: string) => s.replace(/[  ]/g, ' ')

describe('D1: o planejamento aberto na aba Injetáveis da sessão entra na pergunta do Finalizar', () => {
  it('o painel avisa a sessão do planejamento aberto, e a janela pergunta por ele', () => {
    expect(fonte('components', 'branch', 'painel-planejamento.tsx')).toMatch(/onAbrirInjetavel\?\.\(id\)/)
    const sessao = fonte('components', 'branch', 'appointment-session.tsx')
    expect(sessao).toMatch(/onAbrirInjetavel=\{/)
    expect(sessao).toMatch(/planejamentosDaSessao=\{/)
    expect(sessao).toMatch(/\.\.\.\(chaveDaSessao \? chaveDaSessao\.split\(','\) : \[\]\)[\s\S]{0,40}perguntaDoPlanejamentoVazioDaTela\(appointmentId, planejamentos,/)
  })
})

describe('D2: o ajuste de pontos no portal da unidade é dela', () => {
  it('a unidade só se escolhe sem a unidade do portal', () => {
    expect(fonte('components', 'branch', 'fidelidade-do-cliente.tsx')).toMatch(/\{!unidadePadrao && branches\.length > 1 && \(/)
  })
})

describe('D3: a comissão pelo formulário recusa com a frase da Admin da rede (R91)', () => {
  const quemNaoEAdmin = {
    isNetworkAdmin: false, permissions: { financial: 'MANAGE', procedures: 'MANAGE' }, tenantId: 't1', branchId: null, unidades: null,
    recursos: ['comissoes'],
  } as unknown as TenantContext

  it('procedimento e produto', async () => {
    const { comissaoDoFormulario, comissaoDoProdutoNoFormulario } = await import('@/lib/comissoes/gravacao')
    const { CONFIG_DA_REDE } = await import('@/lib/configuracao-da-rede')
    const f = new FormData()
    f.set('comissao', JSON.stringify({ modo: 'GERAL', geral: { tipo: 'PERCENTAGE', valor: 90 } }))
    expect(comissaoDoFormulario(quemNaoEAdmin, f).error).toBe(CONFIG_DA_REDE)
    const g = new FormData()
    g.set('comissao', JSON.stringify({ tipo: 'PERCENTAGE', valor: 10 }))
    expect(comissaoDoProdutoNoFormulario(quemNaoEAdmin, g).error).toBe(CONFIG_DA_REDE)
  })

  it('pacote', () => {
    expect(fonte('actions', 'pacotes.ts')).not.toMatch(/Seu cargo não muda a comissão dos pacotes/)
  })
})

describe('D4 e A5: a Auditoria', () => {
  let id = 9000
  const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
    id: id--, criado_em: '2026-12-08T17:00:00.000Z', branch_id: null, client_id: 'c4', tabela: 'financial_transactions', operacao: 'criou',
    registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'uA', ator_nome: 'Arlinda', ator_tipo: 'membro',
    incompleto: false, ...x,
  })

  it('D4: o voucher usado no recebimento de Alto Araguaia leva a unidade e o relógio da gravação', async () => {
    const { gruposDaAuditoria, linhasDoCsvDaAuditoria } = await import('@/lib/auditoria/frase')
    const nomes = {
      clientes: { c4: 'C04' }, membros: {}, unidades: { bAA: 'Embaúba Alto Araguaia', bSR: 'Embaúba Santa Rita' },
      fusos: { bAA: 'America/Cuiaba', bSR: 'America/Sao_Paulo' }, fusoDaRede: 'America/Sao_Paulo',
    } as unknown as NomesDaAuditoria
    const gravacao = [
      r({ tabela: 'financial_transactions', branch_id: 'bAA', registro_id: 'f1',
        depois: { type: 'INCOME', amount: 150, paid_at: '2026-12-08T17:00:00.000Z', payment_method: 'PIX', is_paid: true } }),
      r({ tabela: 'loyalty_vouchers', operacao: 'editou', branch_id: 'bSR', registro_id: 'v1', colunas: ['status', 'used_at'],
        antes: { status: 'DISPONIVEL', name: 'Desconto R$ 20' }, depois: { status: 'USADO', name: 'Desconto R$ 20', used_at: '2026-12-08T17:00:00.000Z' } }),
    ]
    const [g] = gruposDaAuditoria(gravacao, nomes, '/admin/auditoria', null)
    expect(g!.detalhes.map(d => d.unidade)).toEqual(['Embaúba Alto Araguaia', 'Embaúba Alto Araguaia'])
    expect(linhasDoCsvDaAuditoria(gravacao, nomes).map(l => l.unidade)).not.toContain('Embaúba Santa Rita')
  })

  it('A5: a matriz salva que apagou abas diz o cargo pelas permissões da mesma gravação', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const nomes = {
      clientes: {}, membros: {}, unidades: {}, fusos: {}, fusoDaRede: 'America/Sao_Paulo', cargos: { p1: 'Financeiro', p2: 'Financeiro' },
    } as unknown as NomesDaAuditoria
    const gravacao = [
      r({ tabela: 'role_permissions', operacao: 'editou', client_id: null, registro_id: 'p1', colunas: ['level'], antes: { level: 'VIEW' }, depois: { level: 'MANAGE' } }),
      r({ tabela: 'role_permissions', operacao: 'criou', client_id: null, registro_id: 'p2' }),
      r({ tabela: 'role_report_tabs', operacao: 'apagou', client_id: null, registro_id: 'a1' }),
      r({ tabela: 'role_report_tabs', operacao: 'apagou', client_id: null, registro_id: 'a2' }),
    ]
    const [g] = gruposDaAuditoria(gravacao, nomes, '/admin/auditoria', null)
    expect(g!.oQue).toMatch(/^Mudou os acessos do cargo Financeiro \(/)
  })
})

describe('D5: a remarcação no relógio da tela que a mostra', () => {
  it('refaz o texto pelo horário gravado, no relógio pedido', async () => {
    const { rotuloDaAcao } = await import('@/lib/clients/historico-do-agendamento')
    const gravado = 'Remarcado de 08/12, 21:30 para 09/12, 09:00'
    const metadata = { de_scheduled_at: '2026-12-09T00:30:00.000Z', scheduled_at: '2026-12-09T12:00:00.000Z' }
    expect(sp(rotuloDaAcao('RESCHEDULED', gravado, { metadata, fuso: 'America/Cuiaba' }))).toBe('Remarcado de 08/12, 20:30 para 09/12, 08:00')
    expect(sp(rotuloDaAcao('RESCHEDULED', 'Remarcado pela cliente no app de 08/12, 21:30 para 09/12, 09:00', { metadata, fuso: 'America/Cuiaba' })))
      .toBe('Remarcado pela cliente no app de 08/12, 20:30 para 09/12, 08:00')
    // Sem o horário gravado (a de antes da A2 da 31ª), o texto como está.
    expect(rotuloDaAcao('RESCHEDULED', gravado, { metadata: null, fuso: 'America/Cuiaba' })).toBe(gravado)
  })

  it('a janela, a sessão e a ficha passam o horário gravado e o relógio', () => {
    expect(fonte('actions', 'historico-do-agendamento.ts')).toMatch(/rotuloDaAcao\(l\.action, l\.description, \{ metadata: l\.metadata, fuso/)
    expect(fonte('components', 'branch', 'appointment-sheet.tsx')).toMatch(/historicoDoAgendamento\(appointment\.id, fuso\)/)
    expect(fonte('app', '_shared', 'sessao-de-atendimento.tsx')).toMatch(/rotuloDaAcao\(h\.action, h\.description, \{ metadata: h\.metadata, fuso/)
    expect(fonte('lib', 'clients', 'autores-do-historico.ts')).toMatch(/remarcacoesDosAgendamentos\(admin, ids\)/)
    for (const p of ['[slug]', 'admin']) {
      expect(fonte('app', p, 'clients', '[id]', 'page.tsx')).toMatch(/eventosDeRemarcacao\(historicoDosAg,[\s\S]{0,400}fusoDoEvento/)
    }
  })
})

describe('D6: o plano sem nome se chama pelos procedimentos', () => {
  it('no plano aberto', () => {
    const acao = fonte('actions', 'treatment-plans.ts')
    const corpo = acao.slice(acao.indexOf('export async function getCabecalhoDoPlano'), acao.indexOf('export async function', acao.indexOf('export async function getCabecalhoDoPlano') + 10))
    expect(corpo).toMatch(/nome: +await nomeDoPlanoPeloId\(admin, data\.id as string\)/)
  })

  it('no relatório de Vendas (a metrics_vendas)', () => {
    const dir = path.resolve(RAIZ, 'supabase', 'migrations')
    const mig = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
      .map(f => fs.readFileSync(path.resolve(dir, f), 'utf8'))
      .filter(t => t.includes('public.metrics_vendas('))
    expect(mig.at(-1)).toMatch(/'PLANO', rec\.em, private\.nome_do_plano\(tp\.id, tp\.name\)/)
  })
})

describe('A1: o "Receber o plano" diz o que entrou', () => {
  it('o PDV mostra o recebido da comanda do plano, como a do atendimento', () => {
    expect(fonte('app', '_shared', 'pdv.tsx')).toMatch(/recebida\.origem === 'ATENDIMENTO' \|\| recebida\.origem === 'PLANO'/)
  })
})

describe('A2: com o contrato que pede o dado, a tela diz só o que falta', () => {
  it('o aviso do contrato do plano', async () => {
    const { avisoDoContratoDoPlano } = await import('@/lib/documentos/aviso-da-venda')
    expect(avisoDoContratoDoPlano({ titulo: 'Contrato do plano', faltando: ['CPF', 'Endereço'] }))
      .toBe('O contrato do plano (Contrato do plano) pede CPF e Endereço, que falta no cadastro.')
  })

  it('o checkout lê o que o contrato pede e não promete o contrato sem o documento', () => {
    expect(fonte('lib', 'documentos', 'falta-no-cadastro.ts')).toMatch(/export async function faltaParaOContratoDoPlano/)
    expect(fonte('lib', 'checkout', 'plano-para-checkout.ts')).toMatch(/contratoFaltaDados/)
    const wizard = fonte('components', 'branch', 'checkout-wizard.tsx')
    expect(wizard).toMatch(/plan\.contratoFaltaDados \? \(/)
    expect(wizard).toMatch(/avisoDoContratoDoPlano\(plan\.contratoFaltaDados\)/)
  })
})

describe('A3: a desistência sem o campo da intercorrência não pede para registrar', () => {
  it('o texto depende do campo', async () => {
    const { textoDaDesistencia } = await import('@/lib/atendimento/texto-da-desistencia')
    expect(textoDaDesistencia(true)).toMatch(/registre aqui/)
    expect(textoDaDesistencia(false)).not.toMatch(/registr/)
    expect(textoDaDesistencia(false)).toMatch(/sem comissão nem cobrança/)
    expect(fonte('components', 'branch', 'appointment-session.tsx')).toMatch(/textoDaDesistencia\(desistencia\.registraClinico\)/)
  })
})

describe('A4: o concluído da Minha agenda diz a hora real', () => {
  it('o cartão usa a hora real', () => {
    expect(fonte('components', 'branch', 'professional-agenda.tsx')).toMatch(/textoDoConcluido\(e\.start, e\.completedAt, e\.fusoDaUnidade \?\? fuso\)/)
  })
})

describe('A6: com a fidelidade desligada, nenhum sinal de pontos nas automações e nas campanhas', () => {
  it('o modelo de pontos e o tipo "Pontos" só com o programa ligado', async () => {
    const { modelosDaRede } = await import('@/lib/automacoes/modelos')
    expect(modelosDaRede(false).map(m => m.chave)).not.toContain('pontos-de-fidelidade')
    expect(modelosDaRede(true).map(m => m.chave)).toContain('pontos-de-fidelidade')
    expect(fonte('components', 'admin', 'automacoes', 'lista.tsx')).toMatch(/modelosDaRede\(fidelidadeLigada\)\.map/)
    expect(fonte('app', 'admin', 'automacoes', 'page.tsx')).toMatch(/fidelidadeLigada=\{/)
    const form = fonte('components', 'admin', 'notification-campaign-form.tsx')
    expect(form).toMatch(/fidelidadeLigada \|\| t\.value !== 'points_earned'/)
    for (const p of [['nova', 'page.tsx'], ['[id]', 'editar', 'page.tsx']]) {
      expect(fonte('app', 'admin', 'notificacoes', ...p)).toMatch(/fidelidadeLigada=\{/)
    }
  })
})

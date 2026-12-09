import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gruposDaAuditoria } from '@/lib/auditoria/frase'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/** As correções da 78ª simulação (2026-12-09). */
const raiz = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8')
const sp = (s: string) => s.replace(/ /g, ' ')

let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-09T14:01:09.123Z', branch_id: 'bN', client_id: 'cA', tabela: 'tags', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Celeste', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = { clientes: { cA: 'Ana Prado' }, membros: {}, unidades: { bN: 'Noronha' } }
const grupos = (rs: RegistroDaAuditoria[]) => gruposDaAuditoria(rs, nomes, '/admin/auditoria', null)

describe('D1 da 78ª: o aviso de sem cargo também no painel da UNIDADE (plataforma:CG-26; a D6 da 75ª)', () => {
  it('quem está sem cargo vê o aviso junto dos números da vista pessoal', () => {
    expect(ler('app/[slug]/dashboard/page.tsx')).toMatch(/\{\(!hasAnyWidget \|\| ctx\.semCargo\) && <DashboardEmptyState/)
  })
})

describe('D2 da 78ª: a venda paga com voucher não diz que ficou a receber (plataforma:AD-13, AD-16)', () => {
  it('o lançamento em aberto baixado na mesma gravação é recebido, e o voucher entra na frase', () => {
    const g = grupos([
      r({ tabela: 'financial_transactions', operacao: 'editou', registro_id: 'ft1', colunas: ['amount', 'paid_at', 'loyalty_discount'],
        antes: { amount: 300, paid_at: null, loyalty_discount: 0 },
        depois: { amount: 280, paid_at: '2026-12-09T14:01:09Z', loyalty_discount: 20, payment_method: 'PIX' } }),
      r({ tabela: 'loyalty_vouchers', operacao: 'editou', colunas: ['status', 'used_at'],
        antes: { status: 'ATIVO' }, depois: { status: 'USADO', name: 'Voucher R$ 20', type: 'DESCONTO_VALOR', discount_value: 20 } }),
      r({ tabela: 'procedure_sale_units' }),
      r({ tabela: 'procedure_sales', depois: { price: 300, quantity: 2 } }),
      r({ tabela: 'financial_transactions', registro_id: 'ft1',
        depois: { type: 'INCOME', amount: 300, payment_method: 'PIX', category: 'Serviços' } }),
    ])
    expect(sp(g[0]!.oQue)).toBe('Vendeu o pré-pago de 2 sessões (R$ 300,00), recebeu R$ 280,00 (Pix), com o Voucher R$ 20 — Ana Prado')
  })
})

describe('D3 da 78ª: o plano sem nome não sai como "Plano de tratamento Plano de tratamento" (atendimento:PL-19)', () => {
  it('o nome genérico com que o plano nasce não é o nome dele', () => {
    const g = grupos([r({ tabela: 'treatment_plans', registro_id: 'pl1', depois: { name: 'Plano de tratamento', status: 'DRAFT' } })])
    expect(sp(g[0]!.oQue)).not.toMatch(/plano de tratamento Plano de tratamento/)
  })
})

describe('D4 da 78ª: o extrato da comissão não fala de pontos com a fidelidade desligada (fidelidade:PG-02)', () => {
  it('a leitura do extrato só passa a regra dos pontos com a fidelidade ligada', () => {
    const l = ler('lib/comissoes/leitura.ts')
    expect(l).toMatch(/configDaRede\(r\.tenantId, admin\)/)
    expect(l).toMatch(/baseComPontos: !fidelidadeLigada \? null :/)
  })
})

describe('D5 da 78ª: o conceder crédito devolve { error } sem a permissão (CLAUDE.md §14)', () => {
  it('não lança dentro do useActionState', () => {
    const a = ler('actions/clients.ts')
    const corpo = a.slice(a.indexOf('export async function grantInternalCredit'), a.indexOf('async function concederCredito'))
    expect(corpo).not.toMatch(/assertPermission\(ctx, 'financial', 'MANAGE'\)/)
    expect(corpo).toMatch(/if \(!can\(ctx, 'financial', 'MANAGE'\)\) return \{ error:/)
  })
})

describe('A1 da 78ª: o cartão dos planos propostos diz os minutos (princípio 3)', () => {
  it('abaixo de uma hora, "há N min"', async () => {
    const { haQuantoTempo } = await import('@/lib/tempo-desde')
    const agora = new Date('2026-12-09T13:53:00Z').getTime()
    expect(haQuantoTempo('2026-12-09T13:14:00Z', agora)).toBe('há 39 min')
    expect(haQuantoTempo('2026-12-09T13:52:40Z', agora)).toBe('agora')
    expect(haQuantoTempo('2026-12-09T11:50:00Z', agora)).toBe('há 2h')
    expect(haQuantoTempo('2026-12-07T13:50:00Z', agora)).toBe('há 2d')
    expect(ler('components/admin/admin-dashboard-view.tsx')).toMatch(/haQuantoTempo\(p\.createdAt\)/)
  })
})

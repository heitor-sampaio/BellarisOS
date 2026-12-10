import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

// O primeiro import() de um núcleo carrega o Supabase.
vi.setConfig({ testTimeout: 30_000 })

/**
 * FP-02 (o Heitor, 13/11: "não existe pagamento sem forma de pagamento"): o
 * que se recebe agora não se confirma sem a forma. A receita lançada como Pago
 * no "Novo lançamento" é dinheiro recebido agora: o botão espera e o servidor
 * recusa ("Escolha a forma de pagamento."). A receita a receber (Pendente)
 * continua nascendo sem forma; a forma se escolhe quando o dinheiro entra.
 *
 * FN-06: o "Pagar" da conta fica no Financeiro, para quem o abre (o Financeiro
 * em Ver) e tem o PDV ou o Financeiro em Gerenciar; quem só tem o PDV dá baixa
 * no que passa pelo balcão e não paga conta da rede. A tela já escondia; o
 * servidor (`marcarPagoCore`, o mesmo da tela e do Copilot) pagava.
 */

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('o banco não devia ser chamado') } }))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('@/lib/auth', async orig => ({ ...(await orig<typeof import('@/lib/auth')>()), alcancaUnidade: () => true }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo',
  fusoDaRede: async () => 'America/Sao_Paulo',
  fusoDoRecorte: async () => 'America/Sao_Paulo',
}))
vi.mock('@/lib/financeiro/vezes-da-rede', () => ({ maquininhasDaRede: async () => [], recusaDasVezesDaRede: async () => null }))

/** Cada tabela devolve as linhas do cenário (com o `.eq` nos campos que a linha tem) e guarda o que se tentou gravar. */
function bancoFalso(tabelas: Record<string, Record<string, unknown>[]>) {
  const gravacoes: { tabela: string; op: string; dados?: unknown }[] = []
  const from = (tabela: string) => {
    const filtros: [string, unknown][] = []
    let unico = false
    const b: Record<string, unknown> = {}
    for (const op of ['select', 'ilike', 'is', 'order', 'limit', 'neq', 'or', 'not', 'in']) b[op] = () => b
    b.eq = (campo: string, valor: unknown) => { filtros.push([campo, valor]); return b }
    b.single = () => { unico = true; return b }
    b.maybeSingle = () => { unico = true; return b }
    for (const op of ['insert', 'update', 'upsert', 'delete']) b[op] = (dados?: unknown) => { gravacoes.push({ tabela, op, dados }); return b }
    b.then = (ok: (r: unknown) => unknown) => {
      const linhas = (tabelas[tabela] ?? []).filter(l => filtros.every(([c, v]) => !(c in l) || l[c] === v))
      return Promise.resolve({ data: unico ? linhas[0] ?? null : linhas, error: null }).then(ok)
    }
    return b
  }
  return { admin: { from } as never, gravacoes }
}

const UNIDADES = [{ id: 'b1', tenant_id: 't1', is_active: true }]
const contexto = (permissions: Record<string, string>) =>
  ({ tenantId: 't1', branchId: null, unidades: null, internalUserId: 'u1', userName: 'Bia', isNetworkAdmin: false, permissions }) as never
const FINANCEIRO = contexto({ financial: 'MANAGE' })

describe('FP-02: a receita paga do "Novo lançamento" pede a forma', () => {
  const base = { branchId: 'b1', tipo: 'INCOME' as const, categoria: 'Outro', descricao: 'Receita manual', valor: 12 }

  it('paga e sem forma: o servidor recusa, sem gravar', async () => {
    const { lancarCore } = await import('@/lib/financeiro/lancamento')
    const banco = bancoFalso({ branches: UNIDADES })
    expect(await lancarCore(banco.admin, FINANCEIRO, { ...base, pago: true, formaDePagamento: null })).toEqual({ error: 'Escolha a forma de pagamento.' })
    expect(await lancarCore(banco.admin, FINANCEIRO, { ...base, pago: true, formaDePagamento: '' })).toEqual({ error: 'Escolha a forma de pagamento.' })
    expect(banco.gravacoes).toEqual([])
  })

  it('paga com a forma: grava; a receber (Pendente) e a despesa paga sem forma: gravam como antes', async () => {
    const { lancarCore } = await import('@/lib/financeiro/lancamento')
    const banco = () => bancoFalso({ branches: UNIDADES, financial_transactions: [{ id: 'tx-1' }] })
    expect(await lancarCore(banco().admin, FINANCEIRO, { ...base, pago: true, formaDePagamento: 'PIX' })).toEqual({ id: 'tx-1' })
    expect(await lancarCore(banco().admin, FINANCEIRO, { ...base, pago: false, vencimento: '2026-12-20' })).toEqual({ id: 'tx-1' })
    expect(await lancarCore(banco().admin, FINANCEIRO, { ...base, tipo: 'EXPENSE', pago: true })).toEqual({ id: 'tx-1' })
  })

  it('a tela: o "Lançar" espera a forma na receita paga', () => {
    const modal = readFileSync(path.resolve(__dirname, '../components/branch/financial-transaction-modal.tsx'), 'utf8')
    expect(modal).toMatch(/const faltaAForma = type === 'INCOME' && isPaid && !formaDePagamento/)
    expect(modal).toMatch(/disabled=\{pending \|\| !!faltaAMaquininha \|\| faltaAForma\}/)
  })
})

describe('FN-06: quem só tem o PDV não paga conta da rede', () => {
  const lancamento = (type: 'INCOME' | 'EXPENSE') => ({
    id: 'tx-1', branch_id: 'b1', type, description: 'Conserto da cadeira', category: 'Manutenção', amount: 37,
    due_date: null, is_paid: false, notes: null, client_id: null, payment_method: null, branches: { tenant_id: 't1' },
  })

  it('a despesa: o PDV sem o Financeiro é recusado, sem gravar', async () => {
    const { marcarPagoCore } = await import('@/lib/financeiro/lancamento')
    const banco = bancoFalso({ financial_transactions: [lancamento('EXPENSE')] })
    const r = await marcarPagoCore(banco.admin, contexto({ cashier: 'MANAGE' }), 'tx-1', 'BOLETO')
    expect(r).toEqual({ error: 'Pagar uma conta é de quem abre o Financeiro.' })
    expect(banco.gravacoes).toEqual([])
  })

  it('a despesa: o PDV com o Financeiro em Ver paga; o Financeiro em Gerenciar paga', async () => {
    const { marcarPagoCore } = await import('@/lib/financeiro/lancamento')
    const permissoes: Record<string, string>[] = [{ cashier: 'MANAGE', financial: 'VIEW' }, { financial: 'MANAGE' }]
    for (const p of permissoes) {
      const banco = bancoFalso({ financial_transactions: [lancamento('EXPENSE')] })
      expect(await marcarPagoCore(banco.admin, contexto(p), 'tx-1', 'BOLETO'), JSON.stringify(p)).toEqual({ ok: true })
      expect(banco.gravacoes.map(g => g.op)).toEqual(['update'])
    }
  })

  it('a receita: o PDV sem o Financeiro segue recebendo (PV-04)', async () => {
    const { marcarPagoCore } = await import('@/lib/financeiro/lancamento')
    const banco = bancoFalso({ financial_transactions: [lancamento('INCOME')] })
    expect(await marcarPagoCore(banco.admin, contexto({ cashier: 'MANAGE' }), 'tx-1', 'PIX')).toEqual({ ok: true })
  })
})

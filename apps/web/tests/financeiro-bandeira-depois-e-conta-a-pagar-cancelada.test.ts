import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * Duas portas do Financeiro (o Heitor, 28/11):
 *
 * - R49, "Informa depois, nas Movimentações (a proposta)": o recebimento no
 *   cartão gravado sem a bandeira (ou com a errada) ganha o campo "Bandeira" na
 *   linha das Movimentações, para quem tem o Financeiro em Gerenciar, enquanto
 *   a operadora não pagou nenhuma parcela; o gatilho do banco refaz a taxa e o
 *   prazo, e a Auditoria registra.
 * - R50, "Cancelar" na conta pendente, e lançar as partes: a conta a pagar
 *   PENDENTE se cancela com motivo (marca, nunca apaga), sai do a pagar e dos
 *   números, e a Auditoria registra.
 */

const WEB = path.join(__dirname, '..')
const RAIZ = path.join(WEB, '..', '..')
const ler = (caminho: string) => readFileSync(path.join(WEB, caminho), 'utf8')
const sp = (s: string) => s.replace(/\s/g, ' ')
const AGORA = new Date('2026-11-28T15:00:00Z')

const recebimento = (x: Record<string, unknown> = {}) => ({
  type: 'INCOME', is_paid: true, notes: null, category: 'Serviços', payment_method: 'CREDIT_CARD', ...x,
})
const parcela = (x: Record<string, unknown> = {}) => ({
  recebida_em: null, cancelada_em: null, estornada_em: null, vencimento: '2026-12-28T15:00:00Z', ...x,
})

describe('a bandeira informada depois, nas Movimentações', () => {
  it('o recebimento no crédito, com as parcelas da operadora ainda por pagar, aceita a bandeira', async () => {
    const { recusaDaBandeiraDepois } = await import('@/lib/financeiro/bandeira-depois')
    expect(recusaDaBandeiraDepois(recebimento(), [parcela(), parcela({ vencimento: '2027-01-27T15:00:00Z' })], AGORA)).toBeNull()
  })

  it('o débito (sem parcela da operadora) também aceita: a taxa retratada se refaz', async () => {
    const { recusaDaBandeiraDepois } = await import('@/lib/financeiro/bandeira-depois')
    expect(recusaDaBandeiraDepois(recebimento({ payment_method: 'DEBIT_CARD' }), [], AGORA)).toBeNull()
  })

  it('a operadora já pagou uma parcela (venceu, antecipada, cancelada ou estornada): a bandeira não muda mais', async () => {
    const { recusaDaBandeiraDepois, RECUSA_DA_OPERADORA_JA_PAGOU } = await import('@/lib/financeiro/bandeira-depois')
    expect(RECUSA_DA_OPERADORA_JA_PAGOU).toBe('A operadora já pagou parte deste recebimento: a bandeira não muda mais.')
    for (const paga of [
      parcela({ vencimento: '2026-11-28T14:00:00Z' }),
      parcela({ recebida_em: '2026-11-20T12:00:00Z' }),
      parcela({ cancelada_em: '2026-11-20T12:00:00Z' }),
      parcela({ estornada_em: '2026-11-20T12:00:00Z' }),
    ]) {
      expect(recusaDaBandeiraDepois(recebimento(), [parcela(), paga], AGORA)).toBe(RECUSA_DA_OPERADORA_JA_PAGOU)
    }
  })

  it('só o recebimento PAGO no cartão tem bandeira (não o Pix, o em aberto, a despesa, o estornado nem o estorno)', async () => {
    const { recusaDaBandeiraDepois, RECUSA_SEM_CARTAO } = await import('@/lib/financeiro/bandeira-depois')
    expect(RECUSA_SEM_CARTAO).toBe('Só o recebimento no cartão tem bandeira.')
    for (const l of [
      recebimento({ payment_method: 'PIX' }),
      recebimento({ is_paid: false }),
      recebimento({ type: 'EXPENSE' }),
      recebimento({ notes: 'Estornada' }),
      recebimento({ category: 'Estorno' }),
    ]) {
      expect(recusaDaBandeiraDepois(l, [], AGORA)).toBe(RECUSA_SEM_CARTAO)
    }
  })

  it('a action confere a permissão, a rede, a unidade ao alcance e a regra, e grava pelo servidor conferindo a linha', () => {
    const fonte = ler('actions/financial.ts')
    const corpo = fonte.slice(fonte.indexOf('export async function informarBandeiraDoCartao'))
    expect(corpo.length).toBeGreaterThan(100)
    const so = corpo.slice(0, corpo.indexOf('\n}\n'))
    expect(so).toContain("assertPermission(ctx, 'financial', 'MANAGE')")
    expect(so).toContain('alcancaUnidade(ctx')
    expect(so).toContain('recusaDaBandeiraDepois(')
    expect(so).toContain('ehBandeira(')
    expect(so).toMatch(/\.update\(\{ cartao_bandeira[\s\S]*?\.select\('id'\)/)
  })

  it('as duas Movimentações mostram o campo só a quem pode e só na linha em que vale', () => {
    for (const tela of ['components/branch/financial-table.tsx', 'components/admin/admin-financial-view.tsx']) {
      expect(ler(tela)).toMatch(/bandeira_editavel && (podeRemarcar|canWrite) && \([\s\S]{0,200}<BandeiraDoRecebimento/)
    }
    for (const pagina of ['app/[slug]/financeiro/page.tsx', 'app/admin/financeiro/page.tsx']) {
      expect(ler(pagina)).toContain('bandeira_editavel: bandeirasQueMudam.has(')
    }
    const campo = ler('components/shared/bandeira-do-recebimento.tsx')
    expect(campo).toContain('className="filtro-select"')
    expect(campo).toContain('informarBandeiraDoCartao(')
  })
})

describe('a conta a pagar pendente se cancela, com motivo', () => {
  const conta = (x: Record<string, unknown> = {}) => ({ type: 'EXPENSE', is_paid: false, notes: null, category: 'Energia', ...x })

  it('só a pendente, sem pagamento nenhum, e com o motivo', async () => {
    const m = await import('@/lib/financeiro/conta-a-pagar-cancelada')
    expect(m.recusaDoCancelarAConta(conta(), 'vou pagar em duas vezes')).toBeNull()
    expect(m.recusaDoCancelarAConta(conta(), '   ')).toBe('Diga o motivo do cancelamento.')
    expect(m.recusaDoCancelarAConta(conta({ is_paid: true }), 'x')).toBe('A conta paga não se cancela: estorne o pagamento.')
    expect(m.recusaDoCancelarAConta(conta({ notes: 'Estornada' }), 'x')).toBe('Esta conta já foi cancelada.')
    expect(m.recusaDoCancelarAConta(conta({ type: 'INCOME' }), 'x')).toBe('Só a conta a pagar se cancela aqui.')
    expect(m.recusaDoCancelarAConta(conta({ category: 'Estorno' }), 'x')).toBe('Só a conta a pagar se cancela aqui.')
  })

  it('a cancelada é uma marca (nunca apagar registro financeiro), e a lista diz "Cancelada"', async () => {
    const m = await import('@/lib/financeiro/conta-a-pagar-cancelada')
    expect(m.contaCancelada({ type: 'EXPENSE', is_paid: false, notes: 'Estornada' })).toBe(true)
    expect(m.contaCancelada({ type: 'EXPENSE', is_paid: true, notes: 'Estornada' })).toBe(false)
    expect(m.contaCancelada({ type: 'INCOME', is_paid: false, notes: 'Estornada' })).toBe(false)
    for (const tela of ['components/branch/financial-table.tsx', 'components/admin/admin-financial-view.tsx']) {
      const t = ler(tela)
      expect(t).toContain('contaCancelada(')
      expect(t).toContain('Cancelada')
      expect(t).toMatch(/<CancelarContaAPagar /)
    }
  })

  it('a action confere a permissão, a rede, a unidade ao alcance, marca (não apaga) e confere a linha devolvida', () => {
    const fonte = ler('actions/financial.ts')
    const corpo = fonte.slice(fonte.indexOf('export async function cancelarContaAPagar'))
    expect(corpo.length).toBeGreaterThan(100)
    const so = corpo.slice(0, corpo.indexOf('\n}\n'))
    expect(so).toContain("assertPermission(ctx, 'financial', 'MANAGE')")
    expect(so).toContain('alcancaUnidade(ctx')
    expect(so).toContain('recusaDoCancelarAConta(')
    expect(so).not.toMatch(/\.delete\(/)
    expect(so).toMatch(/notes: 'Estornada'[\s\S]*?\.eq\('is_paid', false\)[\s\S]*?\.select\('id'\)/)
  })

  it('a janela de cancelar é o modal do sistema e pede o motivo', () => {
    const j = ler('components/shared/cancelar-conta-a-pagar.tsx')
    expect(j).toContain('<JanelaModal')
    expect(j).toContain('cancelarContaAPagar(')
    expect(j).toContain('Motivo')
  })

  it('a regra e o catálogo dizem o cancelar, não o "divide a conta à mão"', () => {
    const catalogo = readFileSync(path.join(RAIZ, 'docs', 'catalogo', 'vendas-financeiro.md'), 'utf8')
    const fn20 = catalogo.slice(catalogo.indexOf('**FN-20.**'), catalogo.indexOf('**FN-20.**') + 1200)
    expect(fn20).not.toContain('divide a conta à mão')
    expect(fn20).toContain('o Heitor, 28/11, à R50')
  })
})

// ─── A Auditoria diz o fato ─────────────────────────────────────────────────

let id = 9000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-11-28T15:00:00.000Z', branch_id: 'bA', client_id: 'cE', tabela: 'financial_transactions', operacao: 'editou',
  registro_id: 'tx1', colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Elza', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cE: 'Eloá' }, membros: {}, unidades: { bA: 'Setor Bueno' },
  lancamentos: {
    tx1: { tipo: 'INCOME', valor: 200, forma: 'CREDIT_CARD', parcela: null, de: null, agendamento: false, vezes: 3, descricao: null, categoria: null, motivoDoEstorno: null },
    tx2: { tipo: 'EXPENSE', valor: 300, forma: 'BOLETO', parcela: null, de: null, agendamento: false, vezes: null, descricao: 'Energia de novembro', categoria: 'Energia', motivoDoEstorno: 'vou pagar em duas vezes' },
  },
}

describe('a Auditoria diz a bandeira informada e a conta cancelada', () => {
  it('a bandeira informada depois, com as parcelas da operadora refeitas na mesma gravação', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = [
      r({ tabela: 'recebiveis_do_cartao', registro_id: 'rc1', client_id: null, colunas: ['taxa_pct', 'vencimento'] }),
      r({ colunas: ['cartao_bandeira', 'taxa_pct_retrato'], antes: {}, depois: { cartao_bandeira: 'ELO' } }),
    ]
    expect(sp(fraseDoGrupo(linhas, nomes))).toBe('Informou a bandeira Elo no pagamento de R$ 200,00 (Crédito 3x) — Eloá')
    const trocou = [r({ colunas: ['cartao_bandeira'], antes: { cartao_bandeira: 'VISA' }, depois: { cartao_bandeira: 'ELO' } })]
    expect(sp(fraseDoGrupo(trocou, nomes))).toBe('Trocou a bandeira de Visa para Elo no pagamento de R$ 200,00 (Crédito 3x) — Eloá')
  })

  it('a conta a pagar cancelada, com o motivo', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = [r({ registro_id: 'tx2', client_id: null, colunas: ['estorno_motivo', 'notes'] })]
    expect(sp(fraseDoGrupo(linhas, nomes))).toBe('Cancelou a conta a pagar Energia de novembro (R$ 300,00) (motivo: vou pagar em duas vezes)')
  })

  it('o gatilho passa a guardar a bandeira (a migration da faixa F)', () => {
    const pasta = path.join(RAIZ, 'supabase', 'migrations')
    const arquivo = readdirSync(pasta).find(f => /^202612232\d{5}_auditoria_guarda_a_bandeira_do_cartao\.sql$/.test(f))
    expect(arquivo, 'a migration da faixa F').toBeTruthy()
    const sql = readFileSync(path.join(pasta, arquivo!), 'utf8')
    for (const op of ['ins', 'upd', 'del']) {
      expect(sql).toMatch(new RegExp(`auditoria_${op}[\\s\\S]*?on public\\.financial_transactions[\\s\\S]*?sale_discount,loyalty_discount,cartao_bandeira'`))
    }
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})

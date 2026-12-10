import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'
import type { LancamentoDoExtrato } from '@/lib/comissoes/leitura'

/**
 * As correções da 80ª simulação (2026-12-09).
 */
const raiz = path.resolve(__dirname, '..')
const ler = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')
const sp = (s: string) => s.replace(/[  ]/g, ' ')

// ── D1: a parcela da operadora antecipada e depois estornada diz o valor dela (AD-16, AD-09) ──
describe('D1: a Auditoria diz o valor da parcela da operadora, mesmo depois do estorno', () => {
  const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
    id: 1, criado_em: '2026-12-09T20:20:00.000Z', branch_id: 'b1', client_id: 'c1', tabela: 'recebiveis_do_cartao', operacao: 'editou',
    registro_id: 'rc1', colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Petronilha', ator_tipo: 'membro',
    incompleto: false, ...x,
  })
  const nomes = (valor: number): NomesDaAuditoria => ({ clientes: { c1: 'Juvelina' }, membros: {}, unidades: { b1: 'Cáceres' }, recebiveis: { rc1: { valor } } })

  it('o cancelamento no estorno diz o que foi cancelado (o valor de antes), não o zero que ficou', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const cancelou = r({ colunas: ['valor', 'cancelada_em', 'estornada_em'], antes: { valor: 80, cancelada_em: null },
      depois: { parcela_numero: 1, parcela_total: 2, valor: 0, cancelada_em: '2026-12-09T20:22:00Z' } })
    expect(sp(fraseDaAuditoria(cancelou, nomes(0)))).toBe('Cancelou a parcela 1/2 da operadora no estorno (R$ 80,00) — Juvelina')
  })

  it('a leitura da parcela soma o estornado de volta: o valor de antes do estorno', async () => {
    const { valorDaParcelaNaAuditoria } = await import('@/lib/auditoria/frase')
    expect(valorDaParcelaNaAuditoria({ valor: 0, estornado: 80 })).toBe(80)
    expect(valorDaParcelaNaAuditoria({ valor: '50.00', estornado: '30.00' })).toBe(80)
    expect(valorDaParcelaNaAuditoria({ valor: 100, estornado: null })).toBe(100)
    expect(valorDaParcelaNaAuditoria({ valor: null, estornado: null })).toBeNull()
    expect(ler('lib/auditoria/leitura.ts')).toMatch(/from\('recebiveis_do_cartao'\)\.select\('id, valor, estornado'\)/)
    expect(ler('lib/auditoria/leitura.ts')).toMatch(/valorDaParcelaNaAuditoria\(/)
  })

  it('"Marcou como recebida" antes do estorno segue com R$ 80,00', async () => {
    const { fraseDaAuditoria } = await import('@/lib/auditoria/frase')
    const marcou = r({ colunas: ['recebida_em', 'recebida_por'], antes: { recebida_em: null }, depois: { parcela_numero: 1, parcela_total: 2, recebida_em: '2026-12-09T20:20:00Z' } })
    expect(sp(fraseDaAuditoria(marcou, nomes(80)))).toBe('Marcou como recebida a parcela 1/2 da operadora (R$ 80,00) — Juvelina')
  })
})

// ── D3: com a fidelidade desligada, nada de pontos na comissão (PG-02, CB-01) ──
describe('D3: a comissão sem a fidelidade não fala de pontos', () => {
  const c = { desconta_taxa: false, desconta_insumos: false, base_com_pontos: 'PRECO' as const, regra_tipo: null }
  it('a frase da configuração, com e sem a fidelidade', async () => {
    const { baseQueValeNaConfiguracao, comissaoSobreABase } = await import('@/lib/comissoes/config')
    type C = Parameters<typeof baseQueValeNaConfiguracao>[0]
    const sobre = (x: C, lig: boolean) => comissaoSobreABase(baseQueValeNaConfiguracao(x, lig))
    expect(sobre(c, false)).toBe('sobre o valor inteiro (sem tirar a taxa nem o insumo)')
    expect(sobre(c, true)).toBe('sobre o valor inteiro (sem tirar a taxa nem o insumo; os pontos e o voucher usados não saem dele)')
    expect(sobre({ ...c, base_com_pontos: 'VALOR_PAGO' }, false)).toBe('sobre o valor inteiro (sem tirar a taxa nem o insumo)')
    expect(baseQueValeNaConfiguracao({ ...c, base_com_pontos: 'VALOR_PAGO' }, false).base_com_pontos).toBeNull()
    expect(sobre({ ...c, desconta_taxa: true }, false)).toBe('sobre a base sem a taxa da maquininha')
    const tela = ler('components/admin/settings-comissoes.tsx')
    expect(tela).toMatch(/fraseDaBase\(baseQueValeNaConfiguracao\(c, fidelidadeLigada\)\)/)
    expect(ler('app/_shared/configuracoes.tsx')).toMatch(/fidelidadeLigada=\{/)
  })

  it('o CSV do extrato sem a coluna de pontos quando a fidelidade está desligada', async () => {
    const { csvDoExtrato } = await import('@/lib/comissoes/extrato-texto')
    const base = {
      id: 'l1', professionalId: 'p1', branchId: 'b1', releasedAt: '2026-12-09T16:45:00Z', kind: 'LIBERACAO', motivo: null, amount: 64,
      status: 'OPEN', payoutId: null, appointmentId: 'a1', scheduledAt: '2026-12-09T16:00:00Z', cliente: 'Bruna', procedimento: 'Limpeza',
      origem: 'AVULSO', preco: 160, regraTipo: 'PERCENTAGE', regraValor: 40, pacote: null, descontaTaxa: false, descontaInsumos: false,
      previsto: null, baseComPontos: null, plano: null, base: 160, baseDesconto: 0, baseTaxa: 0, baseInsumos: 0, baseFator: 1, pagoEm: null,
      regraDe: 'CLINICA', transacaoId: 't1',
    } as LancamentoDoExtrato
    const sem = csvDoExtrato([base], new Map([['p1', 'Tânia']]), new Map([['b1', 'Cáceres']]), undefined, [], undefined, { fidelidadeLigada: false })
      .slice(1).split('\r\n')
    expect(sem[0]).not.toContain('Pontos e voucher')
    expect(sem[0]!.split(';').length).toBe(sem[1]!.split(';').length)
    const com = csvDoExtrato([base], new Map([['p1', 'Tânia']]), new Map([['b1', 'Cáceres']])).slice(1).split('\r\n')
    expect(com[0]).toContain('Pontos e voucher que saíram da base')
    const tela = ler('components/shared/financeiro-comissoes.tsx')
    expect(tela).toMatch(/p\.fidelidadeLigada === false/)
    expect(tela).toMatch(/fusos, \{ fidelidadeLigada: false \}\)/)
    expect(ler('app/_shared/comissoes-da-equipe.tsx')).toMatch(/fidelidadeLigada=\{/)
  })
})

// ── A1: a bandeira some da linha quando a parcela é antecipada (MQ-16, MQ-14) ──
describe('A1: a forma diz a bandeira quando o seletor não aparece', () => {
  it('com a bandeira, a forma diz "Crédito Visa 3x · Stone"', async () => {
    const { rotuloDaForma } = await import('@/lib/financeiro/formas')
    expect(rotuloDaForma('CREDIT_CARD', 3, { maquininha: 'Stone', bandeira: 'VISA' })).toBe('Crédito Visa 3x · Stone')
    expect(rotuloDaForma('CREDIT_CARD', 3, { maquininha: 'Stone', bandeira: null })).toBe('Crédito 3x · Stone')
  })
  it('as duas telas do Financeiro: sem o seletor, a bandeira vai na forma', () => {
    expect(ler('components/branch/financial-table.tsx')).toMatch(/bandeira: tx\.bandeira_editavel && podeRemarcar \? null : tx\.cartao_bandeira/)
    expect(ler('components/admin/admin-financial-view.tsx')).toMatch(/bandeira: t\.bandeira_editavel && canWrite \? null : t\.cartao_bandeira/)
  })
})

// ── A2: o aviso do mínimo diz a unidade (ES-30, princípio 3) ──
describe('A2: o aviso do estoque mínimo diz a unidade', () => {
  it('o título leva o nome da unidade', async () => {
    const { tituloDoAvisoDoMinimo } = await import('@/lib/estoque/aviso-do-minimo')
    expect(tituloDoAvisoDoMinimo('ABAIXO', 'Cáceres')).toBe('Estoque abaixo do mínimo em Cáceres')
    expect(tituloDoAvisoDoMinimo('NO_MINIMO', 'Mineiros')).toBe('Estoque no mínimo em Mineiros')
    expect(tituloDoAvisoDoMinimo('ABAIXO', null)).toBe('Estoque abaixo do mínimo')
    expect(ler('lib/estoque/aviso-do-minimo.ts')).toMatch(/branch_product_stock!inner\(minimo_avisado_em, branches\(name\),/)
  })
})

// ── A3: a dica da receita dos atendimentos não parece cortada (DI-03, princípio 7) ──
describe('A3: a dica da receita dos atendimentos', () => {
  it('diz o valor de cada sessão', async () => {
    const { DEFINICOES } = await import('@/lib/metrics/definicoes')
    const d = DEFINICOES as Record<string, { texto: string }>
    for (const k of ['receitaDosAtendimentos', 'receitaDosAtendimentosSemFidelidade']) {
      expect(d[k]!.texto).toContain('o valor de cada sessão de pacote, de pré-pago ou de plano.')
      expect(d[k]!.texto).not.toContain('no vendido.')
    }
  })
})

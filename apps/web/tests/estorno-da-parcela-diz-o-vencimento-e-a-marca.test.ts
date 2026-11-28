import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  textoDaReaberturaDoPacote, textoDaReaberturaDoPlano, textoDaReaberturaDoPrePago,
} from '@/lib/financeiro/reabertura-do-estorno'

/**
 * EX-08 ("Estornar pela lista um pagamento de pacote, plano ou pré-pago devolve
 * o dinheiro e reabre aquele valor como 'a receber' da mesma venda, com o mesmo
 * vencimento; a janela diz isso antes").
 *
 * A11 da 44ª: no estorno da 3/3 adiantada do plano, a janela dizia só "o plano
 * volta a ter R$ 320,00 a receber" — não o vencimento com que a parcela volta.
 *
 * A14 da 44ª (princípio 3): depois do estorno, o plano na ficha mostrava a 3/3
 * "A vencer em 28/02/2027" e nada do pagamento estornado — a ficha (aba
 * Financeiro) e as listas do Financeiro mostram o estornado ("Estornado"), pela
 * mesma origem (`notes = 'Estornada'`). O resumo do plano passa a listar o
 * estornado, com a marca, ao lado da parcela que voltou.
 */

const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8')
const sp = (s: string | null | undefined) => s?.replace(/\s/g, ' ') ?? null

// A âncora do vencimento: o dia ao meio-dia de Brasília.
const VENCE = '2027-02-28T15:00:00.000Z'

describe('A11: a janela do estorno diz o vencimento com que a parcela volta', () => {
  it('o plano: "com o mesmo vencimento (28/02/2027)"', () => {
    expect(sp(textoDaReaberturaDoPlano(320, 'na ficha', VENCE)))
      .toBe('O dinheiro volta à cliente, e o plano volta a ter R$ 320,00 a receber, com o mesmo vencimento (28/02/2027). Para desfazer a venda, use “Cancelar plano” na ficha.')
    expect(sp(textoDaReaberturaDoPlano(320, 'aqui', VENCE)))
      .toBe('O dinheiro volta à cliente, e o plano volta a ter R$ 320,00 a receber, com o mesmo vencimento (28/02/2027). Para desfazer a venda:')
  })
  it('o pacote e o pré-pago também', () => {
    expect(sp(textoDaReaberturaDoPacote(300, 1, 5, 'aqui', VENCE))).toContain('o pacote volta a ter R$ 300,00 a receber, com o mesmo vencimento (28/02/2027).')
    expect(sp(textoDaReaberturaDoPrePago(200, 'aqui', VENCE))).toContain('o pré-pago volta a ter R$ 200,00 a receber, com o mesmo vencimento (28/02/2027).')
  })
  it('sem vencimento (o pagamento à vista), a frase de antes', () => {
    expect(sp(textoDaReaberturaDoPlano(300, 'na ficha', null)))
      .toBe('O dinheiro volta à cliente, e o plano volta a ter R$ 300,00 a receber. Para desfazer a venda, use “Cancelar plano” na ficha.')
  })
  it('a action passa o vencimento do pagamento estornado (o que estornar_e_reabrir copia)', () => {
    const a = ler('actions/financial.ts')
    const ini = a.indexOf('export async function reaberturaDoEstorno')
    const corpo = a.slice(ini, a.indexOf('export async function', ini + 10))
    expect(corpo).toMatch(/select\('[^']*\bdue_date\b/)
    for (const f of ['textoDaReaberturaDoPacote', 'textoDaReaberturaDoPlano', 'textoDaReaberturaDoPrePago']) {
      expect(corpo, f).toMatch(new RegExp(`${f}\\(Number\\(tx\\.amount\\)[^\\n]*tx\\.due_date`))
    }
  })
})

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

describe('A14: o plano na ficha mostra o pagamento estornado, com a marca', () => {
  const base = { descricao: 'Plano de tratamento — parcela 3/3', valor: 320, vencimento: VENCE, parcelaNumero: 3, parcelaTotal: 3, forma: null, cartaoVezes: null }
  const viva = { ...base, id: 'reaberta', pago: false, pagoEm: null }
  const estornada = { ...base, id: 'estornada', pago: true, pagoEm: '2026-11-20T13:00:00.000Z', forma: 'PIX', estornado: true }
  const outra = { ...base, id: 'p2', descricao: 'Plano de tratamento — parcela 2/3', parcelaNumero: 2, pago: true, pagoEm: '2026-11-20T13:00:00.000Z', forma: 'PIX' }

  it('a linha estornada diz "Estornado" e a forma, com o valor riscado', () => {
    const t = ler('components/branch/planejamento-tratamento.tsx')
    const ini = t.indexOf('function situacaoDoLancamento(')
    const corpo = t.slice(ini, t.indexOf('\n}\n', ini))
    expect(corpo).toMatch(/if \(l\.estornado\) return \{ texto: `Estornado · \$\{forma\}`/)
    expect(t).toMatch(/textDecoration: l\.estornado \? 'line-through'/)
  })

  it('o estornado vem logo antes da parcela que voltou', async () => {
    const { linhasDoResumoDoPlano } = await import('@/lib/plano-de-tratamento/lancamentos-do-resumo')
    expect(linhasDoResumoDoPlano([outra, viva], [estornada]).map(l => l.id)).toEqual(['p2', 'estornada', 'reaberta'])
    // Sem a parcela viva (a venda cancelada não reabre), o estornado vai ao fim.
    expect(linhasDoResumoDoPlano([outra], [estornada]).map(l => l.id)).toEqual(['p2', 'estornada'])
    expect(linhasDoResumoDoPlano([outra, viva]).map(l => l.id)).toEqual(['p2', 'reaberta'])
  })

  it('o resumo do plano lê o estornado à parte (os lançamentos vivos seguem os mesmos) e a tela o mostra', () => {
    const p = ler('lib/metrics/plano.ts')
    expect(p).toMatch(/estornados:/)
    const t = ler('components/branch/planejamento-tratamento.tsx')
    expect(t).toMatch(/linhasDoResumoDoPlano\(resumo\.lancamentos, resumo\.estornados\)/)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { situacaoComercialDoPlano } from '@/lib/plano-de-tratamento/situacao'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"), pela fala dele de 18/11 ("Uma
 * coisa só foi vendida se foi paga."): o plano no crediário sem nada recebido
 * aparecia "Em andamento" em Tratamentos. O crediário cria os lançamentos das
 * parcelas, ainda não pagos; a situação conta o lançamento PAGO. Sem nada
 * pago, é "Falta pagar" (PL-20).
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('o plano no crediário sem nada pago', () => {
  it('a régua: sem nada pago, "Falta pagar"', () => {
    expect(situacaoComercialDoPlano({ status: 'ACCEPTED', recebido: false, documentosAbertos: 0, contratoFalta: false })).toBe('FALTA_PAGAR')
  })

  it('o andamento distingue o lançado do pago (is_paid)', () => {
    const a = fonte('lib/plano-de-tratamento/andamento-do-plano.ts')
    const consulta = a.slice(a.indexOf("from('financial_transactions')"), a.indexOf("'ler o recebido dos planos'"))
    expect(consulta).toMatch(/select\('treatment_plan_id, is_paid'\)/)
    expect(a).toMatch(/if \(t\.is_paid\) a\.pago = true/)
  })

  it('Tratamentos e os passos do plano dão à situação só o PAGO', () => {
    expect(fonte('lib/plano-de-tratamento/andamento-do-plano.ts')).toMatch(/recebido: a\?\.pago \?\? false/)
    const passos = fonte('actions/treatment-plans.ts')
    expect(passos).toMatch(/situacaoComercialDoPlano\(\{\s*status: plan\.status as string, recebido: a\.pago,/)
  })
})

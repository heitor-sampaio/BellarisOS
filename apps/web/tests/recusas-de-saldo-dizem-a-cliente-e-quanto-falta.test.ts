import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A recusa do BANCO, no corpo vivo mais recente de cada função (a última
 * migration que a cita):
 *
 * - A5 da 52ª (CI-04, princípio 3): pagar com crédito interno sem saldo dizia
 *   "Saldo de crédito interno insuficiente: o cliente tem R$ 0,00." — sem o
 *   quanto falta. Diz o saldo, o pagamento e o que falta.
 * - A13 da 52ª (vocabulário, decisão do Claude, 30/11): as recusas de saldo
 *   da fidelidade e do crédito diziam "o cliente tem"; o resto do sistema fala
 *   "a cliente" (a ficha, as telas de cobrança).
 * - A8 da 52ª, o lado do crédito (princípio 7): o pagamento do usado, no
 *   estorno inteiro da venda de crédito, nascia "Crédito interno — o usado,
 *   lançado de novo no estorno" (texto interno, que a cliente lê no app). O
 *   nome diz o que é: a parte usada da compra daquele dia.
 */

const pasta = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const arquivos = readdirSync(pasta).filter(n => n.endsWith('.sql')).sort()
/** O texto da ÚLTIMA migration que cita a função (o corpo vivo depois de aplicadas todas). */
function ultimaQueCita(funcao: string): string {
  const nome = [...arquivos].reverse().find(n => readFileSync(join(pasta, n), 'utf8').includes(funcao))
  return nome ? readFileSync(join(pasta, nome), 'utf8') : ''
}

describe('A5 da 52ª: o banco diz quanto falta do crédito interno', () => {
  it('on_transaction_credit_use: o saldo, o pagamento e o que falta', () => {
    const sql = ultimaQueCita('on_transaction_credit_use')
    expect(sql).toContain('Saldo de crédito interno insuficiente: a cliente tem R$ % e o pagamento é de R$ % (faltam R$ %).')
  })
})

describe('A13 da 52ª: as recusas de saldo falam "a cliente"', () => {
  for (const fn of ['on_transaction_credit_use', 'private.fidelidade_na_venda', 'ajustar_pontos', 'confirmar_pagamento_do_atendimento',
    'resgatar_recompensa', 'on_transaction_loyalty_earn']) {
    it(fn, () => {
      const sql = ultimaQueCita(fn)
      expect(sql, 'a troca do texto').toMatch(/a cliente tem/)
    })
  }
})

describe('A8 da 52ª (o crédito): o pagamento do usado diz o que é', () => {
  it('credito_estornar_venda: "parte usada da compra de DD/MM"', () => {
    const sql = ultimaQueCita('credito_estornar_venda')
    expect(sql).toContain(" — parte usada da compra de '")
    expect(sql).toMatch(/fuso_da_unidade\(v_tx\.branch_id\)/)
  })
})

/**
 * O plural dos pontos (52ª, decisão do Claude, 30/11): as mensagens de pontos
 * do banco diziam "% pontos" com o número que viesse — "1 pontos". O número 1
 * sai no singular, como `lib/fidelidade/resgate.ts` (`formatarPontos`) já faz no
 * app. Dez trechos: o acúmulo (1), o ajuste (2), o recebimento do atendimento
 * (o mínimo, o saldo e a descrição), o resgate da recompensa (o custo e o saldo)
 * e a venda (o mínimo e o saldo).
 */
const PLURAL = /case when [^\n]+? = 1 then ' ponto' else ' pontos' end/g
describe('52ª: "1 ponto", no singular, nas mensagens de pontos do banco', () => {
  for (const fn of ['on_transaction_loyalty_earn', 'ajustar_pontos', 'confirmar_pagamento_do_atendimento',
    'resgatar_recompensa', 'private.fidelidade_na_venda']) {
    it(fn, () => {
      expect(ultimaQueCita(fn)).toMatch(PLURAL)
    })
  }
  it('os dez trechos', () => {
    expect(ultimaQueCita('on_transaction_loyalty_earn').match(PLURAL) ?? []).toHaveLength(10)
  })
})

/**
 * A8 da 52ª, o cancelamento do PACOTE: o pagamento do usado nascia "— o usado,
 * lançado de novo no cancelamento" (o mesmo texto interno do estorno da venda de
 * crédito). Passa ao mesmo nome: "— parte usada da compra de DD/MM", no fuso da
 * unidade. O cancelamento do PLANO (a mesma função, `p_plano`) também: a
 * cliente lê o mesmo texto no app e no extrato (A8 da 52ª, o lado do plano).
 */
describe('A8 da 52ª (o pacote): o pagamento do usado no cancelamento diz o que é', () => {
  it('cancelamento_dinheiro: o pacote e o plano ganham "parte usada da compra de DD/MM"', () => {
    const sql = ultimaQueCita('cancelamento_dinheiro')
    expect(sql).toContain("v_tx.description || ' — parte usada da compra de '")
    expect(sql, 'o plano também').not.toContain("when p_pacote is not null then")
    expect(sql).not.toContain("else ' — o usado, lançado de novo no cancelamento' end")
  })
})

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
 *   "a cliente" (a ficha, as telas de cobrança). A R70 (o Heitor, 30/11: "Sem
 *   a ou o, somente 'cliente tem'") tira o artigo: "cliente tem".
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
    // R70 (o Heitor, 30/11: "Sem a ou o, somente 'cliente tem'").
    expect(sql).toContain('Saldo de crédito interno insuficiente: cliente tem R$ % e o pagamento é de R$ % (faltam R$ %).')
  })
})

/**
 * As trocas de trecho (`pg_temp.trocar_no_corpo`) que a migration faz numa
 * função: o que sai, o que entra e quantas vezes. Os trechos vão entre `$t$`.
 */
function trocasDe(sql: string, funcao: string): { de: string; para: string; vezes: number }[] {
  const chamadas = [...sql.matchAll(/select pg_temp\.trocar_no_corpo\(\s*'([^']+)'::regprocedure,([\s\S]*?)\);/g)]
    .filter(m => m[1]!.includes(funcao))
  return chamadas.flatMap(m => {
    const [de, para, vezes] = [...m[2]!.matchAll(/array\[([\s\S]*?)\](?=\s*[,)]|\s*$)/g)].map(a => a[1]!)
    const textos = (s: string) => [...s.matchAll(/\$t\$([\s\S]*?)\$t\$/g)].map(t => t[1]!)
    const n = vezes!.split(',').map(v => Number(v.trim()))
    return textos(de!).map((d, i) => ({ de: d, para: textos(para!)[i]!, vezes: n[i]! }))
  })
}

/**
 * R70 (o Heitor, 30/11: "Sem a ou o, somente 'cliente tem'"): as recusas de
 * saldo dizem "cliente tem", sem artigo (a A13 da 52ª tinha trocado "o cliente
 * tem" por "a cliente tem"). A migration mais nova de cada função troca, no
 * corpo vivo, TODAS as vezes que a 52ª deixou "a cliente tem" — e nada do que
 * entra traz o artigo de volta.
 */
describe('R70: as recusas de saldo dizem "cliente tem", sem artigo', () => {
  const vezesDaA13: Record<string, number> = {
    on_transaction_credit_use: 1, 'private.fidelidade_na_venda': 1, ajustar_pontos: 2, confirmar_pagamento_do_atendimento: 1,
    resgatar_recompensa: 1, on_transaction_loyalty_earn: 1,
  }
  for (const [fn, vezes] of Object.entries(vezesDaA13)) {
    it(fn, () => {
      const trocas = trocasDe(ultimaQueCita(fn), fn.replace(/^private\./, ''))
      const doArtigo = trocas.filter(t => /\b[ao] cliente tem\b/.test(t.de))
      expect(doArtigo.reduce((s, t) => s + t.vezes, 0), 'todas as vezes que a 52ª deixou "a cliente tem"').toBe(vezes)
      for (const t of trocas) {
        expect(t.para, 'o que entra').not.toMatch(/\b[ao] cliente tem\b/)
      }
      for (const t of doArtigo) {
        expect(t.para, 'só sai o artigo').toBe(t.de.replace(/\ba cliente tem\b/g, 'cliente tem'))
      }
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
/**
 * A migration da 52ª que pôs o plural. A da R70 (`20270101000001`, só tira o
 * artigo) cita as mesmas funções e passou a ser "a mais nova" de cada uma: o
 * plural se confere na da 52ª, e nenhuma depois dela volta ao "% pontos".
 */
const DA_52 = (() => {
  const nome = arquivos.find(n => n.startsWith('20261231200001'))!
  return { nome, sql: readFileSync(join(pasta, nome), 'utf8') }
})()
describe('52ª: "1 ponto", no singular, nas mensagens de pontos do banco', () => {
  for (const fn of ['on_transaction_loyalty_earn', 'ajustar_pontos', 'confirmar_pagamento_do_atendimento',
    'resgatar_recompensa', 'private.fidelidade_na_venda']) {
    it(fn, () => {
      const depois = arquivos.filter(n => n > DA_52.nome).map(n => readFileSync(join(pasta, n), 'utf8')).filter(s => s.includes(fn))
      const umPlural = new RegExp(PLURAL.source)
      expect(trocasDe(DA_52.sql, fn.replace(/^private\./, '')).some(t => umPlural.test(t.para)), 'a 52ª pôs o plural').toBe(true)
      for (const s of depois) expect(s, 'nada depois volta ao "% pontos"').not.toMatch(/% pontos\b/)
    })
  }
  it('os dez trechos', () => {
    expect(DA_52.sql.match(PLURAL) ?? []).toHaveLength(10)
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

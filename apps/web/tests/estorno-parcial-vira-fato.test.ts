import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D4 da 59ª (automacoes:GT-01, "Toda ação relevante do sistema vira um FATO";
 * Decisão do Claude 13 da 59ª: o estorno parcial é fato). O estorno em parte de
 * um pagamento pago (a venda de crédito interno com parte já usada, o
 * cancelamento do pacote, do plano, do pré-pago e a devolução de produto) baixa
 * o pagamento e grava o contra-lançamento "Estorno parcial", e o pagamento
 * nunca fica "Estornada": o gatilho do estorno inteiro não o via, e "O que já
 * aconteceu" contava 1 para 2 estornos do dia.
 *
 * O fato sai do contra-lançamento (`estorno_de`), no fim da transação: se o
 * pagamento ficou "Estornada", foi o estorno inteiro (o fato dele já saiu); se
 * não, foi em parte, e o fato diz o valor que voltou. A GT-09 continua: só do
 * que estava pago. A prova com o banco é `e2e/financeiro-estorno-evento.spec.ts`.
 */

const pasta = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const migration = () => {
  const nome = readdirSync(pasta).find(n => n.endsWith('_estorno_parcial_vira_fato.sql'))
  expect(nome, 'a migration do estorno parcial').toBeTruthy()
  return readFileSync(join(pasta, nome!), 'utf8').replace(/\r/g, '')
}

describe('D4 da 59ª: o estorno parcial vira o fato "pagamento estornado"', () => {
  it('um gatilho adiado no contra-lançamento (roda no fim da transação, depois de tudo gravado)', () => {
    const sql = migration()
    expect(sql).toMatch(/create constraint trigger \w+\s+after insert on public\.financial_transactions\s+deferrable initially deferred/)
    expect(sql).toMatch(/when \(new\.estorno_de is not null\)/)
  })
  it('só o parcial: o pagamento que ficou "Estornada" já teve o fato do estorno inteiro', () => {
    const sql = migration()
    expect(sql).toMatch(/coalesce\(v_pago\.notes, ''\) = 'Estornada' then return null/)
  })
  it('só do que estava pago, com cliente (GT-09, como o do estorno inteiro)', () => {
    const sql = migration()
    expect(sql).toMatch(/not coalesce\(v_pago\.is_paid, false\)/)
    expect(sql).toMatch(/v_pago\.type::text <> 'INCOME'/)
    expect(sql).toMatch(/v_pago\.client_id is null/)
  })
  it('o fato diz o valor que voltou, e cada estorno parcial é um fato', () => {
    const sql = migration()
    expect(sql).toContain("'pagamento.estornado', 'pagamento', v_pago.id")
    expect(sql).toMatch(/'valor', new\.amount/)
    expect(sql).toMatch(/'parcial', true/)
    expect(sql).toContain("'pagamento.estornado:parcial:' || new.id")
  })
  it('a função não fica aberta, e o PostgREST recarrega', () => {
    const sql = migration()
    expect(sql).toMatch(/revoke execute on function private\.fato_do_estorno_parcial\(\) from public, anon, authenticated/)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})

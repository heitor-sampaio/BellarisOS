import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Comissões (decisões do Claude, 29/11):
 *
 * D6 — o previsto da comissão que AGUARDA o pagamento integral descontava a
 * taxa da forma que entrou sobre o valor INTEIRO: a D13 (R$ 150, entrada de
 * R$ 50 no Pix a 0,8% e R$ 100 a receber) ficava com base 148,80 (− R$ 1,20) e
 * previsto 44,64, quando o Pix cobrado foi R$ 0,40 (base 149,60, previsto
 * 44,88). Pelo princípio 4 (não chutar número: os R$ 100 ainda não têm forma)
 * e pela CT-04 (a taxa é a média das formas, pesada pelo valor), o que está em
 * aberto pesa na média com 0% até a forma chegar; pago tudo, a conta é a de
 * sempre. A conta é do banco (`private.comissao_conta_detalhe`).
 *
 * A1 — com uma tag no filtro, a linha da pessoa trocava o "Fechar e pagar" por
 * uma frase que explicava o fechamento (princípio 7: intuitivo não é
 * explicativo). O botão fica lá, desligado, com o rótulo curto do porquê; a
 * regra (com tag, não se fecha) não muda.
 */

const WEB = join(__dirname, '..')
const MIGRATIONS = join(WEB, '..', '..', 'supabase', 'migrations')
const arquivo = readdirSync(MIGRATIONS).find(f => /^202612293\d{5}_comissao_previsto_so_a_taxa_do_que_entrou\.sql$/.test(f))
const sql = arquivo ? readFileSync(join(MIGRATIONS, arquivo), 'utf8') : ''

describe('D6: o previsto desconta só a taxa do que entrou', () => {
  it('a migration existe, na faixa F, e recarrega o esquema', () => {
    expect(arquivo, 'a migration 202612293…_comissao_previsto_so_a_taxa_do_que_entrou.sql').toBeTruthy()
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
  it('troca no corpo vivo de comissao_conta_detalhe, conferindo a contagem', () => {
    expect(sql).toMatch(/create or replace function pg_temp\.trocar_no_corpo/)
    expect(sql).toMatch(/'private\.comissao_conta_detalhe\(uuid\)'::regprocedure/)
    expect(sql).toMatch(/raise exception 'trecho % de %: achado % vez\(es\), esperado %'/)
  })
  it('no avulso, o que está em aberto entra no peso da média com 0% (só na linha INTEGRAL)', () => {
    expect(sql).toContain('/ sum(f.amount) filter (where f.is_paid and f.amount > 0)')
    expect(sql).toContain(`/ sum(f.amount) filter (where f.amount > 0 and (f.is_paid or v_l.modo = 'INTEGRAL'))`)
  })
  it('nas vendas (pacote, plano, pré-pago, produto), também: o em aberto da venda pesa com 0%', () => {
    expect(sql).toMatch(/\/ \(sum\(f\.amount\) \+ case when v_l\.modo = 'INTEGRAL' then coalesce\(\(\s*select sum\(o\.amount\)/)
    expect(sql).toMatch(/not o\.is_paid and o\.amount > 0/)
  })
})

describe('A1: com tag no filtro, o "Fechar e pagar" fica desligado', () => {
  const tela = readFileSync(join(WEB, 'components', 'shared', 'financeiro-comissoes.tsx'), 'utf8')
  it('a frase que explicava o fechamento saiu da linha', () => {
    expect(tela).not.toContain('O fechamento paga todas as comissões da pessoa: limpe as tags para fechar e pagar.')
  })
  it('o botão aparece desligado, com o rótulo curto', () => {
    const bloco = tela.slice(tela.indexOf('data-fechar-sem-tag'), tela.indexOf('data-fechar-sem-tag') + 700)
    expect(bloco).toMatch(/<button type="button" className="btn-primary" disabled/)
    expect(bloco).toContain('Fechar e pagar')
    expect(bloco).toContain('Limpe as tags para fechar.')
  })
})

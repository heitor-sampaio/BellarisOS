import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { formasDoPagamentoDoAtendimento, formasDaComandaDoAtendimento, pagamentoConfirmadoEmTexto } from '@/lib/financeiro/pagamento-do-atendimento'

/**
 * A7 da 55ª simulação (vendas-financeiro: PV-15, "A comanda paga mostra todas as formas, com o valor e a bandeira";
 * MQ-15, o pagamento diz qual foi "na confirmação do atendimento"; princípio 3): a comanda mista (o atendimento e
 * os produtos) paga em Pix e débito dizia, na tela do atendimento concluído, "Pagamento confirmado — Pix ·
 * R$ 180,00": só o lançamento do atendimento, e só a forma dele. O que se pagou foi a comanda: a frase diz as formas
 * da comanda inteira, a mesma forma numa parte só, como a comanda paga do PDV ("Dinheiro R$ 180,00 + Pix R$ 120,00").
 * Decisão D1 da 55ª: ligar forma a item não é regra.
 */

const raiz = path.resolve(__dirname, '..')
const fonte = (arq: string) => readFileSync(path.join(raiz, arq), 'utf8')
const sem = (s: string) => s.replace(/[  ]/g, ' ')

const linha = (id: string, metodo: string, valor: number, extra: Record<string, unknown> = {}) => ({
  id, payment_method: metodo, amount: valor, cartao_vezes: null, cartao_bandeira: null, maquininha_id: null,
  is_paid: true, notes: null, ...extra,
})

describe('as formas da comanda do atendimento', () => {
  it('o atendimento e os produtos, a mesma forma somada, a maior primeiro', () => {
    const todas = formasDoPagamentoDoAtendimento([
      linha('at', 'PIX', 180),                // o atendimento
      linha('p1', 'PIX', 20),                 // os produtos: parte no Pix
      linha('p2', 'DEBIT_CARD', 164.5),       // e parte no débito
    ], null)
    expect(sem(pagamentoConfirmadoEmTexto(formasDaComandaDoAtendimento(todas)))).toBe('Pix · R$ 200,00 + Débito · R$ 164,50')
  })
  it('a bandeira, as vezes e a maquininha separam as partes', () => {
    const todas = formasDoPagamentoDoAtendimento([
      linha('a', 'CREDIT_CARD', 100, { cartao_vezes: 2, cartao_bandeira: 'VISA' }),
      linha('b', 'CREDIT_CARD', 50, { cartao_vezes: 3, cartao_bandeira: 'VISA' }),
      linha('c', 'CREDIT_CARD', 30, { cartao_vezes: 2, cartao_bandeira: 'VISA' }),
    ], null)
    expect(sem(pagamentoConfirmadoEmTexto(formasDaComandaDoAtendimento(todas))))
      .toBe('Crédito Visa 2x · R$ 130,00 + Crédito Visa 3x · R$ 50,00')
  })
  it('sem produto, a frase de sempre', () => {
    const todas = formasDoPagamentoDoAtendimento([linha('a', 'PIX', 100), linha('b', 'DEBIT_CARD', 62)], null)
    expect(sem(pagamentoConfirmadoEmTexto(formasDaComandaDoAtendimento(todas)))).toBe('Pix · R$ 100,00 + Débito · R$ 62,00')
  })
  it('os centavos somam sem resto de ponto flutuante', () => {
    const todas = formasDoPagamentoDoAtendimento([linha('a', 'PIX', 0.1), linha('b', 'PIX', 0.2)], null)
    expect(formasDaComandaDoAtendimento(todas)[0]!.amount).toBe(0.3)
  })
})

describe('a tela do atendimento concluído diz as formas da comanda', () => {
  it('a sessão lê os pagamentos dos produtos da comanda e manda as formas dela', () => {
    const s = fonte('app/_shared/sessao-de-atendimento.tsx')
    expect(s).toContain('pagamentosDosProdutosDaComanda(')
    expect(fonte('lib/financeiro/produtos-da-comanda.ts')).toContain("from('comanda_itens')")
    expect(s).toContain('formasDaComandaDoAtendimento(')
    expect(s).toMatch(/formasDaComanda=\{formasDaComanda\}/)
  })
  it('o "Pagamento confirmado" usa as formas da comanda', () => {
    const tela = fonte('components/branch/appointment-session.tsx')
    expect(tela).toContain('Pagamento confirmado — {pagamentoConfirmadoEmTexto(formasDaComanda ?? formasDoPagamento)}')
  })
})

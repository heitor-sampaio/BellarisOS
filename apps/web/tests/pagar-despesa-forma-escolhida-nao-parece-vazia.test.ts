import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PagarDespesa } from '@/components/shared/pagar-despesa'

/**
 * A2 da 43ª simulação (princípio 3: o seletor com um valor válido escolhido não
 * pode parecer vazio; FN-17: "na que já tem forma, a forma lançada vem
 * escolhida, e quem paga confirma ou troca"): a janela de pagar a Copa
 * (lançada em Dinheiro) mostrava "Selecione…" com o valor já em Dinheiro.
 *
 * R76 (o Heitor, 02/12: "Em blocos, como o Receber (a proposta)" — a proposta: "o Pagar também em blocos, com
 * um bloco para o Boleto. O que se grava não muda."): a forma se escolhe nos blocos (`FormasDePagamento`), não
 * mais numa lista. Muda só o jeito de escolher: a forma lançada vem marcada, a despesa sem forma abre sem nenhum
 * bloco marcado e o confirmar espera a escolha.
 */
const html = (formaInicial: string | null) => renderToStaticMarkup(createElement(PagarDespesa, {
  descricao: 'Copa', valor: 45, fornecedor: 'Mercadinho', formaInicial, pendente: false,
  aoConfirmar: () => {}, aoFechar: () => {},
}))
const marcadas = (h: string) => [...h.matchAll(/role="radio" aria-checked="true" data-forma="([A-Z_]+)"/g)].map(m => m[1])

describe('A2 da 43ª: a forma já escolhida não aparece como "Selecione…"', () => {
  it('a despesa lançada em Dinheiro abre com Dinheiro marcado, sem a opção vazia', () => {
    const h = html('CASH')
    expect(h).not.toContain('Selecione…')
    expect(marcadas(h)).toEqual(['CASH'])
  })

  it('a despesa sem forma abre sem forma marcada, e confirmar espera a escolha', () => {
    const h = html(null)
    expect(marcadas(h)).toEqual([])
    expect(h).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar pagamento<\/button>/)
  })
})

describe('R76: o Pagar da despesa mostra as formas em blocos, como o Receber', () => {
  it('um bloco por forma da despesa, com o Boleto, e nenhuma lista', () => {
    const h = html(null)
    expect(h).not.toContain('<select')
    expect(h).toContain('role="radiogroup"')
    expect([...h.matchAll(/data-forma="([A-Z_]+)"/g)].map(m => m[1])).toEqual(['PIX', 'BOLETO', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD'])
    expect(h).toMatch(/data-forma="BOLETO"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Boleto<\/button>/)
  })
})

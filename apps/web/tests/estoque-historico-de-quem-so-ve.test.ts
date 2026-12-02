import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { notaSemACliente } from '@/lib/estoque/nota-sem-cliente'

/**
 * D2 da 60ª simulação (CLAUDE.md §11, "quem tem o módulo em Ver vê tudo";
 * estoque:ES-19): o Histórico do produto morava só dentro do "Movimentar", que
 * aparece com o Estoque em Gerenciar — quem tem o Estoque em Ver não o abria. Quem
 * só vê abre o Histórico, sem nenhum botão de gravar. E o nome da cliente que o
 * movimento guarda ("Venda — Rosilda", "Entrega de recompensa: Máscara — Rosilda")
 * segue a regra do "Aplicado em" (ES-25): só com as Clientes em Ver.
 */
const ler = (arq: string) => readFileSync(join(__dirname, '..', arq), 'utf8')

describe('D2: quem tem o Estoque em Ver abre o Histórico', () => {
  it('a linha de quem só vê tem o botão "Histórico", que abre só o Histórico', () => {
    const tela = ler('components/admin/admin-stock-view.tsx')
    expect(tela).toMatch(/function HistoricoButton/)
    expect(tela).toMatch(/readOnly\s*\?\s*<HistoricoButton/)
    expect(tela).toMatch(/somenteHistorico/)
  })
  it('a janela só do Histórico não tem as abas de gravar nem os botões de desfazer', () => {
    const modal = ler('components/admin/admin-stock-manage-modal.tsx')
    expect(modal).toMatch(/somenteHistorico\s*\?\s*\(\s*<HistoricoTab[^>]*podeDesfazer=\{false\}/)
    expect(modal).toMatch(/!somenteEntrada && !somenteHistorico &&/)
  })
  it('o servidor lê o Histórico com o Estoque em Ver e tira a cliente de quem não tem as Clientes', () => {
    const acao = ler('actions/stock.ts')
    const inicio = acao.indexOf('export async function getProductMovements')
    const corpo = acao.slice(inicio, acao.indexOf('\nexport ', inicio + 10))
    expect(corpo).toMatch(/assertPermission\(ctx, 'stock', 'VIEW'\)/)
    expect(corpo).toMatch(/can\(ctx, 'clients', 'VIEW'\)/)
    expect(corpo).toMatch(/notaSemACliente\(/)
  })
})

describe('D2: a nota do movimento sem o nome da cliente', () => {
  const venda = (notes: string | null, type = 'SALE') => ({ type, reference: 'venda:v1', notes })
  it('a venda: "Venda — <cliente>" não diz nada além do título', () => {
    expect(notaSemACliente(venda('Venda — Rosilda Amorim'))).toBeNull()
  })
  it('a devolução diz qual, sem a cliente', () => {
    expect(notaSemACliente(venda('Devolução — estorno da venda — Rosilda Amorim', 'SALE_RETURN'))).toBe('Devolução — estorno da venda')
    expect(notaSemACliente(venda('Devolução de parte da venda — Rosilda Amorim', 'SALE_RETURN'))).toBe('Devolução de parte da venda')
    expect(notaSemACliente(venda('Devolução — Rosilda Amorim', 'SALE_RETURN'))).toBe('Devolução')
  })
  it('nota de venda que não segue o modelo não sai (pode ter o nome)', () => {
    expect(notaSemACliente(venda('Rosilda Amorim'))).toBeNull()
  })
  it('o brinde da fidelidade diz a recompensa, sem a cliente', () => {
    const brinde = { type: 'MANUAL_ADJUSTMENT', reference: 'voucher:x1', notes: 'Entrega de recompensa: Máscara — de argila — Rosilda Amorim' }
    expect(notaSemACliente(brinde, 'Máscara — de argila')).toBe('Entrega de recompensa: Máscara — de argila')
    expect(notaSemACliente(brinde, null)).toBe('Entrega de recompensa')
  })
  it('o resto fica como está (a entrada, a perda, o ajuste)', () => {
    expect(notaSemACliente({ type: 'PURCHASE', reference: null, notes: 'Compra do mês' })).toBe('Compra do mês')
    expect(notaSemACliente({ type: 'SALE', reference: 'venda:v1', notes: null })).toBeNull()
  })
})

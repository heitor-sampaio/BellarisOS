import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDosLotesDaBaixa } from '@/lib/estoque/fefo'

/**
 * A2 da 60ª simulação (estoque:ES-19, a regra do plural da A49 da 12ª): a
 * Nova venda dizia "5 frasco em estoque" e o "Aplicado em", "2 frasco". As frases
 * "N <medida>" do estoque passam por `medidaNoPlural`/`quantidadeComMedida`: a
 * venda, o "Aplicado em", os lotes do Ajuste e da Perda, o Histórico (o movimento,
 * o saldo e as janelas de desfazer) e o texto da baixa do insumo.
 */
const ler = (arq: string) => readFileSync(join(__dirname, '..', arq), 'utf8')

describe('A2: a quantidade com a medida no plural', () => {
  it('a Nova venda: "5 frascos em estoque"', () => {
    const t = ler('components/shared/vender.tsx')
    expect(t).toMatch(/quantidadeComMedida\(p\.disponivel, p\.unidade\)\} em estoque/)
    expect(t).not.toMatch(/\$\{p\.disponivel\} \$\{p\.unidade\} em estoque/)
  })
  it('o "Aplicado em": "2 frascos"', () => {
    const t = ler('components/admin/aplicacoes-do-lote.tsx')
    expect(t).toMatch(/quantidadeComMedida\(a\.quantidade, a\.unidade\)/)
    expect(t).not.toMatch(/\{a\.quantidade\.toLocaleString\('pt-BR', \{ maximumFractionDigits: 3 \}\)\} \{a\.unidade\}/)
  })
  it('os lotes do Ajuste e da Perda, e o Histórico, não colam a quantidade na medida sem o plural', () => {
    const t = ler('components/admin/admin-stock-manage-modal.tsx')
    expect(t).not.toMatch(/\$\{fmtQ?\(l\.quantidade\)\} \$\{product\.unit\}/)
    expect(t).not.toMatch(/\{fmt\((Math\.abs\()?m\.quantity\)?\)\} \{m\.unidade\}/)
    expect(t).not.toMatch(/\{m\.balanceAfter\.toLocaleString\('pt-BR'\)\} \{m\.unidade\}/)
    expect(t).not.toMatch(/\$\{fmt\(Math\.abs\(movimento\.quantity\)\)\} \$\{movimento\.unidade\}/)
  })
  it('a baixa do insumo sem unidade de consumo: "2 frascos sem lote"', () => {
    const lote = { id: 'l1', numero: 'A1', validade: null, quantidade: 1 }
    expect(textoDosLotesDaBaixa([lote], 'frasco', 3)).toBe('Sai do lote A1: 1 frasco; 2 frascos sem lote')
    expect(textoDosLotesDaBaixa([], 'frasco', 3, false, { saldo: 0 })).toBe('Falta 3 frascos no estoque')
  })
})

describe('A2 da 60ª, os mesmos "2 frasco" fora do estoque', () => {
  it('o produto da comanda do PDV: "2 frascos na unidade"', () => {
    const t = ler('components/shared/pdv/produtos-da-comanda.tsx')
    expect(t).toMatch(/quantidadeComMedida\(p\.disponivel, p\.unidade\)\} na unidade/)
    expect(t).not.toMatch(/\$\{p\.disponivel\} \$\{p\.unidade\} na unidade/)
  })
  it('os lotes vencendo, quando o saldo não vem pronto', () => {
    const t = ler('components/shared/lotes-vencendo.tsx')
    expect(t).toMatch(/quantidadeComMedida\(l\.quantidade, l\.embalagem\)/)
  })
  it('o insumo da tela do atendimento sem unidade de consumo', () => {
    const t = ler('components/branch/appointment-session.tsx')
    expect(t).toMatch(/quantidadeComMedida\(item\.quantity, item\.unit, 4\)/)
    expect(t).not.toMatch(/\{item\.quantity\.toLocaleString\('pt-BR', \{ maximumFractionDigits: 4 \}\)\} \{item\.unit\}/)
  })
})

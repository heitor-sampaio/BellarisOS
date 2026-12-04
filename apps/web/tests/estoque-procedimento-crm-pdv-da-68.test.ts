import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.setConfig({ testTimeout: 30_000 })

/**
 * Os atritos A5, A6 e A11 da 68ª simulação (Time B e Time C).
 */

const fonte = (arq: string) => readFileSync(join(__dirname, '..', arq), 'utf8')

// A5 (atendimento ES-17: o mínimo vale em embalagens; princípio 7): digitar 50
// (ml) e 4 (un) no "Estoque mínimo" do cadastro deixou o ácido "Abaixo do
// mín.". O rótulo diz a embalagem em que o número vale.
describe('A5: o "Estoque mínimo" do cadastro diz a embalagem', () => {
  it('o rótulo leva a embalagem do produto, no plural', async () => {
    const { rotuloDoMinimoDoCadastro } = await import('@/lib/estoque/medidas')
    expect(rotuloDoMinimoDoCadastro('frasco')).toBe('Estoque mínimo (frascos)')
    expect(rotuloDoMinimoDoCadastro('un')).toBe('Estoque mínimo (un)')
    expect(rotuloDoMinimoDoCadastro('cx')).toBe('Estoque mínimo (cx)')
    expect(rotuloDoMinimoDoCadastro('')).toBe('Estoque mínimo')
  })

  it('o cadastro do produto usa o rótulo com a embalagem escolhida', () => {
    expect(fonte('components/branch/stock-product-modal.tsx')).toContain('rotuloDoMinimoDoCadastro(embalagem)')
  })
})

// A6 (atendimento PC-13: "usa o último custo de compra de cada insumo e diz
// isso"): o R$ 6,00 da máscara aparecia sem dizer de onde vinha (a frase
// estava só dentro da dica).
describe('A6: a calculadora do procedimento diz que é o último custo de compra', () => {
  it('à vista, no insumo com custo no estoque e no campo "Insumos" da calculadora', () => {
    const f = fonte('components/admin/procedure-form.tsx')
    expect(f).toContain('data-ultimo-custo')
    expect(f).toMatch(/hint=\{[^}]*'Último custo de compra'/)
  })
})

// A11 (vendas-financeiro CR-06; R81, o Heitor, 03/12: "\"Receber R$ 150,00\" no
// valor único (a proposta)"): o botão ao lado da comanda em "Fechadas hoje"
// dizia só "Receber".
describe('A11: o "Receber" da comanda diz o valor no a receber de valor único', () => {
  it('a parcela segue "Receber"; o valor único diz o valor', async () => {
    const { textoDoReceberNaComanda } = await import('@/lib/pdv/situacoes')
    const { formatBRL } = await import('@estetica-os/utils')
    expect(textoDoReceberNaComanda({ valor: 200, numero: 2, total: 3 })).toBe('Receber')
    expect(textoDoReceberNaComanda({ valor: 150, numero: null, total: null })).toBe(`Receber ${formatBRL(150)}`)
  })

  it('a linha compacta da comanda usa o texto', () => {
    expect(fonte('components/shared/pdv/parcelas-em-aberto.tsx')).toContain('textoDoReceberNaComanda(p)')
  })
})

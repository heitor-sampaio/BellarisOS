import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A3 da 54ª simulação (FU-04: a hora diz em que relógio está) e Decisão A3 do
 * Time A (decisão do Claude, 54ª; FU-02): numa rede toda em Boa Vista, o
 * Histórico do Estoque dava a hora sem o nome do relógio; e o "Aplicado em" do
 * lote (o transferido inclusive) dava o dia no fuso de quem olha, não no da
 * unidade onde se aplicou, sem dizer a unidade.
 */
const fonte = (f: string) => readFileSync(path.resolve(__dirname, '..', f), 'utf8')

describe('a hora do Estoque diz o relógio (A3 da 54ª)', () => {
  it('o Histórico do produto mostra o nome do relógio', () => {
    const m = fonte('components/admin/admin-stock-manage-modal.tsx')
    expect(m).toMatch(/<NotaDoFuso\b/)
  })
})

describe('"Aplicado em" no relógio e com o nome da unidade do lote (Decisão A3 da 54ª)', () => {
  it('a action devolve a unidade do lote e o fuso dela', () => {
    const a = fonte('actions/stock.ts')
    expect(a).toMatch(/fusoDaUnidade\(ctx\.tenantId, lote\.branch_id as string\)/)
    expect(a).toMatch(/unidade: \{ nome: /)
  })
  it('a janela formata no fuso da unidade do lote e diz qual', () => {
    const c = fonte('components/admin/aplicacoes-do-lote.tsx')
    expect(c).toMatch(/timeZone: unidadeDoLote\?\.fuso \?\? fuso/)
    expect(c).toMatch(/<NotaDoFuso fuso=\{unidadeDoLote\?\.fuso \?\? fuso\}/)
    expect(c).toContain('data-unidade-do-lote')
  })
})

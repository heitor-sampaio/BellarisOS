import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tipoDoMovimento, ROTULO_DO_AJUSTE } from '@/lib/estoque/tipo-do-movimento'

/**
 * A9 da 46ª (princípios 3 e 7): o mesmo movimento se chamava "Ajuste manual" no Histórico do produto e "Ajuste
 * de inventário" em Relatórios → Estoque. Um nome só nas duas telas: o do catálogo (ES-01, "ajuste
 * (inventário)"; ES-26, a contagem da prateleira), que a lista dos Relatórios já usa.
 */

const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8').replace(/\r/g, '')

describe('o ajuste tem um nome só', () => {
  it('a lista dos Relatórios e o Histórico usam o mesmo rótulo', () => {
    expect(ROTULO_DO_AJUSTE).toBe('Ajuste de inventário')
    expect(tipoDoMovimento({ type: 'MANUAL_ADJUSTMENT', quantity: -1, reference: null, correcao: false, motivo: null }).rotulo).toBe(ROTULO_DO_AJUSTE)
    const h = ler('components/admin/admin-stock-manage-modal.tsx')
    expect(h).toMatch(/MANUAL_ADJUSTMENT: ROTULO_DO_AJUSTE/)
    expect(h).not.toContain("'Ajuste manual'")
  })
})

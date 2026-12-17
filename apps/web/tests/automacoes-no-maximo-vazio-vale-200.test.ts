import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O "No máximo" do passo "Buscar clientes", vazio, vale 200 (o Heitor, 17/12,
 * fora da lista: "Corrigir"; AX-12: "200 sem valor"). Na Conferência 2 (11/12)
 * apagar o campo gravava 0 (`Number('')`), e a tela dizia "O "No máximo"
 * precisa ser maior que zero.". O vazio não grava número: fica sem valor, e a
 * busca vale os 200.
 */
const painel = readFileSync(join(__dirname, '..', 'components/admin/automacoes/painel-do-no.tsx'), 'utf8')

describe('o "No máximo" vazio vale 200', () => {
  it('o campo vazio não vira zero: fica sem valor, e sem valor vale 200', async () => {
    const { limiteDoCampo, conferirLimiteDaBusca } = await import('@/lib/automacoes/busca-do-passo')
    expect(limiteDoCampo('')).toBeUndefined()
    expect(limiteDoCampo('   ')).toBeUndefined()
    expect(conferirLimiteDaBusca(limiteDoCampo(''))).toEqual({ limite: 200 })
    expect(limiteDoCampo('50')).toBe(50)
    // O zero escrito continua recusado (é o impossível).
    expect(conferirLimiteDaBusca(limiteDoCampo('0'))).toHaveProperty('recusa')
  })

  it('o campo do painel grava pelo limiteDoCampo, e o vazio mostra os 200 no lugar', () => {
    const campo = painel.slice(painel.indexOf('<Campo rotulo="No máximo">'), painel.indexOf('<AvisoDoLimite valor={c.limite} />'))
    expect(campo).toMatch(/onChange=\{e => set\(\{ limite: limiteDoCampo\(e\.target\.value\) \}\)\}/)
    expect(campo).not.toMatch(/limite: Number\(e\.target\.value\)/)
    expect(campo).toMatch(/placeholder=\{String\(LIMITE_PADRAO_DA_BUSCA\)\}/)
  })
})

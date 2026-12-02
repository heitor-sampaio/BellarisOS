import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * plataforma:CG-16 e princípio 3 (A5 da 60ª): o resumo do cargo "Fidelidade" (a Fidelidade em Gerenciar, SEM o
 * PDV) dizia "e no PDV, para trocar pontos por recompensa" — e o PDV não abre para ele (`podeReceber`: o PDV em
 * Gerenciar). O resumo cita o PDV só quando o cargo tem o PDV.
 */

describe('A5 da 60ª: a Fidelidade no resumo do cargo cita o PDV só com o PDV', () => {
  it('sem o PDV, só a ficha da cliente', async () => {
    const { fidelidadeNoResumo } = await import('@/lib/permissions-copy')
    expect(fidelidadeNoResumo({ loyalty: 'MANAGE', clients: 'MANAGE', cashier: 'NONE' }))
      .toBe('A Fidelidade não é entrada do menu: aparece na ficha da cliente (o saldo, o extrato e os vouchers).')
  })
  it('com o PDV, a ficha e a troca no PDV', async () => {
    const { fidelidadeNoResumo } = await import('@/lib/permissions-copy')
    expect(fidelidadeNoResumo({ loyalty: 'MANAGE', clients: 'MANAGE', cashier: 'MANAGE' }))
      .toBe('A Fidelidade não é entrada do menu: aparece na ficha da cliente (o saldo, o extrato e os vouchers) e no PDV, para trocar pontos por recompensa.')
    // Em Ver, a troca não é dela: nada do PDV, com ou sem ele.
    expect(fidelidadeNoResumo({ loyalty: 'VIEW', clients: 'VIEW', cashier: 'MANAGE' }))
      .toBe('A Fidelidade não é entrada do menu: aparece na ficha da cliente (o saldo, o extrato e os vouchers).')
  })
  it('o resumo do cargo passa o nível do PDV (os níveis inteiros do cargo)', () => {
    const f = readFileSync(path.join(__dirname, '..', 'components/admin/roles-editor.tsx'), 'utf8')
    expect(f).toContain('fidelidadeNoResumo(levels)')
  })
})

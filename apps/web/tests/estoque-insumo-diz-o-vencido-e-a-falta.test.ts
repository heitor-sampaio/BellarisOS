import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { textoDosLotesDaBaixa, baixaPedeAtencao } from '@/lib/estoque/fefo'
import { saldoEmConsumo } from '@/lib/estoque/saldos-dos-insumos'

/**
 * D4 da 54ª simulação (ES-24: o vencido é sinalizado; AT-14/AT-15: a tela
 * mostra o que falta): o cartão Insumos dizia "Sai do lote AV-00 (vence
 * 20/11/2026)" de uma ampola já vencida, e a máscara sem lote e sem saldo não
 * dizia nada (`textoDosLotesDaBaixa` devolvia null sem lote).
 */
const hoje = new Date('2026-12-01T15:00:00Z')
const vencido = { id: 'l1', numero: 'AV-00', validade: '2026-11-20', quantidade: 1 }
const valido  = { id: 'l2', numero: 'TOX-B', validade: '2027-03-10', quantidade: 10 }

describe('o lote vencido diz "venceu" (D4 da 54ª, ES-24)', () => {
  it('com o dia de hoje, o vencido sai marcado', () => {
    expect(textoDosLotesDaBaixa([vencido], 'ampola', 1, false, { hoje })).toBe('Sai do lote AV-00 (venceu 20/11/2026)')
    expect(baixaPedeAtencao([vencido], 1, { hoje })).toBe(true)
  })
  it('o válido continua "vence"', () => {
    expect(textoDosLotesDaBaixa([valido], 'U', 10, false, { hoje })).toBe('Sai do lote TOX-B (vence 10/03/2027)')
    expect(baixaPedeAtencao([valido], 10, { hoje })).toBe(false)
  })
})

describe('a falta de insumo aparece antes de concluir (D4 da 54ª, AT-15)', () => {
  it('sem lote e sem saldo: "Falta N no estoque"', () => {
    expect(textoDosLotesDaBaixa([], 'un', 2, false, { hoje, saldo: 0 })).toBe('Falta 2 un no estoque')
    expect(baixaPedeAtencao([], 2, { hoje, saldo: 0 })).toBe(true)
  })
  it('sem lote, com saldo que cobre: nada a dizer', () => {
    expect(textoDosLotesDaBaixa([], 'un', 2, false, { hoje, saldo: 5 })).toBeNull()
    expect(baixaPedeAtencao([], 2, { hoje, saldo: 5 })).toBe(false)
  })
  it('o lote cobre parte e o saldo acaba nele: o resto é falta', () => {
    expect(textoDosLotesDaBaixa([valido], 'U', 20, false, { hoje, saldo: 10 }))
      .toBe('Sai do lote TOX-B (vence 10/03/2027): 10 U; falta 10 U no estoque')
  })
  it('o saldo sem lote cobre um pedaço: "sem lote" e a falta separados', () => {
    expect(textoDosLotesDaBaixa([valido], 'U', 20, false, { hoje, saldo: 14 }))
      .toBe('Sai do lote TOX-B (vence 10/03/2027): 10 U; 4 U sem lote; falta 6 U no estoque')
  })
})

describe('o cartão Insumos passa o dia e o saldo, e sinaliza (D4 da 54ª)', () => {
  const tela = readFileSync(path.resolve(__dirname, '../components/branch/appointment-session.tsx'), 'utf8')
  it('a conta em aberto leva o hoje da unidade e o saldo; a feita, o dia em que se concluiu', () => {
    expect(tela).toMatch(/textoDosLotesDaBaixa\(previstas, item\.unit, item\.quantity, false, aviso\)/)
    expect(tela).toMatch(/hoje: concluidoEm \? new Date\(concluidoEm\) : undefined/)
    expect(tela).toContain('data-lote-pede-atencao')
  })
})

describe('o saldo que o cartão recebe é o da dose (D4 da 54ª)', () => {
  it('no rendimento, quando o produto conta em consumo; senão, nas embalagens vezes o fator', () => {
    expect(saldoEmConsumo({ current_stock: 3, current_rendimento: 268 }, 100)).toBe(268)
    expect(saldoEmConsumo({ current_stock: 4, current_rendimento: null }, 1)).toBe(4)
    expect(saldoEmConsumo({ current_stock: '2', current_rendimento: null }, 50)).toBe(100)
  })
})

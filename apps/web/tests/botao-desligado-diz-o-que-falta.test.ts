import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { textoDoQueFalta } from '@/lib/o-que-falta'
import { faltaNoNovoPlano } from '@/lib/plano-de-tratamento/falta-no-novo-plano'
import { faltaNaDevolucao, escolhaCompleta, ESCOLHA_INICIAL, type EscolhaDaDevolucaoEstado } from '@/components/shared/escolha-da-devolucao'
import type { PagamentoEmParte } from '@/lib/pacotes/cancelamento'

/**
 * Fora da lista da Conferência 2, etapa 7 (o Heitor, 17/12: "Corrigir"): na
 * janela do estorno do pacote (e do plano, a mesma) e no "Novo plano", o botão
 * ficava desligado sem dizer o que falta. Diz, num rótulo curto junto do botão
 * (princípio 7: sem parágrafo explicando a tela).
 */
const ler = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')

describe('o texto do que falta', () => {
  it('lista o que falta, e nada quando não falta nada', () => {
    expect(textoDoQueFalta(['o motivo'])).toBe('Falta: o motivo.')
    expect(textoDoQueFalta(['como devolver', 'o motivo'])).toBe('Falta: como devolver e o motivo.')
    expect(textoDoQueFalta([])).toBeNull()
  })
})

describe('"Novo plano"', () => {
  it('diz o nome e a unidade que faltam', () => {
    expect(faltaNoNovoPlano('', '')).toBe('Falta: o nome do plano e a unidade.')
    expect(faltaNoNovoPlano('  ', 'u-1')).toBe('Falta: o nome do plano.')
    expect(faltaNoNovoPlano('Harmonização', '')).toBe('Falta: a unidade.')
    expect(faltaNoNovoPlano('Harmonização', 'u-1')).toBeNull()
  })
  it('a janela mostra o que falta junto do Criar', () => {
    const f = ler('components/branch/planejamentos-client.tsx')
    expect(f).toMatch(/faltaNoNovoPlano\(novoNome, novaUnidade\)/)
    expect(f).toMatch(/data-o-que-falta/)
  })
})

describe('janela do estorno do pacote e do plano', () => {
  const parcial: PagamentoEmParte = { id: 'p', metodo: 'PIX', vezes: 1, valor: 300, volta: 100, fica: 200, cartao: false } as PagamentoEmParte
  const cartao: PagamentoEmParte = { ...parcial, metodo: 'CREDIT_CARD', cartao: true } as PagamentoEmParte
  const e = (p: Partial<EscolhaDaDevolucaoEstado>): EscolhaDaDevolucaoEstado => ({ ...ESCOLHA_INICIAL, ...p })

  it('diz o que falta na escolha da devolução', () => {
    expect(faltaNaDevolucao(100, null, e({}))).toEqual(['como devolver'])
    expect(faltaNaDevolucao(100, parcial, e({ destino: 'ESTORNO' }))).toEqual(['como estornar o pagamento'])
    expect(faltaNaDevolucao(100, parcial, e({ destino: 'ESTORNO', comoEstornar: 'INTEIRO' }))).toEqual(['a forma do pagamento do usado'])
    expect(faltaNaDevolucao(100, parcial, e({ destino: 'CREDITO' }))).toEqual([])
    expect(faltaNaDevolucao(0, null, e({}))).toEqual([])
  })

  it('falta nada exatamente quando a escolha está completa', () => {
    const estados: EscolhaDaDevolucaoEstado[] = []
    for (const destino of [null, 'ESTORNO', 'CREDITO'] as const)
      for (const comoEstornar of [null, 'PARCIAL', 'INTEIRO'] as const)
        for (const novoMetodo of ['', 'PIX'])
          estados.push(e({ destino, comoEstornar, novoMetodo }))
    for (const devolver of [0, 100])
      for (const p of [null, parcial, cartao])
        for (const s of estados)
          expect(faltaNaDevolucao(devolver, p, s).length === 0, JSON.stringify({ devolver, p, s })).toBe(escolhaCompleta(devolver, p, s))
  })

  it('a janela mostra o que falta junto do botão: a devolução, a maquininha, as sessões agendadas e o motivo', () => {
    const f = ler('components/shared/cancelar-pacote.tsx')
    expect(f).toMatch(/faltaNaDevolucao\(previa\.devolver, previa\.parcial, escolha\)/)
    expect(f).toMatch(/'a maquininha do cartão'/)
    expect(f).toMatch(/'o que fazer com as sessões agendadas'/)
    expect(f).toMatch(/'o motivo'/)
    expect(f).toMatch(/data-o-que-falta/)
  })
})

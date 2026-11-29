import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DEFINICOES } from '@/lib/metrics/definicoes'

/**
 * Os nomes dos dois números da ficha da cliente (o Heitor, 28/11: "Troca os
 * nomes (a proposta)"): "Pago no sistema" no lugar de "Investido total" e
 * "Valor médio do atendimento" no lugar de "Preço médio por atend.". A cliente
 * migrada que só usou o pacote trazido de fora tinha "Investido total R$ 0" ao
 * lado de "Preço médio por atend. R$ 150" — os dois certos; nenhuma conta muda.
 */
const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8')

describe('a ficha diz "Pago no sistema" e "Valor médio do atendimento"', () => {
  it('a ficha da equipe', () => {
    const f = ler('components/branch/client-profile.tsx')
    expect(f).toContain("label: 'PAGO NO SISTEMA — LTV'")
    expect(f).toContain("label: 'VALOR MÉDIO DO ATENDIMENTO'")
    expect(f).toContain("sobre: 'Sobre o pago no sistema'")
    expect(f).not.toMatch(/INVESTIDO TOTAL|PREÇO MÉDIO POR ATEND/)
  })

  it('a dica do valor médio', () => {
    expect(DEFINICOES.valorMedioDoAtendimento.rotulo).toBe('O que o valor médio do atendimento conta')
    expect(DEFINICOES.valorMedioDoAtendimento.texto).toContain('O "Pago no sistema" é outra conta')
    expect(JSON.stringify(DEFINICOES)).not.toMatch(/Investido total|preço médio por atendimento/i)
  })
})

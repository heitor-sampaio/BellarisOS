import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Conferência 2, etapa 9 (16/12/2026), XD-01 ("o que é explicação mora na dica"): o Novo
 * cliente explicava numa caixa, no topo do formulário, onde a cliente aparece e quem a
 * atende. À vista fica o fato, "A cliente é da rede" (auditoria das regras, 18/11:
 * `e2e/vendas-unidade-da-venda.spec.ts`); a explicação (AG-13), na dica ao lado dele.
 */
const fonte = readFileSync(resolve(__dirname, '../components/branch/client-form.tsx'), 'utf8').replace(/\r\n/g, '\n')

describe('XD-01: o Novo cliente', () => {
  it('diz à vista "A cliente é da rede", e a explicação só aparece na dica', () => {
    expect(fonte).toMatch(/A cliente é da rede\s*<Dica rotulo="Sobre a ficha na rede">\{textoDaRede\}<\/Dica>/)
    expect(fonte.match(/\{textoDaRede\}/g)).toHaveLength(1)
  })
})

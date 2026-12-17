import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * O modelo "Marque o ganho" diz o que é compra como o fato diz (princípio 3: o
 * que a tela mostra é o que vale). O pacote e o plano são compra no PRIMEIRO
 * pagamento (o Heitor, 18/11: "Uma coisa só foi vendida se foi paga."; 17/12:
 * "pode igualar o pacote ao plano"; R110, 17/12: "Iguala o pré-pago ao plano").
 * A descrição dizia "plano aceito".
 */
const fonte = readFileSync(path.join(__dirname, '..', 'lib', 'automacoes', 'modelos.ts'), 'utf8')
const descricao = /chave: 'marque-o-ganho',[\s\S]*?descricao: '([^']+)'/.exec(fonte)?.[1] ?? ''

describe('"Marque o ganho" descreve a compra pelo pagamento', () => {
  it('não fala em plano aceito', () => {
    expect(descricao).not.toBe('')
    expect(descricao).not.toMatch(/aceito/)
  })
  it('diz que o pacote, o pré-pago e o plano contam no primeiro pagamento', () => {
    expect(descricao).toMatch(/pacote, pré-pago ou plano, no primeiro pagamento/)
  })
})

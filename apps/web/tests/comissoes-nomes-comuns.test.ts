import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R55 (o Heitor, 29/11: "Troca os nomes"): o extrato das comissões fala a
 * língua de quem usa. "Liberação" vira "Comissão" (na tela e na planilha), e
 * "base cheia" vira "sobre o valor inteiro (sem tirar a taxa nem o insumo)".
 * Só os nomes mudam, nenhuma conta.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('os nomes do extrato das comissões', () => {
  it('o tipo da linha é "Comissão", na tela e na planilha', () => {
    for (const arq of ['lib/comissoes/extrato-texto.ts', 'components/shared/financeiro-comissoes.tsx']) {
      expect(fonte(arq), arq).toContain("LIBERACAO: 'Comissão'")
      expect(fonte(arq), arq).not.toContain("'Liberação'")
    }
  })
  it('nenhum texto da tela diz "base cheia"', () => {
    expect(fonte('lib/comissoes/config.ts')).not.toMatch(/['`]base cheia|sai da base cheia/)
  })
})

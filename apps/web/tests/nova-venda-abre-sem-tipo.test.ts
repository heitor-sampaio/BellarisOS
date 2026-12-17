import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): a "Nova venda" abre SEM o tipo
 * escolhido, para a pessoa escolher. Abria sempre em "Procedimento pré-pago",
 * mesmo para vender produto. Com um tipo só à venda, não há o que escolher.
 */

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')

describe('a Nova venda abre sem o tipo escolhido', () => {
  it('com mais de um tipo, nenhum vem escolhido; com um só, ele', async () => {
    const { abaInicialDaVenda } = await import('@/lib/vendas/aba-inicial')
    expect(abaInicialDaVenda(['PROCEDIMENTO', 'PACOTE', 'PRODUTO', 'CREDITO'])).toBeNull()
    expect(abaInicialDaVenda(['PRODUTO', 'CREDITO'])).toBeNull()
    expect(abaInicialDaVenda(['CREDITO'])).toBe('CREDITO')
  })

  it('a tela parte dela, e sem o tipo não mostra formulário nenhum', () => {
    const t = ler('components/shared/vender.tsx')
    expect(t).toContain('abaInicialDaVenda(')
    expect(t).not.toMatch(/useState<Aba>\(procedimentos\.length \? 'PROCEDIMENTO'/)
    expect(t).toContain('data-o-que-vender-sem-escolha')
  })
})

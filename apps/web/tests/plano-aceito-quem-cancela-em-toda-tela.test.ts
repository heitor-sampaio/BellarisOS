import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDeQuemCancelaOPlano } from '@/lib/equipe/textos-de-quem-pode'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * DP-08 (catálogo de Vendas e financeiro; o Heitor, 07/11: "sim usa a mesma
 * coisa do pacote"): "Cancelar plano" no cartão da ficha, na ficha de
 * tratamento, no "Gerenciar" das sessões e na página do plano, para quem tem o
 * Financeiro em Gerenciar; "Quem recebe e não cancela lê 'Cancelar o plano é de
 * quem tem o Financeiro em Gerenciar: …'". A6 da 52ª: a ficha de tratamento e o
 * "Gerenciar" das sessões, a quem não cancela, não diziam nada — o botão some
 * (CLAUDE.md §14: a tela esconde) e a frase curta fica no lugar dele.
 */
describe('o plano aceito diz quem cancela onde o botão não aparece (A6)', () => {
  it('a frase, com e sem nomes', () => {
    expect(textoDeQuemCancelaOPlano(['Bruna', 'Celi'])).toBe('Cancelar o plano é de quem tem o Financeiro em Gerenciar: Bruna e Celi.')
    expect(textoDeQuemCancelaOPlano([])).toBe('Cancelar o plano é de quem tem o Financeiro em Gerenciar.')
    expect(textoDeQuemCancelaOPlano(null)).toBe('Cancelar o plano é de quem tem o Financeiro em Gerenciar.')
  })
  it('a ficha de tratamento e o "Gerenciar" das sessões mostram a frase a quem não cancela', () => {
    for (const arq of ['components/branch/treatment-file-modal.tsx', 'components/branch/treatment-sessions-modal.tsx']) {
      const t = ler(arq)
      expect(t, arq).toMatch(/data-quem-cancela-o-plano/)
      expect(t, arq).toMatch(/textoDeQuemCancelaOPlano\(/)
    }
  })
  it('a ficha passa a quem pedir à ficha de tratamento (os nomes do cartão, D5 da 42ª)', () => {
    expect(ler('components/branch/client-profile.tsx')).toMatch(/quemCancelaOPlano=\{/)
  })
})

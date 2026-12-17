import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): no plano, trocar o
 * procedimento de uma sessão já preenchida substituía o anterior sem avisar.
 * Agora avisa antes, numa confirmação curta (o padrão do sistema: a janela com
 * "Voltar" e a ação). Escolher o procedimento da linha vazia não pergunta nada.
 */

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')

describe('trocar o procedimento de uma sessão do plano avisa antes', () => {
  it('só a linha já preenchida, com outro procedimento, pede confirmação', async () => {
    const { trocaPedeConfirmacao, textoDaTroca } = await import('@/lib/plano-de-tratamento/troca-do-procedimento')
    expect(trocaPedeConfirmacao('', 'b')).toBe(false)
    expect(trocaPedeConfirmacao('a', 'a')).toBe(false)
    expect(trocaPedeConfirmacao('a', 'b')).toBe(true)
    expect(textoDaTroca('Limpeza de pele', 'Peeling')).toBe('Sai Limpeza de pele, entra Peeling. O valor e os insumos passam a ser os de Peeling.')
  })

  it('o editor do plano pergunta na janela antes de trocar', () => {
    const t = ler('components/branch/treatment-plan-editor.tsx')
    expect(t).toContain('trocaPedeConfirmacao(')
    expect(t).toContain('Trocar o procedimento?')
    expect(t).toContain('data-confirmar-troca-do-procedimento')
  })
})

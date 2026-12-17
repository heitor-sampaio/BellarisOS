import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * O menu "Ações" do card nas colunas da direita abria fora da tela até a
 * coluna ser rolada (Conferência 2, CR7). A coluna da direita fica cortada
 * pela borda da janela, e o botão "Ações" aparece só em parte: o menu se
 * alinhava pela borda direita do BOTÃO, que estava fora da tela. Abre dentro
 * da tela (o Heitor, 17/12, fora da lista: "Corrigir"; design.md: o painel
 * flutua "inteiro na tela"). E pela altura que o menu TEM, medida depois de
 * abrir: com muitas etapas, a altura estimada o deixava passar do pé da tela.
 */

const rect = (left: number, top: number, largura = 70, altura = 24) =>
  ({ left, top, right: left + largura, bottom: top + altura, width: largura, height: altura, x: left, y: top, toJSON: () => ({}) }) as DOMRect

beforeEach(() => {
  ;(globalThis as unknown as { window: unknown }).window = { innerWidth: 1280, innerHeight: 800 }
})

describe('o menu "Ações" do card abre inteiro na tela', () => {
  it('o botão cortado pela borda direita: o menu cabe na janela', async () => {
    const { posicaoDoPainel } = await import('@/components/shared/picker-compacto')
    // O botão começa em 1260 e termina em 1330, além da janela de 1280.
    const p = posicaoDoPainel(rect(1260, 200), 248, 320)
    expect(p.left).toBeGreaterThanOrEqual(8)
    expect(p.left + p.largura).toBeLessThanOrEqual(1280 - 8)
  })

  it('o botão cortado pela borda esquerda também', async () => {
    const { posicaoDoPainel } = await import('@/components/shared/picker-compacto')
    const p = posicaoDoPainel(rect(-40, 200), 248, 320)
    expect(p.left).toBeGreaterThanOrEqual(8)
  })

  it('o menu mais alto que o espaço embaixo sobe (pela altura que ele tem)', async () => {
    const { posicaoDoPainel } = await import('@/components/shared/picker-compacto')
    // 380 px embaixo; o menu tem 420 — abre para cima.
    const p = posicaoDoPainel(rect(300, 396), 248, 420)
    expect(p.top).toBeUndefined()
    expect(p.bottom).toBeDefined()
  })

  it('o card mede o menu depois de abrir e reposiciona pela altura de verdade', () => {
    const fonte = readFileSync(path.join(__dirname, '..', 'components/branch/crm-board.tsx'), 'utf8')
    expect(fonte).toMatch(/useLayoutEffect\(/)
    expect(fonte).toMatch(/posicaoDoPainel\([^)]*painelDoMenuRef\.current[^)]*\)|alturaDoMenu/)
  })
})

import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NODES } from '@estetica-os/types'
import type { GrafoDeAutomacao } from '@estetica-os/types'
import { nomeRepetido } from '@/lib/automacoes/passos'

/**
 * A3 da 63ª simulação (automacoes ED-02: "O nome do passo é único no fluxo";
 * princípio 7). O nome repetido deixava o passo vermelho sem dizer nada no
 * campo. A recusa curta no próprio campo — "Já existe um passo com esse nome."
 * —, e o nome repetido não se grava (o passo fica com o nome de antes). A
 * comparação é a da chave (`slugDoPasso`): "Avisar a equipe" e "avisar  a
 * equipe!" são o mesmo passo para quem lê `{{passos.…}}`. Decisão do Claude,
 * 02/12 (63ª), pela ED-02.
 */

vi.mock('@/actions/automacoes', () => ({ amostraDoEvento: async () => [], contarBuscaDeClientes: async () => ({}) }))
vi.mock('@/components/shared/use-tags-da-rede', () => ({ useTagsDaRede: () => [] }))
vi.mock('@/components/shared/tag-picker', () => ({ TagPicker: () => null }))

const RECUSA = 'Já existe um passo com esse nome.'

const grafo: GrafoDeAutomacao = {
  nos: [
    { id: 'g', tipo: NODES.GATILHO_EVENTO, pos: { x: 0, y: 0 }, nome: 'Quando', config: {} },
    { id: 'a', tipo: NODES.ACAO_NOTIFICAR_EQUIPE, pos: { x: 1, y: 0 }, nome: 'Avisar a equipe', config: {} },
    { id: 'b', tipo: NODES.ACAO_NOTIFICAR_EQUIPE, pos: { x: 2, y: 0 }, nome: 'Avisar de novo', config: {} },
  ],
  ligacoes: [{ id: 'l1', de: 'g', para: 'a' }, { id: 'l2', de: 'a', para: 'b' }],
}

describe('nomeRepetido: a chave de outro passo', () => {
  it('o nome de outro passo (também com outra caixa e pontuação) é repetido', () => {
    expect(nomeRepetido(grafo, 'b', 'Avisar a equipe')).toBe(true)
    expect(nomeRepetido(grafo, 'b', 'avisar  a EQUIPE!')).toBe(true)
  })
  it('o próprio nome, um nome novo e o vazio não são', () => {
    expect(nomeRepetido(grafo, 'a', 'Avisar a equipe')).toBe(false)
    expect(nomeRepetido(grafo, 'b', 'Avisar a gerência')).toBe(false)
    expect(nomeRepetido(grafo, 'b', '   ')).toBe(false)
  })
})

describe('o campo "Nome do passo" recusa o repetido', () => {
  async function painel(g: GrafoDeAutomacao, noId: string) {
    const { PainelDoNo } = await import('@/components/admin/automacoes/painel-do-no')
    return renderToStaticMarkup(createElement(PainelDoNo, {
      no: g.nos.find(n => n.id === noId)!, grafo: g, opcoes: null,
      onChange: () => {}, onRenomear: () => {}, onExcluir: () => {}, onFechar: () => {},
    }))
  }
  it('com o nome repetido, a recusa curta no campo', async () => {
    const repetido: GrafoDeAutomacao = { ...grafo, nos: grafo.nos.map(n => n.id === 'b' ? { ...n, nome: 'Avisar a equipe' } : n) }
    const html = await painel(repetido, 'b')
    expect(html).toContain(RECUSA)
    expect(html).toMatch(/aria-invalid="true"/)
  })
  it('com o nome único, nada', async () => {
    const html = await painel(grafo, 'b')
    expect(html).not.toContain(RECUSA)
    expect(html).not.toMatch(/aria-invalid="true"/)
  })
  it('ao sair do campo, o repetido não se grava', () => {
    const f = readFileSync(join(__dirname, '..', 'components/admin/automacoes/painel-do-no.tsx'), 'utf8')
    expect(f).toMatch(/onBlur=\{\(\) => \{ if \(!repetido && rascunhoNome !== nomeDoPasso\(no, grafo\)\) onRenomear\(rascunhoNome\) \}\}/)
  })
})

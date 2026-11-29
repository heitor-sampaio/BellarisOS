import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D5 da 45ª (decisão do Claude, pela AG-28, FN-08, TF-01 e DT-01): a lista de
 * Clientes mostrava o filtro "Tags" com a rede sem tag nenhuma — o seletor
 * abria vazio —, e o `/admin/clients` dizia "ou filtrar por tag". Nas outras
 * telas o filtro só aparece quando existe tag (`FiltroDeTags`: "Sem tag
 * nenhuma na rede, o filtro não aparece."). Aqui, o mesmo.
 *
 * Teste de estrutura: o comportamento é de tela, e não há outro jeito sem navegador.
 */
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

describe('o filtro de Tags da lista de Clientes só com tag na rede', () => {
  it('o seletor "Tags" da barra só se desenha com alguma tag para escolher', () => {
    const lista = fonte('components/branch/clients-sidebar.tsx')
    const gatilho = lista.indexOf("`Tags · ${tagsEscolhidas.length}`")
    expect(gatilho).toBeGreaterThan(0)
    const antes = lista.slice(Math.max(0, gatilho - 400), gatilho)
    expect(antes).toMatch(/tagsDisponiveis\.length > 0 && \(\s*<PickerCompacto\s+rotuloBotao=\{tagsEscolhidas\.length > 0 \? $/)
  })

  it('o /admin/clients não manda filtrar por tag', () => {
    expect(fonte('app/admin/clients/page.tsx')).not.toMatch(/filtrar por tag/)
  })
})

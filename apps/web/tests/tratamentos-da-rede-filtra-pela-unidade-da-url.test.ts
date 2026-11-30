import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * CLAUDE.md §6: o drill-down da rede ("ver esta unidade") é `?unidade=<id|slug>`
 * na tela da rede. A9 da 52ª: `/admin/planejamentos?unidade=` ignorava o
 * parâmetro e listava a rede inteira. A unidade da URL (id ou endereço, da rede,
 * ao alcance) recorta a lista — também quando a busca e a situação recarregam.
 */
describe('Tratamentos da rede com ?unidade= (A9)', () => {
  it('a página da rede lê a unidade da URL, confere a rede e o alcance e passa o recorte', () => {
    const t = ler('app/admin/planejamentos/page.tsx')
    expect(t).toMatch(/unidade\?: string/)
    expect(t).toMatch(/b\.id === sp\.unidade \|\| b\.slug === sp\.unidade/)
    expect(t).toMatch(/alcancaUnidade\(ctx, /)
    expect(t).toMatch(/recorte=\{/)
  })
  it('a lista e a recarga do navegador usam o recorte', () => {
    expect(ler('app/_shared/lista-de-planejamentos.tsx')).toMatch(/listarPlanejamentos\(\{ branchId: branchId \?\? recorte\?\.id \?\? null, tags \}\)/)
    const cliente = ler('components/branch/planejamentos-client.tsx')
    expect(cliente).toMatch(/const unidadeDaLista = branchId \|\| recorte\?\.id \|\| ''/)
    expect(cliente).toMatch(/const branchId = unidadeDaLista/)
  })
})

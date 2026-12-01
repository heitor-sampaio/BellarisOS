import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unidadeDoFiltroDaEquipe } from '@/lib/equipe/unidade-do-filtro'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * CLAUDE.md §6: o drill-down da rede ("ver esta unidade") é `?unidade=<id|slug>`
 * na tela da rede. D3 da 53ª: `/admin/team?unidade=pocone` ignorava o parâmetro e
 * mostrava a rede inteira (a tela lia só `?branch=<uuid>`, o do filtro). O
 * `?branch=` que já funciona continua; a unidade da URL (id ou endereço, da
 * rede, ao alcance) vira o filtro de unidade.
 */
describe('a Equipe da rede com ?unidade= (D3 da 53ª)', () => {
  const unidades = [
    { id: '0b6f4c1e-1111-4111-8111-111111111111', slug: 'chapada' },
    { id: '0b6f4c1e-2222-4222-8222-222222222222', slug: 'pocone' },
  ]
  const todas = () => true

  it('o endereço e o id da unidade viram o filtro', () => {
    expect(unidadeDoFiltroDaEquipe({ unidade: 'pocone' }, unidades, todas)).toBe(unidades[1]!.id)
    expect(unidadeDoFiltroDaEquipe({ unidade: unidades[0]!.id }, unidades, todas)).toBe(unidades[0]!.id)
  })
  it('o ?branch= do filtro segue valendo, e vence', () => {
    expect(unidadeDoFiltroDaEquipe({ branch: unidades[0]!.id }, unidades, todas)).toBe(unidades[0]!.id)
    expect(unidadeDoFiltroDaEquipe({ branch: unidades[0]!.id, unidade: 'pocone' }, unidades, todas)).toBe(unidades[0]!.id)
  })
  it('a unidade de outra rede, que não existe ou fora do alcance não recorta nada', () => {
    expect(unidadeDoFiltroDaEquipe({ unidade: 'outra-rede' }, unidades, todas)).toBe('')
    expect(unidadeDoFiltroDaEquipe({ unidade: 'pocone' }, unidades, id => id === unidades[0]!.id)).toBe('')
    expect(unidadeDoFiltroDaEquipe({}, unidades, todas)).toBe('')
  })
  it('a página lê o ?unidade= e o filtro de unidade troca o drill-down', () => {
    const pagina = ler('app/admin/team/page.tsx')
    expect(pagina).toMatch(/unidade\?: string/)
    expect(pagina).toMatch(/unidadeDoFiltroDaEquipe\(\{ branch: [^}]*unidade[^}]*\}, await unidadesParaLer\(ctx\.tenantId!\), id => alcancaUnidade\(ctx, id\)\)/)
    // Escolher outra unidade (ou "todas") no filtro tira o ?unidade= da URL — senão ele voltaria.
    expect(ler('components/admin/team-filters.tsx')).toMatch(/key === 'branch' \? \{ branch: value, unidade: '' \}/)
  })
})

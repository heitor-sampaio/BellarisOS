import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AnamnesisField } from '@/lib/anamnesis'

/**
 * D9 da 47ª (FI-03: "a condição que aponta para um campo que saiu não esconde
 * nada"; princípio 3). O construtor seguia rotulando o campo 'só com "Sim"'
 * depois que o campo da condição saiu, e a ficha o mostrava sempre.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const tem: AnamnesisField = { id: 'tem', type: 'radio', label: 'Usa ácidos?', options: ['Sim', 'Não'] }
const quais: AnamnesisField = { id: 'quais', type: 'text', label: 'Quais ácidos?', mostrarSe: { campo: 'tem', valor: 'Sim' } }

describe('a condição que vale', () => {
  it('com o campo da condição na ficha, a condição vale', async () => {
    const { condicaoQueVale } = await import('@/lib/anamnesis')
    expect(condicaoQueVale(quais, [tem, quais])).toEqual({ campo: 'tem', valor: 'Sim' })
  })
  it('sem o campo da condição, não há condição (o campo aparece sempre)', async () => {
    const { condicaoQueVale, campoVisivel } = await import('@/lib/anamnesis')
    expect(condicaoQueVale(quais, [quais])).toBeNull()
    expect(campoVisivel(quais, {}, [quais])).toBe(true)
  })
  it('o rótulo do construtor e o "Mostrar só quando" usam a mesma conta', () => {
    const c = fonte('components/admin/construtor-de-ficha.tsx')
    expect(c).not.toMatch(/\{f\.mostrarSe \? ` · só com "\$\{f\.mostrarSe\.valor\}"` : ''\}/)
    expect(c).toContain('condicaoQueVale(')
  })
})

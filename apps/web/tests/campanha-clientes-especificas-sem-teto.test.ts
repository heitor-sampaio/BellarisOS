import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { regraIncompleta } from '@/lib/publicos/tipos'
import { CATALOGO } from './apoio-publicos'

/**
 * As "Clientes específicas" da campanha não têm teto (PU-05 do catálogo das
 * Automações, princípio 2: o sistema não recusa o valor que a rede escolheu —
 * nada diz que passar de 200 é impossível). Eram cortadas em 200: a tela
 * travava a busca e o `filtrosDaCampanha` cortava em silêncio o que passasse
 * (princípio 3). Desde 18/12 elas são uma regra do público (o dado "Cliente");
 * que o banco também não corta está em `e2e/publicos-motor.spec.ts`.
 */
const fonte = (r: string) => readFileSync(join(__dirname, '..', r), 'utf8')
const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`

describe('"Clientes específicas" sem teto', () => {
  it('a regra aceita as 250 escolhidas', () => {
    const ids = Array.from({ length: 250 }, (_, i) => uuid(i))
    expect(regraIncompleta({ campo: 'cliente.id', operador: 'em', valor: ids }, CATALOGO)).toBeNull()
  })
  it('a busca não trava num máximo', () => {
    expect(fonte('components/admin/escolher-clientes.tsx')).not.toMatch(/maximo/)
    expect(fonte('components/admin/publicos/linha-da-regra.tsx')).not.toMatch(/MAXIMO_DE_CLIENTES_ESPECIFICAS/)
  })
})

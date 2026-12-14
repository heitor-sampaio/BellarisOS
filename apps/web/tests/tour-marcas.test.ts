import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PARADAS } from '@/lib/tour/paradas'

/**
 * Cada destaque do tour se prende a uma marca fixa no elemento
 * (`data-tour="<parada>-<elemento>"`), não à posição nem ao texto. Quem mexer
 * numa tela e tirar a marca vê este teste falhar (desenho do tour, 14/12).
 * As marcas do topo com o Copilot entram também.
 */
const WEB = join(__dirname, '..')

function arquivos(dir: string, saida: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    if (nome === 'node_modules' || nome === '.next' || nome.startsWith('.')) continue
    const p = join(dir, nome)
    if (statSync(p).isDirectory()) arquivos(p, saida)
    else if (p.endsWith('.tsx')) saida.push(p)
  }
  return saida
}

describe('as marcas do tour estão nas telas', () => {
  const fonte = [...arquivos(join(WEB, 'app')), ...arquivos(join(WEB, 'components'))].map(f => readFileSync(f, 'utf8')).join('\n')
  const marcas = [...Object.entries(PARADAS).flatMap(([k, d]) => d.marcas.map(m => [k, m] as const)), ['topo', 'topo-copilot'] as const]

  it.each(marcas)('a marca da parada %s (%s) está numa tela', (chave, marca) => {
    expect(fonte.includes(`data-tour="${marca}"`), `a marca ${marca} da parada ${chave} não está em tela nenhuma`).toBe(true)
  })
})

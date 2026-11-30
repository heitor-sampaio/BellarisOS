import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A6 da 51ª (princípio 7: o nome certo à vista). O botão que abre "Configurar
 * funis" no quadro era só o ícone (o nome só no `title`, que aparece ao parar
 * o mouse em cima). Agora ele diz o nome, ao lado do ícone, como o "Nova
 * oportunidade" ao lado dele.
 */
const f = readFileSync(join(__dirname, '..', 'components', 'branch', 'crm-stage-settings.tsx'), 'utf8')

describe('A6 da 51ª: o botão de "Configurar funis" diz o nome', () => {
  it('o texto do botão (fora do title) é "Configurar funis"', () => {
    const inicio = f.indexOf('onClick={open}')
    expect(inicio).toBeGreaterThan(-1)
    const botao = f.slice(inicio, f.indexOf('</button>', inicio))
    const semTitle = botao.replace(/title="[^"]*"/g, '')
    expect(semTitle).toMatch(/>\s*(<Settings2[^>]*\/>\s*)?Configurar funis\s*$/)
  })
})

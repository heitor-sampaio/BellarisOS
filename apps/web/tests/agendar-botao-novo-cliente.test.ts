import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R73 (o Heitor, 01/12: "\"Novo cliente\" (a proposta)"; AG-13): no "+ Agendar",
 * o botão da cliente nova abaixo da busca se chama "Novo cliente", no mesmo
 * lugar, e o da lista vazia "+ Novo cliente". Só o nome muda. Era "Não é
 * cliente ainda? Use nome e telefone" e "+ Agendar com nome e telefone", e a
 * dona procurou "Novo cliente" (A2 da 55ª).
 */

const WEB = join(__dirname, '..')
const ler = (f: string) => readFileSync(join(WEB, f), 'utf8')

describe('R73: o botão da cliente nova no Agendar se chama "Novo cliente"', () => {
  it('o botão abaixo da busca e o da lista vazia', () => {
    const f = ler('components/branch/appointment-modal.tsx')
    expect(f).toMatch(/<UserPlus size=\{13\} \/> Novo cliente\s*<\/button>/)
    expect(f).toMatch(/>\s*\+ Novo cliente\s*<\/button>/)
    expect(f).not.toContain('Não é cliente ainda')
    expect(f).not.toContain('+ Agendar com nome e telefone')
  })

  it('nenhum texto da tela (Copilot, dicas) nem E2E guarda o nome antigo', () => {
    const achados: string[] = []
    const varrer = (dir: string) => {
      for (const e of readdirSync(join(WEB, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`
        if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules') varrer(rel); continue }
        if (!/\.(tsx?|mjs)$/.test(e.name) || rel === 'tests/agendar-botao-novo-cliente.test.ts') continue
        const t = ler(rel)
        if (t.includes('Não é cliente ainda') || t.includes('Use nome e telefone') || t.includes('Agendar com nome e telefone')) achados.push(rel)
      }
    }
    for (const d of ['app', 'components', 'lib', 'actions', 'e2e', 'tests']) varrer(d)
    expect(achados).toEqual([])
  })
})

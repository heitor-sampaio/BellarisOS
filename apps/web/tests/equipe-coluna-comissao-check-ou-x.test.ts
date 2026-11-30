import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { recebeComissao } from '@/lib/comissoes/chip-do-membro'

/**
 * R64 (o Heitor, 30/11: "Coloca um header de comissão na coluna, e quem recebe
 * comissão tem um check quem nào ganha tem um x. Ao passar o mouse por cima,
 * mostra um hint com o texto completo."; A2 da 51ª): a Equipe ganha a coluna
 * "Comissão"; cada linha mostra ✓ (recebe) ou ✗ (não ganha), e o texto inteiro
 * do chip vai na dica (title) — e no texto para leitor de tela, que é o nome
 * que os testes leem.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('quem recebe comissão', () => {
  it('com a padrão, com exceção ou com a de venda: recebe', () => {
    expect(recebeComissao({ padrao: '25%', excecoes: 0, vendaPct: null, atende: true })).toBe(true)
    expect(recebeComissao({ padrao: null, excecoes: 2, vendaPct: null, atende: true })).toBe(true)
    expect(recebeComissao({ padrao: null, excecoes: 0, vendaPct: 3, atende: true })).toBe(true)
  })
  it('quem só vende recebe a do pacote ou do produto vendido', () => {
    expect(recebeComissao({ padrao: null, excecoes: 0, vendaPct: null, atende: false })).toBe(true)
  })
  it('quem atende sem comissão nenhuma: não ganha', () => {
    expect(recebeComissao({ padrao: null, excecoes: 0, vendaPct: null, atende: true })).toBe(false)
    expect(recebeComissao({ padrao: null, excecoes: 0, vendaPct: 0, atende: true })).toBe(false)
  })
})

describe('o botão da comissão', () => {
  const comp = fonte('components/admin/comissao-do-membro.tsx')
  const botao = comp.slice(comp.indexOf('<button type="button" onClick={abrir}'), comp.indexOf('</button>', comp.indexOf('<button type="button" onClick={abrir}')))
  it('mostra o ✓ ou o ✗, não a frase', () => {
    expect(botao).toMatch(/recebe \? <Check /)
    expect(botao).toMatch(/: <X /)
    expect(botao).not.toMatch(/WebkitLineClamp/)
  })
  it('a frase inteira vai na dica (title) e para o leitor de tela', () => {
    expect(botao).toMatch(/title=\{textoDoChip\}/)
    expect(botao).toMatch(/<span data-texto-do-chip className="sr-only">\{textoDoChip\}<\/span>/)
  })
})

describe('a coluna "Comissão" nas duas Equipes', () => {
  for (const tela of ['app/admin/team/page.tsx', 'app/[slug]/team/page.tsx']) {
    it(tela, () => {
      const f = fonte(tela)
      expect(f).toMatch(/'Comissão'/)
      expect(f).toMatch(/data-label="Comissão"/)
      // Quem não atende nem vende também tem o ✗ (sem abrir nada).
      expect(f).toMatch(/<SemComissao /)
    })
  }
})

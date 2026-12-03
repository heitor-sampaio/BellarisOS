import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A2 da 64ª [princípio 3; A16 da 18ª]: a Nova oportunidade gravou os 13
 * primeiros de um telefone de 14 dígitos sem avisar — `maskTelefoneDigitando`
 * corta, e só o cadastro rápido da agenda dizia (`temDigitosDeMais`). Todo
 * campo de telefone com a máscara avisa, no próprio campo, como a agenda:
 * "Número com dígitos a mais: confira. Ficou …". Só avisa; não recusa.
 *
 * O teste acha os campos sozinho: todo `.tsx` de `app/` e `components/` que
 * mascara o que se digita (`maskTelefoneDigitando(e.target.value)` ou
 * `maskPhoneDigitando(e.target.value)`) confere os dígitos a mais e mostra o
 * aviso. Cada máscara tem a sua conferência: `maskTelefoneDigitando` não corta
 * o número com "+" (`temDigitosDeMais`); `maskPhoneDigitando` corta em 11 também
 * com ele (`passaDaMascaraDoTelefone`).
 */

const WEB = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(WEB, rel), 'utf8')

function tsxDe(pasta: string): string[] {
  const saida: string[] = []
  for (const e of readdirSync(join(WEB, pasta), { withFileTypes: true })) {
    const rel = `${pasta}/${e.name}`
    if (e.isDirectory()) saida.push(...tsxDe(rel))
    else if (e.name.endsWith('.tsx')) saida.push(rel)
  }
  return saida
}

const quantas = (f: string, trecho: string) => f.split(trecho).length - 1

/**
 * Fica de fora, por nome, só o campo com o texto próprio exigido por teste
 * antigo: o cadastro rápido da agenda (`tests/atritos-da-18-atendimento.test.ts`
 * exige a frase escrita nele).
 */
const COM_O_TEXTO_PROPRIO = new Set(['components/branch/appointment-modal.tsx'])

const CAMPOS = [...tsxDe('app'), ...tsxDe('components')]
  .map(rel => rel.replace(/\\/g, '/'))
  .map(rel => ({ rel, f: ler(rel) }))
  .filter(({ f }) => f.includes('maskTelefoneDigitando(e.target.value)') || f.includes('maskPhoneDigitando(e.target.value)'))

describe('A2 da 64ª: o telefone com dígitos a mais avisa em todo campo com a máscara', () => {
  it('o aviso é o mesmo da agenda', () => {
    const f = ler('components/shared/aviso-dos-digitos-a-mais.tsx')
    expect(f).toContain('Número com dígitos a mais: confira. Ficou')
    expect(f).toContain('data-telefone-com-digitos-a-mais')
  })

  // A máscara do telefone da unidade (maskPhoneDigitando) corta em 11 também
  // com o "+" (que temDigitosDeMais deixa passar: no cadastro o "+" não se corta).
  it('a máscara da unidade: passa de 11 dígitos, com ou sem o "+"', async () => {
    const { passaDaMascaraDoTelefone, maskPhoneDigitando } = await import('@estetica-os/utils')
    expect(passaDaMascaraDoTelefone('(81) 99800-002111')).toBe(true)
    expect(passaDaMascaraDoTelefone('81998000021')).toBe(false)
    expect(passaDaMascaraDoTelefone('5581998000021')).toBe(false)
    expect(passaDaMascaraDoTelefone('+351 912 345 678')).toBe(true)
    expect(maskPhoneDigitando('+351 912 345 678')).toBe('(35) 19123-4567')
    expect(passaDaMascaraDoTelefone('')).toBe(false)
  })

  it('a varredura acha os campos conhecidos (ela não pode passar por não achar nada)', () => {
    const achados = CAMPOS.map(c => c.rel)
    for (const conhecido of [
      'components/branch/crm-lead-modal.tsx',
      'components/branch/client-form.tsx',
      'components/admin/branch-form.tsx',
      'components/setup/setup-wizard.tsx',
    ]) expect(achados).toContain(conhecido)
  })

  for (const { rel, f } of CAMPOS.filter(c => !COM_O_TEXTO_PROPRIO.has(c.rel))) {
    it(`${rel}: cada campo com a máscara confere os dígitos a mais e mostra o aviso`, () => {
      const doCadastro = quantas(f, 'maskTelefoneDigitando(e.target.value)')
      const daUnidade = quantas(f, 'maskPhoneDigitando(e.target.value)')
      expect(quantas(f, 'temDigitosDeMais(e.target.value)'), 'maskTelefoneDigitando → temDigitosDeMais').toBeGreaterThanOrEqual(doCadastro)
      expect(quantas(f, 'passaDaMascaraDoTelefone(e.target.value)'), 'maskPhoneDigitando → passaDaMascaraDoTelefone').toBeGreaterThanOrEqual(daUnidade)
      expect(quantas(f, '<AvisoDosDigitosAMais'), 'um aviso por campo').toBeGreaterThanOrEqual(doCadastro + daUnidade)
    })
  }
})

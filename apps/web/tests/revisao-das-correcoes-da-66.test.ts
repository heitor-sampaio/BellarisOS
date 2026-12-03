import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A revisão das correções da 66ª simulação: o que a fonte tem de dizer.
 *
 * - A tela de Documentos não engole o erro de quem completa o cadastro
 *   (CLAUDE.md §14, "Descartar o error de uma query"): sobe, como nas duas
 *   fichas.
 * - A dica da aba Cargos, a quem só lê (CG-17), não diz o que ela não pode
 *   fazer ("Crie um cargo com qualquer nome…").
 * - O peso da fonte vem do token (`--weight-*`), não de um número à mão
 *   (design.md; §14, "Escrever cor/sombra/raio/tamanho de fonte à mão").
 */
const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8')

describe('a revisão das correções da 66ª', () => {
  it('Documentos: quem completa o cadastro sem .catch que descarta o erro', () => {
    const f = ler('app/_shared/documentos-emitidos.tsx')
    expect(f).toMatch(/quemCompletaOCadastro\(ctx\.tenantId!, b\)/)
    expect(f).not.toMatch(/quemCompletaOCadastro\([^)]*\)\.catch\(/)
  })

  it('Cargos: a quem só lê, a dica não diz "Crie um cargo"', () => {
    const f = ler('app/_shared/configuracoes.tsx')
    const dica = f.slice(f.indexOf('rotulo="Sobre os cargos"'), f.indexOf('</Dica>', f.indexOf('rotulo="Sobre os cargos"')))
    expect(dica).toMatch(/!soLeitura && [\s\S]*Crie um cargo com qualquer nome/)
  })

  it('o peso da fonte das linhas novas vem do token', () => {
    const perfil = ler('components/branch/client-profile.tsx')
    const estorno = perfil.slice(perfil.indexOf('<span data-estorno-parcial-do-lancamento'), perfil.indexOf('{t.estornoParcial}'))
    expect(estorno).toContain("fontWeight: 'var(--weight-semibold)'")
    expect(estorno).not.toMatch(/fontWeight: \d/)
    const termos = ler('components/shared/termos-do-cliente.tsx')
    const link = termos.slice(termos.indexOf('data-completar-cadastro'), termos.indexOf('Completar o cadastro', termos.indexOf('data-completar-cadastro')))
    expect(link).toContain("fontWeight: 'var(--weight-bold)'")
    expect(link).not.toMatch(/fontWeight: \d/)
  })
})

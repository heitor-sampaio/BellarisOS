import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { InjectableMapValue } from '@/lib/anamnesis'
import type { VersaoDoRegistro } from '@/lib/prontuario/anotacoes-e-versoes'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }))
vi.mock('@/actions/prontuario', () => ({ acrescentarAnotacao: async () => ({}) }))

/**
 * PT-05, PT-11 e PT-18, da conferência das regras sem teste (17/12).
 *
 * PT-18: o produto do ponto escrito fora do estoque fica, marcado "(fora do estoque)".
 * PT-11: "Editado por X em dd/mm": o dia, sem a hora.
 * PT-05: a cliente não recebe no pacote LGPD a lista de quem abriu o
 * prontuário. É a AUSÊNCIA de uma leitura, então se prova lendo o fonte do
 * pacote: nenhum arquivo de lib/lgpd lê `prontuario_acessos` nem importa a
 * leitura dela (lib/prontuario/acessos).
 */

const limpo = (html: string) => html.replace(/<!-- -->/g, '')

describe('PT-18: o produto escrito fora do estoque fica, marcado', () => {
  async function desenhar(produto: string) {
    const { InjectableMapField } = await import('@/components/branch/injectable-map-field')
    const value: InjectableMapValue = {
      view: 'rosto_f', confirmedAt: null,
      points: [{ id: 'p1', x: 0.5, y: 0.4, product: produto, dose: 4, unit: 'U', applied: null, view: 'rosto_f' }],
    }
    return limpo(renderToStaticMarkup(createElement(InjectableMapField, {
      value, products: [{ name: 'Toxina A', unit: 'U' }], canEdit: true, onChange: () => {},
    })))
  }

  it('PT-18: o produto que não está na lista do estoque aparece como "(fora do estoque)"', async () => {
    const html = await desenhar('Toxina escrita à mão')
    expect(html).toContain('>Toxina escrita à mão (fora do estoque)</option>')
    expect(html).toContain('>Toxina A</option>')
  })

  it('PT-18: o produto do estoque não leva a marca', async () => {
    const html = await desenhar('Toxina A')
    expect(html).not.toContain('(fora do estoque)')
  })
})

describe('PT-11: "Editado por X em dd/mm", o dia sem a hora', () => {
  it('PT-11: a linha diz quem corrigiu e o dia, sem a hora', async () => {
    const { RegistroEditado } = await import('@/components/branch/anotacoes-do-atendimento')
    const versoes: VersaoDoRegistro[] = [{
      id: 'v1', evolucao: 'Antes', intercorrencias: null, ficha: null,
      // 05/12 às 10:45 em Brasília (o fuso padrão da tela).
      editadaPorNome: 'Ana Souza', substituidaEm: '2026-12-05T13:45:00Z',
    }]
    const html = limpo(renderToStaticMarkup(createElement(RegistroEditado, { versoes, appointmentId: 'a1', slug: 'u1' })))
    expect(html).toContain('>Editado por Ana Souza em 05/12<')
    expect(html).not.toContain('10:45')
    expect(html).toContain('ver a anterior')
  })
})

describe('PT-05 (leitura do fonte): o pacote LGPD não leva quem abriu o prontuário', () => {
  const PASTA = join(__dirname, '..', 'lib', 'lgpd')
  const arquivos = readdirSync(PASTA).filter(f => f.endsWith('.ts'))

  it('PT-05: nenhum arquivo do pacote lê prontuario_acessos', () => {
    expect(arquivos).toContain('export.ts')
    for (const f of arquivos) {
      expect(readFileSync(join(PASTA, f), 'utf8'), f).not.toMatch(/prontuario_acessos/)
    }
  })

  it('PT-05: nenhum arquivo do pacote importa a leitura dos acessos', () => {
    for (const f of arquivos) {
      expect(readFileSync(join(PASTA, f), 'utf8'), f).not.toMatch(/['"]@\/lib\/prontuario\/acessos['"]/)
    }
  })
})

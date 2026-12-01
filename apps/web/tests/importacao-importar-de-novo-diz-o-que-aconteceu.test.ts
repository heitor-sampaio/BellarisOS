import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A9 da 55ª simulação (princípio 3; IM-10 "importar de novo é seguro", IM-18;
 * decisão do Claude, 01/12): a 2ª importação do mesmo arquivo não muda nada, e
 * o resultado dizia "das 11 que entraram, 4 com aviso" e "Entrou em <ficha>",
 * com 0 novos e 0 completados. A linha que não mudou nada já estava na ficha.
 */

const fonte = (f: string) => readFileSync(path.join(__dirname, '..', f), 'utf8')

describe('a linha juntada que não mudou nada diz que já estava, não que entrou', () => {
  it('"Já estava em Helena Prado (o mesmo CPF)…"', async () => {
    const { avisoDaLinhaJuntada } = await import('@/lib/importacao/o-que-entra')
    expect(avisoDaLinhaJuntada({
      como: 'cpf', mudou: false,
      existente: { nome: 'Helena Prado', email: null },
      linha: { nome: 'Helena P. Souza', email: null },
    } as Parameters<typeof avisoDaLinhaJuntada>[0])).toBe('Já estava em Helena Prado (o mesmo CPF). Ficou de fora: o nome “Helena P. Souza” — Helena Prado já tem.')
  })

  it('a importação diz se a linha mudou a ficha ou o contato', () => {
    const f = fonte('lib/importacao/processar.ts')
    expect(f.match(/avisoDaLinhaJuntada\(\{[^}]*?mudou:/g)?.length).toBeGreaterThanOrEqual(2)
  })
})

describe('o placar sem nada que entrou não diz "das N que entraram"', () => {
  it('"0 novos · 0 completados · 11 sem mudança · 0 recusadas · 4 com aviso"', async () => {
    const { placarDaImportacao } = await import('@/lib/importacao/o-que-entra')
    expect(placarDaImportacao({ novas: 0, completadas: 0, semMudanca: 11, comAviso: 4, recusadas: 0, oportunidades: 0 }))
      .toBe('0 novos · 0 completados · 11 sem mudança · 0 recusadas · 4 com aviso')
  })

  it('o resultado não diz "linhas entraram com aviso" quando nada entrou', () => {
    const f = fonte('components/branch/importador-de-contatos.tsx')
    expect(f).toContain('rotuloDasLinhasComAviso(')
  })

  it('o rótulo das linhas com aviso no resultado', async () => {
    const m = await import('@/lib/importacao/o-que-entra') as Record<string, unknown>
    const f = m.rotuloDasLinhasComAviso as ((a: { novas: number; completadas: number; comAviso: number }) => string) | undefined
    expect(typeof f).toBe('function')
    expect(f!({ novas: 0, completadas: 0, comAviso: 4 })).toBe('4 linhas com aviso:')
    expect(f!({ novas: 0, completadas: 0, comAviso: 1 })).toBe('1 linha com aviso:')
    expect(f!({ novas: 2, completadas: 1, comAviso: 1 })).toBe('1 linha entrou com aviso:')
    expect(f!({ novas: 1250, completadas: 0, comAviso: 1001 })).toBe('1.001 linhas entraram com aviso:')
  })
})

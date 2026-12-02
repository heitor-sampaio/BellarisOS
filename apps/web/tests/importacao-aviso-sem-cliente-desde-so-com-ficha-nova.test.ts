import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A8 da 63ª (crm-inbox IM-12, princípio 3): a prévia da mesma planilha de novo
 * avisava "Sem uma coluna em “Cliente desde”, as fichas novas contam…" sem
 * nenhuma ficha nova. O aviso fala das fichas novas: só aparece quando a
 * importação cria alguma — pela mesma conta do botão, depois de o cruzamento
 * chegar (até lá a prévia não sabe quem é novo; D2 da 62ª). Decisão do Claude,
 * 02/12, 63ª.
 */
describe('o aviso sem "Cliente desde" só com ficha nova', () => {
  it('quantas novas: as prontas menos as que juntam na planilha e as que completam quem existe', async () => {
    const { quantasNovas } = await import('@/lib/importacao/o-que-entra')
    expect(quantasNovas({ prontas: 11, juntamNaPlanilha: 0, completam: 11 })).toBe(0)
    expect(quantasNovas({ prontas: 10, juntamNaPlanilha: 1, completam: 3 })).toBe(6)
    expect(quantasNovas({ prontas: 2, juntamNaPlanilha: 1, completam: 2 })).toBe(0)
  })

  it('o botão conta as novas pela mesma conta', async () => {
    const { textoDoBotaoDeImportar } = await import('@/lib/importacao/o-que-entra')
    expect(textoDoBotaoDeImportar({ destino: 'clientes', prontas: 11, juntamNaPlanilha: 0, completam: 11 }))
      .toBe('Importar 11 linhas: nenhuma ficha nova, 11 completam quem já existe')
  })

  it('a prévia só desenha o aviso com o cruzamento chegado e alguma ficha nova', () => {
    const f = readFileSync(join(__dirname, '..', 'components', 'branch', 'importador-de-contatos.tsx'), 'utf8')
    expect(f).toMatch(/const haFichaNova = cruzados !== null && quantasNovas\(\{ prontas, juntamNaPlanilha, completam: completamQuemExiste \}\) > 0/)
    const aviso = f.indexOf('{avisoSemClienteDesde(destino, mapa) && (')
    const condicao = f.lastIndexOf('{haFichaNova && (', aviso)
    expect(condicao, 'o aviso dentro de "haFichaNova"').toBeGreaterThan(0)
    expect(aviso - condicao).toBeLessThan(200)
  })
})

import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

/**
 * O ícone dos quatro apps e do app Android é o emblema branco sobre o rosé (o Heitor, 01/12: "Ajusta o favicon da
 * pagina e do app pra usar os novos ícones que geramos, de preferencia o rose com busto branco").
 *
 * E o aviso do navegador (`public/sw.js`) pedia `/icon-192.png` e `/icon-72.png`, que não existiam: o aviso saía
 * sem ícone. Todo ícone que o sw.js pede existe em `public/`.
 */

const raiz = path.resolve(__dirname, '..', '..', '..')
const arq = (p: string) => path.join(raiz, p)
// o favicon.ico que o create-next-app traz (o triângulo da Vercel)
const FAVICON_DO_NEXT = 'c30c7d42707a47a3f4591831641e50dc'

describe('os ícones da marca', () => {
  it('todo ícone que o aviso do navegador pede existe em public/', () => {
    const sw = readFileSync(arq('apps/web/public/sw.js'), 'utf8')
    const pedidos = [...sw.matchAll(/(?:icon|badge)\s*:\s*'([^']+)'/g)].map((m) => m[1]!)
    expect(pedidos.length).toBeGreaterThan(0)
    for (const p of pedidos) expect(existsSync(arq(`apps/web/public${p}`)), p).toBe(true)
  })

  for (const app of ['web', 'sistema', 'suporte', 'site']) {
    it(`${app}: favicon, ícone e ícone da Apple, no rosé`, () => {
      for (const f of ['favicon.ico', 'icon.svg', 'apple-icon.png']) {
        expect(existsSync(arq(`apps/${app}/app/${f}`)), `apps/${app}/app/${f}`).toBe(true)
      }
      const md5 = createHash('md5').update(readFileSync(arq(`apps/${app}/app/favicon.ico`))).digest('hex')
      expect(md5).not.toBe(FAVICON_DO_NEXT)
      expect(readFileSync(arq(`apps/${app}/app/icon.svg`), 'utf8')).toMatch(/#c34d6b/i)
    })
  }

  it('o fundo do ícone do Android é o rosé', () => {
    const cor = readFileSync(arq('apps/native/android/app/src/main/res/values/ic_launcher_background.xml'), 'utf8')
    expect(cor).toMatch(/#C34D6B/i)
  })
})

import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * D1 da 63ª simulação (CLAUDE.md §6: "layout e página renderizam em
 * PARALELO"; §11: a abrangência se confere por si). Quem só alcança a unidade
 * A pedia `/admin/financeiro/comissoes` ou `/<unidade-B>/estoque`: o layout
 * respondia 307, mas a página rodava junto e o CORPO da resposta levava o que
 * ela leu (as comissões, o Financeiro e o estoque de B).
 *
 * Toda tela de equipe dos dois portais (page.tsx e os layouts de dentro, que
 * também rodam em paralelo com o do portal) confere a abrangência ANTES de ler:
 * `portalDaRede()` no `/admin`, `portalDaUnidade(slug)` no `/[slug]`
 * (`lib/abrangencia-do-portal.ts`, o mesmo que os dois layouts usam).
 *
 * Fica de fora, por regra explícita, a página cujo corpo é SÓ o desvio: ler
 * `params`/`searchParams` e chamar `redirect(...)` ou `notFound()`. Ela não lê
 * nada, e a página de destino confere.
 */
const app = path.join(__dirname, '..', 'app')

function arquivos(dir: string, nomes: RegExp): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return arquivos(p, nomes)
    return nomes.test(e.name) ? [p] : []
  })
}

const rel = (p: string) => path.relative(path.join(__dirname, '..'), p).split(path.sep).join('/')

/** As telas de equipe de um portal: as page.tsx e os layouts de DENTRO (o do portal é o próprio helper). */
function telasDoPortal(portal: 'admin' | '[slug]'): string[] {
  const raiz = path.join(app, portal)
  return arquivos(raiz, /^(page|layout)\.tsx$/)
    .filter(p => p !== path.join(raiz, 'layout.tsx'))
    .filter(p => !(portal === '[slug]' && p.startsWith(path.join(raiz, 'cliente') + path.sep)))
    .map(rel)
    .sort()
}

/** O corpo da função exportada por padrão, sem os comentários. */
function corpoDoPadrao(fonte: string): string {
  const texto = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const i = texto.indexOf('export default')
  if (i < 0) return ''
  // Os parâmetros (com os tipos, que têm chaves) vão até o `)` que fecha o primeiro `(`.
  let k = texto.indexOf('(', i)
  for (let nivel = 0; k < texto.length; k++) {
    if (texto[k] === '(') nivel++
    else if (texto[k] === ')' && --nivel === 0) break
  }
  const abre = texto.indexOf('{', k)
  for (let j = abre, nivel = 0; j < texto.length; j++) {
    if (texto[j] === '{') nivel++
    else if (texto[j] === '}' && --nivel === 0) return texto.slice(abre + 1, j)
  }
  return texto.slice(abre + 1)
}

/** A espera que só lê os parâmetros da rota (`params`, `searchParams`, os dois juntos). */
const PARAMETROS = String.raw`(params|searchParams|props\.params|props\.searchParams|Promise\.all\(\[\s*(params|searchParams)\s*(,\s*(params|searchParams)\s*)?\]\))`
const LE_OS_PARAMETROS = new RegExp(String.raw`^const .+ = await ${PARAMETROS}$`)
const ESPERA_DOS_PARAMETROS = new RegExp(String.raw`^${PARAMETROS}(?![\w$])`)

/** A regra da página que só desvia: cada linha lê os parâmetros ou é o `redirect`/`notFound`. */
function soDesvia(corpo: string): boolean {
  const linhas = corpo.split('\n').map(l => l.trim()).filter(Boolean)
  if (!linhas.length) return false
  const ultima = linhas[linhas.length - 1] ?? ''
  if (!/^(redirect|notFound)\(.*\)$/.test(ultima)) return false
  return linhas.slice(0, -1).every(l => LE_OS_PARAMETROS.test(l))
}

/** O primeiro `await` que não é dos parâmetros é a trava do portal. */
function conferePrimeiro(corpo: string, trava: 'portalDaRede' | 'portalDaUnidade'): boolean {
  const esperas = [...corpo.matchAll(/await\s+([^\n;]+)/g)].map(m => (m[1] ?? '').trim())
  const primeira = esperas.find(e => !ESPERA_DOS_PARAMETROS.test(e))
  return !!primeira && primeira.startsWith(`${trava}(`)
}

describe('toda tela de equipe confere a abrangência antes de ler (D1 da 63ª)', () => {
  it('a regra da página que só desvia aceita o redirect de uma linha e recusa o que lê', () => {
    expect(soDesvia(`const { slug } = await params\n  redirect(\`/\${slug}/team\`)`)).toBe(true)
    expect(soDesvia(`redirect('/admin/team')`)).toBe(true)
    expect(soDesvia(`notFound()`)).toBe(true)
    expect(soDesvia(`const ctx = await getTenantContext()\n  redirect('/x')`)).toBe(false)
    expect(soDesvia(`const ctx = await getTenantContext()\n  return <Tela />`)).toBe(false)
  })

  for (const [portal, trava] of [['admin', 'portalDaRede'], ['[slug]', 'portalDaUnidade']] as const) {
    it(`${portal}: cada page.tsx e layout de dentro chama ${trava}() antes de qualquer leitura`, () => {
      const telas = telasDoPortal(portal)
      expect(telas.length).toBeGreaterThan(10)
      const semTrava = telas.filter(p => {
        const corpo = corpoDoPadrao(fs.readFileSync(path.join(__dirname, '..', p), 'utf8'))
        if (soDesvia(corpo)) return false
        return !conferePrimeiro(corpo, trava)
      })
      expect(semTrava, `telas de app/${portal} sem ${trava}() como primeira espera`).toEqual([])
    })
  }

  it('os dois layouts dos portais usam o mesmo helper (a regra mora num lugar só)', () => {
    const rede = fs.readFileSync(path.join(app, 'admin', 'layout.tsx'), 'utf8')
    const unidade = fs.readFileSync(path.join(app, '[slug]', 'layout.tsx'), 'utf8')
    expect(/await portalDaRede\(\)/.test(rede), 'app/admin/layout.tsx chama portalDaRede()').toBe(true)
    expect(/await abrirPortalDaUnidade\(slug\)/.test(unidade), 'app/[slug]/layout.tsx chama abrirPortalDaUnidade(slug)').toBe(true)
    // A decisão saiu dos layouts: nada de conferir a abrangência à mão ali.
    expect(/ctx\.branchId !== null && !ctx\.isNetworkAdmin/.test(rede), 'a condição à mão no layout da rede').toBe(false)
    expect(/getCachedBranchBySlug|alcancaUnidade\(/.test(unidade), 'a unidade do endereço conferida à mão no layout da unidade').toBe(false)
  })
})

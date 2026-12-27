import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { Hero, Final } from '@/components/conteudo'
import { Precos } from '@/components/precos'
import { perguntasDoSite } from '@/lib/perguntas'
import { textoParaIAs } from '@/lib/llms'

/**
 * ST-04 (Conferência 2, Site, 16/12): o site descreve o teste como o sistema o dá. Desde 27/12 o teste tem o
 * Copilot (o Heitor: "o teste gratis é pra liberar o copilot tb"), e a ressalva "menos o Copilot" saiu. Quem
 * escolhe o plano é a própria rede, no sistema (o Heitor, 09/12: "a qualquer momento durante o teste, ou ao final,
 * escolher um plano e fazer uma assinatura").
 */
const links = { comecar: 'https://c.test/register', entrar: 'https://c.test/login', privacidade: 'https://p.test' } as never
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<!-- -->/g, '')

describe('toda chamada do teste diz tudo liberado, com o Copilot dentro', () => {
  for (const prazo of ['14 dias', null]) {
    it(`o topo, os preços e o fim da página (${prazo ?? 'sem o prazo'})`, () => {
      for (const t of [html(createElement(Hero, { links, prazo })), html(createElement(Final, { links, prazo })), html(createElement(Precos, { planos: null, comecar: 'https://c.test', prazo }))]) {
        expect(t).toMatch(/tudo liberado/i)
        expect(t).not.toMatch(/menos o Copilot/i)
      }
    })
  }
  it('nenhum texto do código do site traz a ressalva antiga', () => {
    const raiz = path.resolve(__dirname, '..')
    for (const a of ['components/conteudo.tsx', 'components/precos.tsx', 'components/calculadora.tsx', 'lib/perguntas.ts', 'lib/llms.ts']) {
      expect(fs.readFileSync(path.join(raiz, a), 'utf8'), a).not.toMatch(/menos o Copilot|Copilot não entra no teste/i)
    }
  })
  it('a pergunta do teste e o /llms.txt dizem que o Copilot entra', () => {
    const como = perguntasDoSite(null, 14).find(q => q.p === 'Como funciona o teste grátis?')!.r
    expect(como).toContain('inclusive o Copilot')
    // Depois do teste, ele depende do plano: a página não promete o contrário.
    expect(como).toMatch(/Depois do teste, o Copilot vem com um plano que o inclua/)
    const ias = textoParaIAs({ site: 'https://s.test', comecar: 'https://c.test', privacidade: 'https://p.test', planos: null, perguntas: [], diasDeTeste: 14 })
    expect(ias.split('\n').find(l => l.startsWith('- Teste grátis'))).toContain('inclusive o Copilot')
  })
})

it('quem escolhe o plano é a rede, no sistema', () => {
  const como = perguntasDoSite(null, 14).find(q => q.p === 'Como funciona o teste grátis?')!.r
  expect(como).not.toContain('combinamos')
  expect(como).toMatch(/você escolhe o plano dentro do sistema/)
})

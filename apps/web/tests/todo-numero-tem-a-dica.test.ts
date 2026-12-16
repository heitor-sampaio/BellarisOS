import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { DEFINICOES } from '@/lib/metrics/definicoes'

/**
 * Conferência 2, Indicadores (DI-03: "Todo número tem ao lado o "i" que abre a
 * definição do que ele conta"; DI-04: as dicas do lucro e do faturamento dizem
 * que a perda e o ajuste de estoque são métrica e não entram no lucro). Os
 * Relatórios tinham 46 cartões e quadros sem a dica, e o dashboard da rede, 19.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

/** Os cartões e quadros do arquivo, com os atributos de cada um. */
function cartoes(rel: string) {
  const s = ts.createSourceFile(rel, fonte(rel), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const achados: { nome: string; atributos: string[] }[] = []
  const ver = (n: ts.Node) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && ['SCard', 'KpiCard'].includes(n.tagName.getText())) {
      const props = n.attributes.properties.filter(ts.isJsxAttribute)
      const nome = props.find(p => ['title', 'label'].includes(p.name.getText()))?.initializer?.getText() ?? '?'
      const atributos = props.map(p => p.name.getText())
      // A dica também vale na linha da base, logo abaixo do título (<BaseDaAba dica=…>).
      if (ts.isJsxOpeningElement(n) && n.parent.children.some(f => ts.isJsxSelfClosingElement(f) && f.tagName.getText() === 'BaseDaAba')) atributos.push('dica')
      achados.push({ nome, atributos })
    }
    ts.forEachChild(n, ver)
  }
  ver(s)
  return achados
}

// O quadro da aba Comercial sem dados: só a mensagem de vazio, sem número.
const SEM_NUMERO = ['{REPORT_TAB_LABELS.comercial}']

describe('todo número tem a dica (DI-03)', () => {
  it('os cartões e quadros dos Relatórios e os cartões do dashboard da rede', () => {
    for (const arquivo of ['components/admin/reports-bi-view.tsx', 'components/admin/admin-dashboard-view.tsx']) {
      const todos = cartoes(arquivo)
      expect(todos.length, arquivo).toBeGreaterThan(5)
      const sem = todos.filter(c => !SEM_NUMERO.includes(c.nome) && !c.atributos.includes('dica') && !c.atributos.includes('sobre')).map(c => c.nome)
      expect(sem, arquivo).toEqual([])
    }
  })

  it('os quadros do dashboard da rede, no título', () => {
    const s = fonte('components/admin/admin-dashboard-view.tsx')
    for (const titulo of [
      'Ranking de unidades', "{umaUnidade ? 'Hoje' : 'Hoje na rede'}", 'Giro {rotulo.doPeriodo}', 'Produtos zerados', 'Estoque baixo',
      'Ranking — Procedimentos realizados', 'Ranking — Recorrência', 'Ranking — Procedimentos por margem',
      '⚠ Procedimentos pior avaliados', 'Ranking — Mais solicitados', 'Ranking — Comissão', '★ Melhor avaliados', '⚠ Pior avaliados',
      'Ranking — Valor gasto', "Ranking — Recorrência{unidadeRecortada ? ' nesta unidade' : ''}", 'Faixa etária', 'Ranking — Localização',
      'Funil de oportunidades por etapa', 'Taxa de conversão',
    ]) {
      const literal = titulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      expect(s, titulo).toMatch(new RegExp(`<ComDica dica=\\{[^\\n]+\\}>${literal}`))
    }
  })
})

describe('a perda e o ajuste de estoque nas dicas do lucro e do faturamento (DI-04)', () => {
  const FRASE = /perda e o ajuste de estoque são métrica \(aparecem em Relatórios → Estoque\) e não entram no lucro/
  it('a Visão geral dos Relatórios e a evolução do dashboard da rede', () => {
    expect(DEFINICOES.lucro.texto).toMatch(FRASE)
    expect(DEFINICOES.custoDoLucro.texto).toMatch(FRASE)
    // O resto do texto só abria no title, que o toque não mostra.
    expect(fonte('components/admin/evolution-chart.tsx')).toContain('<Dica rotulo={DEFINICOES.custoDoLucro.rotulo}>{DEFINICOES.custoDoLucro.texto}</Dica>')
  })
  it('o faturamento do dashboard da unidade', () => {
    expect((DEFINICOES as unknown as Record<string, { texto: string } | undefined>).perdaForaDoLucro?.texto).toMatch(/^A perda e o ajuste de estoque são métrica/)
    expect(fonte('app/[slug]/dashboard/page.tsx')).toMatch(/\{DEFINICOES\.receita\.texto\}[\s\S]{0,200}\{DEFINICOES\.perdaForaDoLucro\.texto\}/)
  })
})

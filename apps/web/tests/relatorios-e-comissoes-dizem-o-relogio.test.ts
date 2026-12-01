import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * A3 da 54ª (FU-04; a regra da `NotaDoFuso`, indicadores.md): numa rede toda em
 * Boa Vista, os Relatórios (as movimentações do Estoque) e as comissões
 * (o extrato e os fechamentos) mostravam a hora certa sem o nome do relógio.
 * A mesma `NotaDoFuso` da lista de Unidades e do Financeiro, que cala em Brasília.
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')

describe('A3: a hora dos Relatórios e das comissões diz o relógio', () => {
  it('Relatórios → Estoque, a coluna Data das movimentações', () => {
    const f = fonte('components', 'admin', 'reports-bi-view.tsx')
    const tabela = f.slice(f.indexOf('function MovimentosDoEstoque'))
    expect(tabela).toMatch(/>Data\{[^}]*<NotaDoFuso/)
  })

  it('Comissões: o cartão de cada pessoa (o extrato) e os últimos fechamentos', () => {
    const f = fonte('components', 'shared', 'financeiro-comissoes.tsx')
    const card = f.slice(f.indexOf('{r.branchName}</p>'), f.indexOf('{r.branchName}</p>') + 600)
    expect(card).toMatch(/<NotaDoFuso fuso=\{fusos\.get\(r\.branchId\) \?\? fuso\} \/>/)
    expect(f).toMatch(/<span>Últimos fechamentos<\/span><NotaDoFuso/)
  })
})

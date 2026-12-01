import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A7 da 55ª simulação, na janela do agendamento (PV-15, "A comanda paga mostra todas as formas"; MQ-15; princípio 3):
 * o "Recebido" da janela do agendamento pago (A23 da 39ª, `situacaoDaCobranca` → `recebido`) dizia só os lançamentos
 * do atendimento. Com produtos na comanda, ele diz as formas da comanda inteira, como a tela do atendimento
 * concluído: o mesmo `formasDaComandaDoAtendimento`, com os lançamentos dos produtos lidos num lugar só
 * (`pagamentosDosProdutosDaComanda`).
 */

const raiz = path.resolve(__dirname, '..')
const fonte = (arq: string) => readFileSync(path.join(raiz, arq), 'utf8')

describe('o "Recebido" da janela do agendamento diz as formas da comanda', () => {
  it('os pagamentos dos produtos da comanda se leem num lugar só, pela venda dos itens', () => {
    const l = fonte('lib/financeiro/produtos-da-comanda.ts')
    expect(l).toContain("import 'server-only'")
    expect(l).toContain('export async function pagamentosDosProdutosDaComanda(')
    expect(l).toContain("from('comanda_itens')")
    expect(l).toContain(".in('product_sale_id', vendas)")
  })
  it('situacaoDaCobranca junta os do atendimento e os dos produtos', () => {
    const a = fonte('actions/a-receber.ts')
    expect(a).toContain('pagamentosDosProdutosDaComanda(')
    expect(a).toContain('formasDaComandaDoAtendimento(')
  })
  it('a tela do atendimento usa o mesmo leitor', () => {
    expect(fonte('app/_shared/sessao-de-atendimento.tsx')).toContain('pagamentosDosProdutosDaComanda(')
  })
})

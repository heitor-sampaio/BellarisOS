import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFINICOES } from '@/lib/metrics/definicoes'

/**
 * DI-03 ("Todo número tem ao lado o 'i' que abre a definição do que ele
 * conta"): em Relatórios → Clientes só o Ticket médio tinha a dica; os Novos no
 * período, a Primeira vez (D11 da 47ª), e também o Total ativos, os Atendidos e
 * a Retenção da mesma linha, não. O "Novos Clientes" da Visão geral também não.
 * O texto sai da conta (`metrics_core`, `metrics_retention`,
 * `metrics_relatorio`; docs/regras/indicadores.md), escrito uma vez em
 * `lib/metrics/definicoes.ts`.
 */
const fonte = readFileSync(join(__dirname, '..', 'components/admin/reports-bi-view.tsx'), 'utf8')
const linhaDoCartao = (rotulo: string) =>
  fonte.split('\n').filter(l => l.includes('<KpiCard') && l.includes(`label="${rotulo}"`))

describe('Relatórios → Clientes: todo número com a dica', () => {
  it('as definições dizem o que cada número conta', () => {
    const d = DEFINICOES as Record<string, { rotulo: string; texto: string }>
    expect(d.novosClientes?.texto).toMatch(/Cliente desde/)
    expect(d.novosClientes?.texto).toMatch(/cadastro/)
    expect(d.novosClientes?.texto).toMatch(/antes do sistema/)
    expect(d.primeiraVez?.texto).toMatch(/primeira/i)
    expect(d.primeiraVez?.texto).toMatch(/qualquer unidade/)
    expect(d.atendidosNoPeriodo?.texto).toMatch(/concluído/)
    expect(d.retencao?.texto).toMatch(/÷/)
    expect(d.clientesAtivas?.texto).toMatch(/arquivada/)
  })

  it('cada cartão da aba passa a sua dica', () => {
    const esperado: Record<string, string> = {
      'Total Ativos': 'clientesAtivas',
      'Novos no Período': 'novosClientes',
      'Atendidos no Período': 'atendidosNoPeriodo',
      'Primeira Vez': 'primeiraVez',
      'Taxa de Retenção': 'retencao',
    }
    for (const [rotulo, chave] of Object.entries(esperado)) {
      const linhas = linhaDoCartao(rotulo)
      expect(linhas, rotulo).toHaveLength(1)
      expect(linhas[0], rotulo).toContain(`dica={DEFINICOES.${chave}}`)
    }
  })

  it('o "Novos Clientes" da Visão geral usa a mesma definição', () => {
    const linhas = linhaDoCartao('Novos Clientes')
    expect(linhas).toHaveLength(1)
    expect(linhas[0]).toContain('dica={DEFINICOES.novosClientes}')
  })
})

/**
 * A mesma DI-03 fora da aba Clientes: o "Lucro" (Visão geral e Financeiro) e a
 * "Margem" dos Relatórios não tinham a dica, nem o "Novos clientes" do
 * dashboard (o achado vizinho do D11 da 47ª). A conta é a de
 * `resultadoDoPeriodo` (lib/metrics/resultado.ts).
 */
describe('o Lucro, a Margem e os Novos clientes do dashboard com a dica', () => {
  it('as definições do lucro e da margem dizem a conta', () => {
    const d = DEFINICOES as Record<string, { rotulo: string; texto: string }>
    expect(d.lucro?.texto).toMatch(/taxas da maquininha/)
    expect(d.lucro?.texto).toMatch(/comissões/)
    expect(d.margem?.texto).toMatch(/÷/)
  })

  it('todo cartão "Lucro" e "Margem" dos Relatórios passa a dica', () => {
    for (const [rotulo, chave] of [['Lucro', 'lucro'], ['Margem', 'margem']] as const) {
      const linhas = linhaDoCartao(rotulo)
      expect(linhas.length, rotulo).toBeGreaterThan(0)
      for (const l of linhas) expect(l, rotulo).toContain(`dica={DEFINICOES.${chave}}`)
    }
  })

  it('o "Novos clientes" do dashboard usa a definição dos novos', () => {
    const painel = readFileSync(join(__dirname, '..', 'components/admin/admin-dashboard-view.tsx'), 'utf8')
    const i = painel.indexOf('label="Novos clientes"')
    expect(i).toBeGreaterThan(0)
    const cartao = painel.slice(painel.lastIndexOf('<KpiCard', i), painel.indexOf('/>}', i))
    expect(cartao).toContain('dica={DEFINICOES.novosClientes}')
  })
})

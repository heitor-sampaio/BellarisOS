import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as definicoes from '@/lib/metrics/definicoes'

/**
 * As correções da 76ª simulação (2026-12-09).
 */
const raiz = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(raiz, rel), 'utf8')
const { DEFINICOES } = definicoes
const dica = (definicoes as unknown as { dicaDaReceitaDosAtendimentos?: (l: boolean) => { rotulo: string; texto: string } }).dicaDaReceitaDosAtendimentos

describe('D1 da 76ª: no painel da rede, quem tem um módulo sem quadro não lê que o cargo não abre nada (CG-28, princípio 3)', () => {
  it('o estado vazio do painel da rede diz se o cargo abre algum módulo', () => {
    const v = ler('components/admin/admin-dashboard-view.tsx')
    expect(v).toMatch(/<DashboardEmptyState userName=\{userName\} shortcuts=\{shortcuts\} semCargo=\{semCargo\}\s+semAcesso=\{ALL_MODULES\.every\(m => !can\(m\)\)\} \/>/)
  })
})

describe('D2 da 76ª: com a fidelidade desligada, a dica da receita dos atendimentos não fala de voucher e pontos (PG-02)', () => {
  it('a dica muda com o programa', () => {
    expect(dica).toBeTypeOf('function')
    expect(dica!(false).texto).not.toMatch(/voucher|pontos/i)
    expect(dica!(false).texto).toMatch(/no dia do atendimento/)
    expect(dica!(true)).toBe(DEFINICOES.receitaDosAtendimentos)
  })
  it('os Relatórios e o painel usam a dica pela fidelidade da rede', () => {
    const r = ler('components/admin/reports-bi-view.tsx')
    expect(r).not.toMatch(/dica=\{DEFINICOES\.receitaDosAtendimentos\}/)
    expect(r.match(/dica=\{dicaDaReceitaDosAtendimentos\(p\.fidelidadeLigada\)\}/g)?.length).toBe(6)
    const v = ler('components/admin/admin-dashboard-view.tsx')
    expect(v).not.toMatch(/DEFINICOES\.receitaDosAtendimentos\.texto/)
    expect(v.match(/dicaDaReceitaDosAtendimentos\(fidelidadeLigada\)/g)?.length).toBeGreaterThanOrEqual(2)
    expect(ler('app/admin/dashboard/page.tsx')).toMatch(/fidelidadeLigada=\{fidelidadeLigada\}/)
  })
  it('a seção dos Relatórios lê a fidelidade em toda aba, não só em Vendas e Procedimentos', () => {
    const s = ler('components/admin/reports-bi-section.tsx')
    expect(s).not.toMatch(/\(tab === 'vendas' \|\| tab === 'procedimentos'\) && temRecurso/)
    expect(s).toMatch(/const fidelidadeLigada = temRecurso\(ctxDoCargo, 'fidelidade'\)/)
  })
})

describe('A1 da 76ª: o botão de recolher a sessão do plano tem nome (princípio 7)', () => {
  it('o chevron diz o que faz', () => {
    const v = ler('components/branch/treatment-plan-editor.tsx')
    expect(v).toMatch(/aria-label=\{collapsed \? 'Abrir a sessão' : 'Recolher a sessão'\}/)
  })
})
